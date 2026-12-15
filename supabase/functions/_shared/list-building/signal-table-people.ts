/**
 * People signals into their table (tasks/signals-in-tables-plan.md).
 *
 * Competitor audience (commenters and reactors on posts by the profiles you watch), topic intent
 * (people posting about a topic) and your own audience find people, not companies. Every person
 * goes into the watcher's signal table the moment the scrape lands, before the company pipeline
 * (decision makers, email, ICP) filters anything: one row per person, with how often they engaged.
 * The pipeline's ICP verdict is added to the same row later by the signal_activity_log trigger.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import type { DiscoveryRecord } from './pack-modules/types.ts';

export const PEOPLE_PACKS = new Set(['linkedin_post_engagement', 'linkedin_post_intent', 'unipile_inbound']);

const SIGNAL_LABEL: Record<string, string> = {
  linkedin_post_engagement: 'Competitor audience',
  linkedin_post_intent: 'Topic intent',
  unipile_inbound: 'Your audience',
};

/** Same normalisation as public.signal_person_url: lower case, no query, no trailing slash. */
export function personKey(url: string | undefined | null): string {
  return String(url ?? '').split('?')[0].split('#')[0].replace(/\/+$/, '').toLowerCase();
}

/**
 * Same as public.signal_profile_label: ".../in/jan-kozak-giegerich-429b46209" -> "Jan Kozak Giegerich",
 * ".../company/lemlist/" -> "Lemlist"; names pass through.
 */
function profileLabel(v: unknown): string | null {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const m = s.match(/linkedin\.com\/(?:in|company|school)\/([^/?#]+)/i);
  if (!m) return s;
  return decodeURIComponent(m[1])
    .replace(/-[a-z0-9]*[0-9][a-z0-9]{4,}$/i, '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function str(v: unknown): string | null {
  const s = String(v ?? '').trim();
  return s ? s : null;
}

function engagedWith(raw: Record<string, any>, sub: { config: Record<string, unknown> }): string | null {
  const direct = raw.monitored_profile ?? raw.query?.targetUrl ?? raw.query?.profileUrl ?? raw.query?.url
    ?? raw.post?.author?.name ?? raw.postAuthor?.name ?? raw.post_author;
  if (direct) return profileLabel(direct);
  // One watched profile: every engagement is with it.
  const watched = Array.isArray(sub.config?.monitor_profile_urls) ? sub.config.monitor_profile_urls as unknown[] : [];
  return watched.length === 1 ? profileLabel(watched[0]) : null;
}

function engagementKey(rec: DiscoveryRecord): string | null {
  const url = personKey(rec.person?.linkedin_url);
  if (!url) return null;
  const raw = (rec.raw_signal ?? {}) as Record<string, any>;
  const evidence = rec.signal_metadata?.evidence_url || rec.source_url || '';
  const kind = str(raw.type) ?? str(raw.engagement_kind) ?? 'signal';
  return `${url}|${`${evidence}|${kind}`.toLowerCase()}`;
}

/**
 * Drop engagements this watcher already handled (scored, enrolled or below ICP fit). The
 * competitor audience monitor scans each post twice to catch late engagement, so the second
 * scan repeats everyone the first one found; only new engagement goes on to ICP scoring.
 * Company signals pass through untouched. On a lookup error nothing is dropped.
 */
export async function dropKnownEngagements(
  supabase: SupabaseClient,
  sub: { id: string; pack_key: string },
  records: DiscoveryRecord[],
): Promise<DiscoveryRecord[]> {
  if (!PEOPLE_PACKS.has(sub.pack_key) || records.length === 0) return records;
  const evidence = [...new Set(records
    .map((r) => r.signal_metadata?.evidence_url || r.source_url || '')
    .filter(Boolean))];
  const known = new Set<string>();
  for (let i = 0; i < evidence.length; i += 200) {
    const { data, error } = await supabase.rpc('signal_known_engagements', {
      p_subscription_id: sub.id,
      p_evidence: evidence.slice(i, i + 200),
    });
    if (error) {
      console.error('[signal-table-people] known engagements lookup failed', error.message);
      return records;
    }
    for (const k of (data ?? []) as unknown[]) known.add(String(k));
  }
  if (!known.size) return records;
  const fresh = records.filter((r) => {
    const k = engagementKey(r);
    return !k || !known.has(k);
  });
  console.log(`[signal-table-people] ${records.length - fresh.length} of ${records.length} engagements already handled, skipped`);
  return fresh;
}

export async function writeSignalPeople(
  supabase: SupabaseClient,
  sub: { id: string; pack_key: string; config: Record<string, unknown> },
  records: DiscoveryRecord[],
): Promise<number> {
  if (!PEOPLE_PACKS.has(sub.pack_key)) return 0;

  const byPerson = new Map<string, { linkedin_url: string; data: Record<string, unknown>; keys: Set<string>; date: string }>();
  for (const rec of records) {
    const url = personKey(rec.person?.linkedin_url);
    if (!url || url.includes('/company/')) continue;
    const raw = (rec.raw_signal ?? {}) as Record<string, any>;
    const evidence = rec.signal_metadata?.evidence_url || rec.source_url || '';
    const kind = str(raw.type) ?? str(raw.engagement_kind) ?? 'signal';
    const key = `${evidence}|${kind}`.toLowerCase();
    const date = rec.signal_metadata?.date ?? new Date().toISOString().slice(0, 10);
    const postUrl = /\/(feed\/update|posts)\//.test(evidence) ? evidence.split('?')[0] : null;
    const fullName = `${rec.person?.first ?? ''} ${rec.person?.last ?? ''}`.trim() || rec.company.company_name;

    const data: Record<string, unknown> = {
      full_name: fullName,
      title: str(rec.person?.title),
      linkedin_url: rec.person?.linkedin_url?.split(/[?#]/)[0] ?? null,
      signal_type: SIGNAL_LABEL[sub.pack_key] ?? 'LinkedIn signal',
      signal_detail: str(rec.signal_metadata?.detail),
      comment: str(raw.commentary) ?? str(raw.comment_text),
      engaged_with: sub.pack_key === 'linkedin_post_engagement' ? engagedWith(raw, sub) : null,
      post_url: postUrl,
      detected_at: date,
    };

    const cur = byPerson.get(url);
    if (!cur) {
      byPerson.set(url, { linkedin_url: url, data, keys: new Set([key]), date });
    } else {
      cur.keys.add(key);
      // Keep the latest engagement's details, but never lose a comment for a later reaction.
      if (date >= cur.date) {
        cur.data = { ...cur.data, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v != null)) };
        cur.date = date;
      } else if (!cur.data.comment && data.comment) {
        cur.data.comment = data.comment;
      }
    }
  }
  if (!byPerson.size) return 0;

  const rows = [...byPerson.values()].map((p) => ({ linkedin_url: p.linkedin_url, data: p.data, keys: [...p.keys] }));
  let written = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const { data, error } = await supabase.rpc('upsert_signal_people', { p_subscription_id: sub.id, p_rows: rows.slice(i, i + 500) });
    if (error) {
      console.error('[signal-table-people] upsert failed', error.message);
      return written;
    }
    written += Number(data ?? 0);
  }
  return written;
}
