/**
 * Pull the sender's phone number out of an email reply (usually their signature).
 *
 * KEEP IN SYNC with workers/imap-poller/src/signature-phone.ts (only the
 * libphonenumber import line differs).
 *
 * Stored reply bodies are raw HTML/text and include the quoted thread, which holds
 * OUR signature and our numbers. So:
 *   1. HTML → text, dropping everything from the first quote container onwards.
 *   2. Cut the text at the first reply header ("On … wrote:", "From: … Sent:",
 *      "-----Original Message-----", Outlook divider) and drop ">" lines.
 *   3. Find every valid number with libphonenumber, trying each country hint.
 *   4. Score: mobile label / mobile line type / near the bottom win; fax and
 *      excluded numbers (our senders, numbers seen on other contacts) are dropped.
 */
import { findPhoneNumbersInText, type CountryCode } from 'npm:libphonenumber-js@1/max';

export interface PhoneCandidate {
  e164: string;
  raw: string;
  country: string | null;
  lineType: string | null;
  label: 'mobile' | 'phone' | 'direct' | 'office' | 'none';
  score: number;
}

export interface SignaturePhoneResult {
  best: PhoneCandidate | null;
  candidates: PhoneCandidate[];
  /** Text that was searched (reply only, quoted thread removed). */
  replyText: string;
}

const QUOTE_CONTAINER_RE =
  /<(?:div|span)[^>]*(?:class|id)=["'][^"']*(?:gmail_quote|gmail_attr|yahoo_quoted|moz-cite-prefix|divRplyFwdMsg|appendonsend|OutlookMessageHeader|mail-quote|protonmail_quote|zmail_extra)[^"']*["'][^>]*>|<blockquote\b|<hr[^>]*id=["']?stopSpelling/i;

const ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ndash: '-', mdash: '-', middot: '·', bull: '·',
};

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s.replace(/%20/g, ' ');
  }
}

export function htmlToReplyText(html: string): string {
  let h = html;
  const quote = h.search(QUOTE_CONTAINER_RE);
  if (quote > 0) h = h.slice(0, quote);
  h = h
    .replace(/<(script|style|head|title)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // tel: links carry the cleanest form of the number; keep it next to the text
    .replace(/<a[^>]*href=["']tel:([^"']+)["'][^>]*>/gi, (_, n) => ` ${safeDecode(n)} `)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, '\n')
    .replace(/<(td|th)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(h);
}

const REPLY_HEADER_RES: RegExp[] = [
  // On Tue, 11 Nov 2026 at 09:12, Jane <jane@x.com> wrote:  (may wrap over lines)
  /^[ \t>]*(?:On|Le|Am|El|Il|Op|Em|W dniu|Den|På)\b[^\n]{0,250}(?:\n[^\n]{0,250}){0,2}?(?:wrote|a écrit|schrieb|escribió|ha scritto|schreef|escreveu|napisał|skrev)\s*:/im,
  /^[ \t]*-{2,}\s*(?:Original Message|Message d'origine|Ursprüngliche Nachricht|Mensaje original|Messaggio originale|Forwarded message)/im,
  // Outlook: "From: X" followed within 4 lines by "Sent:"/"Date:"
  /^[ \t*]*(?:From|De|Von|Da|Van)\s*:[^\n]*\n(?:[^\n]*\n){0,3}?[ \t*]*(?:Sent|Date|Envoyé|Gesendet|Enviado|Inviato|Verzonden)\s*:/im,
  /^[ \t]*_{10,}\s*$/m,
];

export function cutQuotedText(text: string): string {
  let t = text.replace(/\r\n?/g, '\n');
  let cut = t.length;
  for (const re of REPLY_HEADER_RES) {
    const m = re.exec(t);
    if (m && m.index < cut) cut = m.index;
  }
  t = t.slice(0, cut);
  return t
    .split('\n')
    .filter((line) => !/^\s*>/.test(line))
    .join('\n')
    .replace(/[ \t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractReplyText(content: string, contentType?: string | null): string {
  const looksHtml = contentType === 'html' || /<(?:html|body|div|p|br|table)\b/i.test(content);
  return cutQuotedText(looksHtml ? htmlToReplyText(content) : content);
}

const MOBILE_LABEL = /(?:\b(?:m|mob|mobile|cell|cellular|gsm|portable|port|handy|móvil|movil|celular|cellulare|whatsapp|wa)\b\.?|📱)\s*[:.\-–/)]?\s*$/i;
const DIRECT_LABEL = /\b(?:d|dd|ddi|direct|direct line|dir)\b\.?\s*[:.\-–/)]?\s*$/i;
const OFFICE_LABEL = /\b(?:o|office|switchboard|main|hq|reception|standard|bureau|zentrale)\b\.?\s*[:.\-–/)]?\s*$/i;
const PHONE_LABEL = /(?:\b(?:t|p|tel|tél|phone|telephone|téléphone|telefon|teléfono|telefono|call|ph)\b\.?|📞|☎️?)\s*[:.\-–/)]?\s*$/i;
const FAX_LABEL = /\b(?:f|fax|télécopie)\b\.?\s*[:.\-–/)]?\s*$/i;

