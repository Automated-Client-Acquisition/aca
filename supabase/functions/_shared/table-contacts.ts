/**
 * Table row -> People contact. Shared by table-promote (the Send menu) and the
 * "Send to automation" column (table-send.ts), so both build contacts the same way.
 *
 * mapping = { first_name, last_name, full_name, job_title, company, company_website,
 *             primary_email, primary_phone, primary_linkedin_url, instagram_url, city, state, country } -> table column keys
 */
const SAFE_KEY = /^[a-z0-9_]+$/;
export const FIELDS = [
  'first_name', 'last_name', 'full_name', 'job_title', 'company', 'company_website',
  'primary_email', 'primary_phone', 'primary_linkedin_url', 'instagram_url', 'city', 'state', 'country',
] as const;
export type Field = (typeof FIELDS)[number];
export type Mapping = Partial<Record<Field, string>>;
export type Row = { id: number; data: Record<string, unknown>; contact_id: string | null };

export const str = (v: unknown) => (v == null ? '' : String(v).trim());
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanMapping(raw: unknown): Mapping {
  const out: Mapping = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const f of FIELDS) {
    const k = (raw as Record<string, unknown>)[f];
    if (typeof k === 'string' && SAFE_KEY.test(k)) out[f] = k;
  }
  return out;
}

/** One table row → one bulk_import_contacts input, or null when it has no identity. */
export function toContact(row: Row, m: Mapping, requireEmail: boolean, requireLinkedin = false): Record<string, unknown> | null {
  const get = (f: Field) => (m[f] ? str(row.data[m[f]!]) : '');
  const email = get('primary_email').toLowerCase();
  const validEmail = EMAIL_RE.test(email) ? email : '';
  const li = get('primary_linkedin_url');
  const validLi = /linkedin\.com\/(in|pub)\//i.test(li) ? li : '';
  if (requireEmail ? !validEmail : !(validEmail || validLi)) return null;
  if (requireLinkedin && !validLi) return null;
  let first = get('first_name'), last = get('last_name');
  const full = get('full_name');
  if (!first && !last && full) {
    const parts = full.split(/\s+/);
    first = parts.shift() ?? '';
    last = parts.join(' ');
  }
  const website = get('company_website');
  const c: Record<string, unknown> = {
    first_name: first || undefined,
    last_name: last || undefined,
    display_name: full || [first, last].filter(Boolean).join(' ') || undefined,
    job_title: get('job_title') || undefined,
    company: get('company') || undefined,
    company_website: website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`) : undefined,
    primary_email: validEmail || undefined,
    primary_phone: get('primary_phone') || undefined,
    primary_linkedin_url: validLi || undefined,
    instagram_url: get('instagram_url') || undefined,
    city: get('city') || undefined,
    state: get('state') || undefined,
    country: get('country') || undefined,
    source: 'table',
  };
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined));
}

