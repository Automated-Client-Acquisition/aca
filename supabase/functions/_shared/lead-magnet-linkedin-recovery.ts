import { retryAfterFromMessage } from './invoke-error.ts';

// Reserved queue priority for one-person tests. Generic stale resets must exclude it.
export const LINKEDIN_LEAD_MAGNET_CANARY_PRIORITY = -1797;
export const LINKEDIN_CANARY_STALE_MS = 5 * 60 * 1000;

/** Retry explicit provider rate limits only; never replay ambiguous send failures. */
export function leadMagnetRetrySeconds(error: unknown): number | null {
  const shaped = typeof error === 'object' && error ? error as { status?: number; retryAfterSeconds?: number; message?: string } : null;
  const message = shaped?.message ?? String(error ?? '');
  if (shaped?.status !== 429 && !/^(?:The comment reply failed: )?(?:Comment reply API )?429:/.test(message)) return null;
  const seconds = shaped?.retryAfterSeconds ?? retryAfterFromMessage(message) ?? 60;
  return Math.max(60, Math.ceil(Number.isFinite(seconds) ? seconds : 60) + 2);
}

/** For first-degree delivery after a connection, accept only the verified original recipient. */
export function verifiedConnectionRecipient(
  profile: { id?: string; public_identifier?: string; specifics?: { network_distance?: string } } | null,
  expectedSlug: string,
  originalId: string,
): string | null {
  if (!profile?.id || !['DISTANCE_1', 'FIRST_DEGREE'].includes(profile.specifics?.network_distance ?? '')) return null;
  if (expectedSlug && profile.public_identifier?.toLowerCase() !== expectedSlug.toLowerCase()) return null;
  if (!expectedSlug && profile.id !== originalId) return null;
  return profile.id;
}

type ConnectionEvidence = {
  is_connected?: boolean | null;
  sender_account_id?: string | null;
  commenter_id?: string | null;
  connection_source?: string | null;
  connection_checked_at?: string | null;
  connection_detected_at?: string | null;
  captured_at?: string | null;
};

/** A generic CRM identity or organization-wide flag isn't proof for this sender. */
export function hasSameSenderFirstDegreeEvidence(
  lead: ConnectionEvidence | null | undefined, senderId: string, recipientId: string, now = Date.now(),
): boolean {
  if (!lead?.is_connected || !senderId || lead.sender_account_id !== senderId ||
      lead.commenter_id !== recipientId || !/^ACo[A-Za-z0-9_-]+$/.test(recipientId)) return false;
  const source = lead.connection_source;
  const observed = Date.parse(((source === 'auto_accept' || source === 'webhook') ? lead.connection_detected_at : lead.connection_checked_at) ?? '');
  const age = now - observed;
  if (!Number.isFinite(observed) || age < 0 || age > 24 * 60 * 60 * 1000) return false;
  if (source === 'comment_payload' || source === 'auto_accept' || source === 'webhook' || source === 'v2_profile') return true;
  // Before the source marker existed, comment polling wrote the evidence time
  // before inserting the lead. Subsequent CRM checks write after capture instead.
  const captured = Date.parse(lead.captured_at ?? '');
  return !source && Number.isFinite(captured) && observed <= captured && captured - observed <= 10000;
}

/** Shared provider-imposed profile-read cooldown; not a DM or invitation limit. */
export function v2ProfileCooldownUntil(metadata: unknown, now = Date.now()): number {
  const value = metadata && typeof metadata === 'object'
    ? (metadata as Record<string, unknown>).v2_profile_reads_paused_until : null;
  const until = typeof value === 'string' ? Date.parse(value) : 0;
  return Number.isFinite(until) && until > now ? until : 0;
}
export function v2ProfileRetryAt(error: unknown, now = Date.now()): number | null {
  const seconds = leadMagnetRetrySeconds(error);
  return seconds === null ? null : now + seconds * 1000;
}