// "949.457.8995 (voice and text)" / "+44 7700 900123 (mobile)"
const MOBILE_AFTER = /^\s*[(\[]?\s*(?:mobile|mob|cell|cellular|text|sms|whatsapp|voice and text|call or text|call\/text)\b/i;
const FAX_AFTER = /^\s*[(\[]?\s*fax\b/i;

function labelFor(text: string, startsAt: number, endsAt: number): PhoneCandidate['label'] | 'fax' {
  // Label is on the same line, just before (or right after) the number
  const lineStart = text.lastIndexOf('\n', startsAt - 1) + 1;
  const before = text.slice(Math.max(lineStart, startsAt - 30), startsAt);
  const after = text.slice(endsAt, endsAt + 30);
  if (FAX_LABEL.test(before) || FAX_AFTER.test(after)) return 'fax';
  if (MOBILE_LABEL.test(before) || MOBILE_AFTER.test(after)) return 'mobile';
  if (DIRECT_LABEL.test(before)) return 'direct';
  if (OFFICE_LABEL.test(before)) return 'office';
  if (PHONE_LABEL.test(before)) return 'phone';
  return 'none';
}

const LABEL_SCORE: Record<PhoneCandidate['label'], number> = { mobile: 4, direct: 2, phone: 1.5, none: 0.5, office: 0 };

export interface ExtractOptions {
  /** ISO alpha-2 hints in priority order: contact, company, org default. */
  countries?: (string | null | undefined)[];
  /** E.164 numbers that are never the contact's (our senders, shared numbers). */
  exclude?: Iterable<string>;
}

export function extractSignaturePhone(
  content: string | null | undefined,
  contentType?: string | null,
  opts: ExtractOptions = {},
): SignaturePhoneResult {
  const replyText = content ? extractReplyText(content, contentType) : '';
  if (!replyText) return { best: null, candidates: [], replyText };

  const exclude = new Set(opts.exclude ?? []);
  const countries = [...new Set((opts.countries ?? []).filter((c): c is string => !!c && /^[A-Z]{2}$/.test(c)))];
  const byNumber = new Map<string, PhoneCandidate>();
  // The same digits parse differently per country ("0716…" as GB and US); the
  // first pass that claims a stretch of text wins, so hint order decides.
  const claimed: [number, number][] = [];
  const overlaps = (s: number, e: number) => claimed.some(([cs, ce]) => s < ce && e > cs);

  // No default country first: catches every "+44 …" / "0044 …"
  const passes: (CountryCode | undefined)[] = [undefined, ...(countries as CountryCode[])];
  for (const country of passes) {
    let found: ReturnType<typeof findPhoneNumbersInText> = [];
    try {
      found = country ? findPhoneNumbersInText(replyText, country) : findPhoneNumbersInText(replyText);
    } catch {
      continue;
    }
    for (const f of found) {
      const n = f.number;
      if (!n.isValid() || overlaps(f.startsAt, f.endsAt)) continue;
      claimed.push([f.startsAt, f.endsAt]);
      if (byNumber.has(n.number) || exclude.has(n.number)) continue;
      const label = labelFor(replyText, f.startsAt, f.endsAt);
      if (label === 'fax') continue;
      const lineType = n.getType() ?? null;
      let score = LABEL_SCORE[label];
      if (lineType === 'MOBILE') score += 2;
      else if (lineType === 'FIXED_LINE_OR_MOBILE') score += 1;
      else if (lineType === 'TOLL_FREE' || lineType === 'PREMIUM_RATE' || lineType === 'SHARED_COST') score -= 3;
      // Signatures sit at the bottom of the reply
      score += f.startsAt / Math.max(replyText.length, 1);
      // A country we didn't have to guess is more trustworthy
      if (!country) score += 0.25;
      byNumber.set(n.number, {
        e164: n.number,
        raw: replyText.slice(f.startsAt, f.endsAt),
        country: n.country ?? null,
        lineType,
        label,
        score: Math.round(score * 100) / 100,
      });
    }
  }

  const candidates = [...byNumber.values()].sort((a, b) => b.score - a.score);
  // A lone unlabelled landline still beats nothing for the contact record;
  // SMS / WhatsApp sending checks the line type separately.
  const best = candidates.find((c) => c.score >= 0.5) ?? null;
  return { best, candidates, replyText };
}
