/** ACA owns entry qualification and campaign admission; integrations own wider automation. */
export const CAMPAIGN_ENTRY_TYPES = ['connection_request', 'message_received', 'post_comment', 'keyword_match', 'signal', 'integration_event', 'list_member_added', 'reply_intent'] as const;
export type CampaignEntryType = typeof CAMPAIGN_ENTRY_TYPES[number];

export interface CampaignEntryTrigger {
  id: string;
  name: string;
  createdAt?: string;
  type: CampaignEntryType;
  enabled: boolean;
  accountIds: string[];
  channel: string;
  keywords: string[];
  keywordSource?: 'messages' | 'comments' | 'integration';
  postIds: string[];
  /** LinkedIn profiles or company pages whose new posts are watched for comments (competitors, your own, creators). */
  profileUrls?: string[];
  signalTypes: string[];
  listIds?: string[];
  eventName: string;
  /**
   * text: plain-language "who should pass", checked by AI (lead-fit-check).
   * productId: the library product/service it was started from. Older triggers
   * have no text and gate on that product's ICP score >= minScore instead.
   */
  qualification: { enabled: boolean; productId: string; minScore: number; text?: string };
  onMatch: 'enroll' | 'accept_and_enroll' | 'review';
  onMismatch: 'ignore' | 'decline';
  // reply_intent: a classified reply to our outreach (email or LinkedIn)
  intents?: string[];
  minConfidence?: number;
  /** Email sequences the reply must come from (empty = any). */
  sequenceIds?: string[];
  /** Mailboxes the reply must land in (empty = any). */
  mailboxIds?: string[];
  /** Which email of the sequence they replied to, 1-based (empty = any). */
  stepNumbers?: number[];
  /** LinkedIn automations the reply must come from (empty = any). */
  sourceCampaignIds?: string[];
  /** Days before the same contact can start another reply follow-up (default 30, 0 = off). */
  cooldownDays?: number;
  /** "Already being followed up" checks, all on by default. */
  guards?: { followupSequence?: boolean; aiActive?: boolean; teammateReplied?: boolean };
}

export const REPLY_INTENTS = ['interested', 'meeting_booked', 'neutral', 'not_interested', 'out_of_office', 'auto_reply', 'do_not_contact', 'unsubscribe'] as const;
export const DEFAULT_REPLY_TRIGGER_INTENTS = ['interested', 'meeting_booked'];

export interface CampaignEntryEvent {
  organizationId: string;
  type: CampaignEntryType;
  eventId: string;
  contactId: string;
  accountId?: string | null;
  channel?: string;
  text?: string;
  postId?: string;
  /** Monitored profile or company page the commented post belongs to. */
  profileUrl?: string;
  signalType?: string;
  eventName?: string;
  listId?: string;
  context?: Record<string, unknown>;
  campaignId?: string;
  // reply_intent
  intent?: string;
  confidence?: number;
  sequenceId?: string | null;
  mailboxId?: string | null;
  step?: number | null;
  sourceCampaignIds?: string[];
}

export function normalizeEntryPostId(value: string): string {
  if (/^\d+$/.test(value.trim())) return `urn:li:activity:${value.trim()}`;
  const match = value.match(/(activity|ugcPost)[-:](\d+)/i);
  return match ? `urn:li:${match[1].toLowerCase() === 'ugcpost' ? 'ugcPost' : 'activity'}:${match[2]}` : value.trim();
}

/** Comment triggers are scraped with Apify, so they never use a receiving account. */
export function isCommentEntryTrigger(trigger: Pick<CampaignEntryTrigger, 'type' | 'keywordSource'>): boolean {
  return trigger.type === 'post_comment' || (trigger.type === 'keyword_match' && trigger.keywordSource === 'comments');
}

