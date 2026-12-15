/**
 * Converts an ACA email sequence into a PlusVibe campaign update
 * (PATCH /campaign/update/campaign). Pure: no I/O.
 *
 * ACA steps come in two shapes:
 *  - current: [{ order, type: 'email'|'delay'|'ab_test'|'condition', subject, body, delay_hours, variants[] }]
 *  - legacy:  [{ step, channel: 'email'|'linkedin', subject, body, delay_days }] (delay before the step)
 * PlusVibe steps: [{ step, wait_time (days AFTER this step), variations[{ variation, subject, body }] }].
 */

import { toPlusVibeHtml } from './plusvibe-client.ts';

export interface PlusVibeStep {
  step: number;
  wait_time: number;
  variations: Array<{ variation: string; subject: string; body: string }>;
}

export interface CampaignBuild {
  sequences: PlusVibeStep[];
  schedules?: Record<string, unknown>;
  settings: Record<string, unknown>;
  warnings: string[];
}

/** ACA variable names that PlusVibe calls differently. */
const VARIABLE_RENAMES: Record<string, string> = {
  company: 'company_name',
  companyname: 'company_name',
  firstname: 'first_name',
  lastname: 'last_name',
  website: 'company_website',
  company_website_url: 'company_website',
  phone: 'phone_number',
  linkedin: 'linkedin_person_url',
};

/** Variables PlusVibe fills itself, or that push-to-plusvibe sends as custom variables. */
const KNOWN_VARIABLES = new Set([
  'first_name', 'last_name', 'email', 'company_name', 'company_website', 'phone_number', 'city', 'country',
  'linkedin_person_url', 'linkedin_company_url', 'sender_first_name', 'sender_last_name',
  'job_title', 'linkedin_url', 'email_subject', 'email_body',
]);

/** What a translation found that the caller should act on / warn about. */
export interface TranslationNotes {
  unknown: Set<string>;
  removedSignature: boolean;
  removedUnsubscribe: boolean;
}

export const newNotes = (): TranslationNotes => ({ unknown: new Set(), removedSignature: false, removedUnsubscribe: false });

export function translateVariables(text: string, notes: TranslationNotes): string {
  return (text || '').replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_m, raw: string) => {
    const key = raw.toLowerCase();
    // ACA mailbox signatures don't exist in PlusVibe (each PlusVibe account has its own).
    if (key === 'signature') { notes.removedSignature = true; return ''; }
    // PlusVibe adds its own unsubscribe link (is_unsubscribed_link).
    if (key === 'unsubscribe_link' || key === 'unsubscribe_url') { notes.removedUnsubscribe = true; return ''; }
    if (key === 'sender_name') return '{{sender_first_name}} {{sender_last_name}}';
    const name = VARIABLE_RENAMES[key] ?? key;
    // custom_<field> is pushed from the contact's custom fields (push-to-plusvibe).
    const known = KNOWN_VARIABLES.has(name) || name.startsWith('custom_') ||
      /^email_\d+_(subject|body|delay)$/.test(name) || /^email_(subject|body)_\d+$/.test(name);
    if (!known) notes.unknown.add(name);
    return `{{${name}}}`;
  });
}

const daysFromHours = (h: unknown) => Math.max(0, Math.ceil((Number(h) || 0) / 24));

// deno-lint-ignore no-explicit-any
type AcaStep = Record<string, any>;

