export const NETWORK_TOPICS = [
  'implementation timeline', 'pricing and budget', 'technical integration', 'security review',
  'vendor evaluation', 'workflow automation', 'reporting and analytics', 'renewal and contract',
  'training and support', 'product demonstration', 'procurement and approval', 'service availability',
] as const;
const topicSet = new Set<string>(NETWORK_TOPICS);
const utf8 = new TextEncoder();
const RE_DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export async function deriveRecipientKey(secret: string, value: unknown): Promise<string | null> {
  if (!/^[0-9a-f]{64}$/i.test(secret) || typeof value !== 'string') return null;
  const email = value.trim(); const parts = email.split('@');
  if (email.length > 254 || parts.length !== 2 || !/^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}$/.test(parts[0]) ||
      !RE_DOMAIN.test(parts[1].toLowerCase())) return null;
  // Preserve the local part as saved. Don't merge aliases, plus tags, dots or providers.
  const key = await crypto.subtle.importKey('raw', new Uint8Array(secret.match(/../g)!.map(x=>parseInt(x,16))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = await crypto.subtle.sign('HMAC', key, utf8.encode('aca-recipient-network-v1\0' + parts[0] + '@' + parts[1].toLowerCase()));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function pick<T extends string>(x: unknown, permitted: readonly T[]): T | null {
  return typeof x === 'string' && permitted.includes(x as T) ? x as T : null;
}
export function readRelease(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  const facts = {
    replyBand: pick(r.replyBand, ['low','mixed','high']),
    deliveryBand: pick(r.deliveryBand, ['strong','mixed','limited']),
    bounceBand: pick(r.bounceBand, ['recent','limited']),
    availabilityBand: pick(r.availabilityBand, ['recently-away']),
  };
  const topics = Array.isArray(r.topics)
    ? [...new Set(r.topics.filter((x): x is string => typeof x === 'string' && topicSet.has(x)))].slice(0, 3) : [];
  return Object.values(facts).some(Boolean) || topics.length
    ? { ...facts, topics, periodLabel: 'Recent network snapshot' }
    : null;
}