/** Canonical https://www.linkedin.com/in/<slug> or /company/<slug>; '' when the value is not a profile or page. */
export function normalizeEntryProfileUrl(value: string): string {
  const match = value.trim().match(/linkedin\.com\/(in|company|school|showcase)\/([^/?#\s]+)/i);
  if (!match) return '';
  let slug = match[2];
  try { slug = decodeURIComponent(slug); } catch { /* keep raw */ }
  return `https://www.linkedin.com/${match[1].toLowerCase()}/${slug.toLowerCase()}`;
}

export function entryTriggerProblem(trigger: CampaignEntryTrigger): string | null {
  if (!trigger || !trigger.id || !CAMPAIGN_ENTRY_TYPES.includes(trigger.type)) return 'Trigger type or identifier is invalid';
  const arrays = [trigger.accountIds, trigger.keywords, trigger.postIds, trigger.signalTypes];
  if (arrays.some(values => !Array.isArray(values) || values.length > 100 || values.some(value => typeof value !== 'string' || value.length > 1000))) return 'Trigger filters are invalid';
  if (trigger.postIds.length > 20) return 'Watch at most 20 LinkedIn posts per trigger';
  const profiles = trigger.profileUrls ?? [];
  if (!Array.isArray(profiles) || profiles.length > 10 || profiles.some(value => typeof value !== 'string' || !normalizeEntryProfileUrl(value))) return 'Watch at most 10 valid LinkedIn profiles or pages per trigger';
  if (trigger.type === 'list_member_added') {
    if (!Array.isArray(trigger.listIds) || !trigger.listIds.length || trigger.listIds.length > 100 || trigger.listIds.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) return 'Choose at least one valid lead list (at most 100)';
    if (trigger.channel !== 'any' || trigger.accountIds.length) return 'List additions use any channel without a receiving account';
  }
  const native = trigger.type === 'connection_request' || trigger.type === 'message_received' || (trigger.type === 'keyword_match' && (trigger.keywordSource || 'messages') === 'messages');
  if (native && !trigger.accountIds.length) return 'Choose at least one receiving account';
  if (trigger.channel && !['any', 'linkedin', 'email', 'whatsapp', 'instagram', 'telegram', 'sms'].includes(trigger.channel)) return 'Trigger channel is invalid';
  if (trigger.type === 'connection_request' && (trigger.channel !== 'linkedin' || trigger.qualification?.enabled !== true)) return 'Incoming invitations require LinkedIn and ICP qualification';
  if (isCommentEntryTrigger(trigger) && !trigger.postIds.length && !profiles.length) return 'Choose a post or a profile to watch';
  if (trigger.type === 'keyword_match' && (!trigger.keywords.some(word => word.trim()) || (trigger.keywordSource && !['messages', 'comments', 'integration'].includes(trigger.keywordSource)))) return 'Choose keywords and a valid monitoring source';
  if (trigger.type === 'integration_event' && !trigger.eventName?.trim()) return 'Choose an integration event name';
  if (trigger.type === 'reply_intent') {
    if (!['any', 'email', 'linkedin'].includes(trigger.channel)) return 'Positive replies come from email or LinkedIn';
    const intents = trigger.intents ?? DEFAULT_REPLY_TRIGGER_INTENTS;
    if (!Array.isArray(intents) || !intents.length || intents.some(i => !(REPLY_INTENTS as readonly string[]).includes(i))) return 'Choose at least one reply intent';
    if (['do_not_contact', 'unsubscribe'].some(i => intents.includes(i))) return 'Opt-out replies can never start outreach';
    if (trigger.minConfidence !== undefined && (!Number.isFinite(trigger.minConfidence) || trigger.minConfidence < 0 || trigger.minConfidence > 1)) return 'Confidence must be between 0 and 1';
    const ids = [...(trigger.sequenceIds ?? []), ...(trigger.mailboxIds ?? []), ...(trigger.sourceCampaignIds ?? [])];
    if (ids.length > 300 || ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) return 'Reply filters are invalid';
    if ((trigger.stepNumbers ?? []).some(n => !Number.isInteger(n) || n < 1 || n > 50)) return 'Email numbers must be between 1 and 50';
    if (trigger.cooldownDays !== undefined && (!Number.isInteger(trigger.cooldownDays) || trigger.cooldownDays < 0 || trigger.cooldownDays > 365)) return 'Cooldown must be 0 to 365 days';
  }
  if (!['enroll', 'accept_and_enroll', 'review'].includes(trigger.onMatch) || !['ignore', 'decline'].includes(trigger.onMismatch)) return 'Trigger outcome is invalid';
  if (trigger.type !== 'connection_request' && (trigger.onMatch === 'accept_and_enroll' || trigger.onMismatch === 'decline')) return 'Invitation decisions are only available for incoming invitations';
  if (trigger.qualification?.enabled !== false) {
    const text = entryFitText(trigger);
    if (text && text.length > 2000) return 'Keep the ICP description under 2,000 characters';
    if (!text && (!trigger.qualification?.productId || !Number.isFinite(trigger.qualification.minScore) || trigger.qualification.minScore < 0 || trigger.qualification.minScore > 100)) return 'Describe who should pass the ICP check';
  }
  return null;
}

function wordsMatch(text: string, keywords: string[]): boolean {
  const normalized = text.normalize('NFKC').toLocaleLowerCase();
  const wordCharacter = /[\p{L}\p{N}_]/u;
  return keywords.some(word => {
    const phrase = word.trim().normalize('NFKC').toLocaleLowerCase();
    if (!phrase) return false;
    let offset = normalized.indexOf(phrase);
    while (offset !== -1) {
      const before = normalized[offset - 1] || '';
      const after = normalized[offset + phrase.length] || '';
      if ((!wordCharacter.test(phrase[0]) || !wordCharacter.test(before)) && (!wordCharacter.test(phrase[phrase.length - 1]) || !wordCharacter.test(after))) return true;
      offset = normalized.indexOf(phrase, offset + 1);
    }
    return false;
  });
}

export function entryTriggerMatches(trigger: CampaignEntryTrigger, event: CampaignEntryEvent): boolean {
  if (!trigger.enabled || entryTriggerProblem(trigger)) return false;
  // Comments come from Apify, not from an account; older rules may still carry account IDs.
  if (!isCommentEntryTrigger(trigger) && trigger.accountIds?.length && (!event.accountId || !trigger.accountIds.includes(event.accountId))) return false;
  if (trigger.channel && trigger.channel !== 'any' && trigger.channel !== event.channel) return false;
  if (trigger.type === 'keyword_match') {
    const source = trigger.keywordSource || 'messages';
    const expected = source === 'messages' ? 'message_received' : source === 'comments' ? 'post_comment' : 'keyword_match';
    if (event.type !== expected || !trigger.keywords?.length || !wordsMatch(event.text || '', trigger.keywords)) return false;
  } else if (trigger.type !== event.type) return false;
  if (trigger.type === 'list_member_added') {
    const listId = event.listId;
    return typeof listId === 'string' && (trigger.listIds || []).some(id => id.toLowerCase() === listId.toLowerCase());
  }
  if (isCommentEntryTrigger(trigger)) {
    const onPost = !!event.postId && (trigger.postIds || []).map(normalizeEntryPostId).includes(normalizeEntryPostId(event.postId));
    const profile = event.profileUrl ? normalizeEntryProfileUrl(event.profileUrl) : '';
    const onProfile = !!profile && (trigger.profileUrls || []).some(url => normalizeEntryProfileUrl(url) === profile);
    if (!onPost && !onProfile) return false;
  }
  if (trigger.type !== 'keyword_match' && trigger.keywords?.length && !wordsMatch(event.text || '', trigger.keywords)) return false;
  if (trigger.type === 'signal' && trigger.signalTypes?.length && !trigger.signalTypes.some(type => type.toLowerCase() === (event.signalType || '').toLowerCase())) return false;
  if (trigger.type === 'integration_event' && (!trigger.eventName?.trim() || trigger.eventName.trim() !== event.eventName)) return false;
  if (trigger.type === 'reply_intent' && !replyTriggerMatches(trigger, event)) return false;
  return true;
}

/** Reply filters. KEEP IN SYNC with workers/imap-poller/src/reply-trigger.ts. */
export function replyTriggerMatches(trigger: CampaignEntryTrigger, event: CampaignEntryEvent): boolean {
  const intents = trigger.intents?.length ? trigger.intents : DEFAULT_REPLY_TRIGGER_INTENTS;
  if (!event.intent || !intents.includes(event.intent)) return false;
  if ((event.confidence ?? 0) < (trigger.minConfidence ?? 0.6)) return false;
  if (trigger.sequenceIds?.length && (!event.sequenceId || !trigger.sequenceIds.includes(event.sequenceId))) return false;
  if (trigger.mailboxIds?.length && (!event.mailboxId || !trigger.mailboxIds.includes(event.mailboxId))) return false;
  if (trigger.stepNumbers?.length && (!event.step || !trigger.stepNumbers.includes(event.step))) return false;
  if (trigger.sourceCampaignIds?.length && !(event.sourceCampaignIds || []).some(id => trigger.sourceCampaignIds!.includes(id))) return false;
  return true;
}

/** The plain-language ICP description, or null for a legacy product-score gate. */
export function entryFitText(trigger: CampaignEntryTrigger): string | null {
  const text = typeof trigger.qualification?.text === 'string' ? trigger.qualification.text.trim() : '';
  return text || null;
}

export type EntryFitVerdict = 'match' | 'no_match' | 'unknown';

/**
 * With a plain-language description the AI verdict decides (unknown -> review).
 * Legacy triggers compare the product-scoped ICP score with minScore.
 */
export function entryQualificationDecision(trigger: CampaignEntryTrigger, score: unknown, approved = false, verdict: EntryFitVerdict | null = null): 'match' | 'mismatch' | 'review' {
  if (approved || trigger.qualification?.enabled === false) return 'match';
  if (entryFitText(trigger)) return verdict === 'match' ? 'match' : verdict === 'no_match' ? 'mismatch' : 'review';
  if (!trigger.qualification?.productId || typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) return 'review';
  const minimum = trigger.qualification.minScore;
  if (!Number.isFinite(minimum) || minimum < 0 || minimum > 100) return 'review';
  return score >= minimum ? 'match' : 'mismatch';
}

/** A score from another product (or a stale/general B2B score) is never qualification evidence. */
export function scopedEntryScore(row: { icp_score?: unknown; product_id?: string; analyzed_at?: string } | null, productId: string, now = Date.now()): number | null {
  if (!row || row.product_id !== productId || !row.analyzed_at || !Number.isFinite(Date.parse(row.analyzed_at)) || now - Date.parse(row.analyzed_at) > 30 * 86400000 || Date.parse(row.analyzed_at) > now + 60000) return null;
  return typeof row.icp_score === 'number' && Number.isFinite(row.icp_score) && row.icp_score >= 0 && row.icp_score <= 100 ? row.icp_score : null;
}

/** Never persist provider secrets in the activity feed, even from an integration. */
export function safeEntryContext(value: Record<string, unknown> = {}, depth = 0): Record<string, unknown> {
  if (depth >= 8) return {};
  const blocked = /secret|token|authorization|api[_-]?key|password|credential/i;
  return Object.fromEntries(Object.entries(value).slice(0, 100).filter(([key]) => !blocked.test(key)).map(([key, child]) => [key,
    Array.isArray(child) ? child.slice(0, 100).map(item => item && typeof item === 'object' ? safeEntryContext(item as Record<string, unknown>, depth + 1) : typeof item === 'string' ? item.slice(0, 10000) : item)
      : child && typeof child === 'object' ? safeEntryContext(child as Record<string, unknown>, depth + 1) : typeof child === 'string' ? child.slice(0, 10000) : child,
  ]));
}