export function buildPlusVibeSequences(steps: AcaStep[]): { sequences: PlusVibeStep[]; warnings: string[]; usesUnsubscribeLink: boolean } {
  const warnings: string[] = [];
  const notes = newNotes();
  const out: PlusVibeStep[] = [];
  const isLegacy = steps.some((s) => s && 'channel' in s && !('type' in s));
  const sorted = [...steps].sort((a, b) => Number(a.order ?? a.step ?? 0) - Number(b.order ?? b.step ?? 0));

  const body = (s: AcaStep) => toPlusVibeHtml(translateVariables(String(s.body ?? ''), notes)).replace(/(<br>\s*){3,}$/i, '');
  const subject = (s: AcaStep) => translateVariables(String(s.subject ?? ''), notes).trim();
  const addStep = (variations: PlusVibeStep['variations']) =>
    out.push({ step: out.length + 1, wait_time: 0, variations });
  const addWait = (days: number) => {
    if (out.length) out[out.length - 1].wait_time += days;
    else if (days > 0) warnings.push('A delay before the first email was dropped (PlusVibe starts with step 1).');
  };

  let skippedChannels = 0;
  let skippedConditions = 0;
  for (const s of sorted) {
    if (isLegacy) {
      if ((s.channel ?? 'email') !== 'email') { skippedChannels++; addWait(Number(s.delay_days) || 0); continue; }
      addWait(Number(s.delay_days) || 0);
      addStep([{ variation: 'A', subject: subject(s), body: body(s) }]);
      continue;
    }
    switch (s.type) {
      case 'email':
        addStep([{ variation: 'A', subject: subject(s), body: body(s) }]);
        break;
      case 'ab_test': {
        const variants = Array.isArray(s.variants) ? s.variants : [];
        if (!variants.length) break;
        addStep(variants.map((v: AcaStep, i: number) => ({
          variation: String(v.variant_label || String.fromCharCode(65 + i)).slice(0, 10),
          subject: subject(v),
          body: body(v),
        })));
        if (variants.some((v: AcaStep) => v.split_percentage != null)) {
          warnings.push('A/B split percentages are not copied; PlusVibe splits variations evenly.');
        }
        break;
      }
      case 'delay':
        addWait(daysFromHours(s.delay_hours));
        break;
      case 'condition':
        skippedConditions++;
        break;
      default:
        break;
    }
  }

  // Follow-ups with an empty subject reply in the same thread; step 1 needs one.
  if (out[0] && out[0].variations.some((v) => !v.subject.trim())) {
    warnings.push('Step 1 has no subject; PlusVibe requires one. Add it in PlusVibe before launching.');
  }
  if (skippedChannels) warnings.push(`${skippedChannels} non-email step(s) (e.g. LinkedIn) were skipped.`);
  if (skippedConditions) warnings.push(`${skippedConditions} condition step(s) were skipped; PlusVibe stops on reply by itself.`);
  if (notes.unknown.size) {
    warnings.push(`Variables PlusVibe won't fill unless the lead has them as custom variables: ${[...notes.unknown].sort().join(', ')}.`);
  }
  if (notes.removedSignature) {
    warnings.push("{{signature}} was removed: ACA mailbox signatures don't carry over. Set a signature on each PlusVibe sending account.");
  }
  if (notes.removedUnsubscribe) {
    warnings.push("{{unsubscribe_link}} was removed; PlusVibe's own unsubscribe link is turned on instead.");
  }
  const singleBrace = sorted.some((s) => /(^|[^{])\{[a-z_]+\}([^}]|$)/i.test(`${s.subject ?? ''} ${s.body ?? ''}`));
  if (singleBrace) warnings.push('Some steps contain single-brace placeholders like {specific_signal}; they will be sent as written.');
  if (!out.length) warnings.push('The sequence has no email steps.');
  return { sequences: out, warnings, usesUnsubscribeLink: notes.removedUnsubscribe };
}

// deno-lint-ignore no-explicit-any
export function buildPlusVibeCampaign(steps: AcaStep[], settings: Record<string, any> = {}, today = new Date()): CampaignBuild {
  const { sequences, warnings, usesUnsubscribeLink } = buildPlusVibeSequences(steps);

  const tz = typeof settings.timezone === 'string' && /^[A-Za-z]+(?:\/[A-Za-z_]+){1,2}$/.test(settings.timezone)
    ? settings.timezone
    : 'UTC';
  const hhmm = (v: unknown, d: string) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d);
  const from = hhmm(settings.send_window?.start, '09:00');
  const to = hhmm(settings.send_window?.end, '17:00');
  const weekdaysOnly = settings.skip_weekends !== false;
  const days: Record<string, boolean> = {};
  for (let d = 1; d <= 7; d++) days[String(d)] = weekdaysOnly ? d <= 5 : true;

  const schedules: Record<string, unknown> = {
    start_date: today.toISOString().slice(0, 10),
    end_date: '',
    days,
    timezone: tz === 'UTC' ? 'Etc/UTC' : tz,
    timing: { from, to },
  };
  if (Number(settings.daily_limit) > 0) schedules.daily_limit = Math.floor(Number(settings.daily_limit));
  if (Number(settings.max_new_leads_per_day) > 0) schedules.daily_limit_new_lead = Math.floor(Number(settings.max_new_leads_per_day));

  const yesNo = (v: unknown, dflt: boolean) => ((v ?? dflt) ? 'yes' : 'no');
  return {
    sequences,
    schedules,
    settings: {
      stop_on_lead_replied: yesNo(settings.stop_on_reply, true),
      is_emailopened_tracking: yesNo(settings.open_tracking, false),
      is_unsubscribed_link: yesNo(usesUnsubscribeLink || settings.unsubscribe_link_footer, false),
    },
    warnings,
  };
}
