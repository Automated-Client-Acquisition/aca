/**
 * Evidence for the hacked-mailbox outreach (pure, no I/O):
 *   phish_date      "12 Nov": the day the business's mailbox sent us the phish
 *   phish_card_url  a signed link to CyberScore Labs' rendering of that email
 *
 * The card renderer is cyberlead server/phishcard.ts (verifyPhishCard). The data
 * travels inside the link, signed with PHISH_CARD_SECRET:
 *   token = b64url(JSON payload) + "." + b64url(HMAC-SHA256(secret, <first part>))
 *   URL   = https://www.cyberscorelab.com/api/phish-card/<token>.png
 * On the ACA side the secret is the Vault secret phish_card_secret (same value as
 * PHISH_CARD_SECRET on Vercel cyberlead); Postgres signs with it, see index.ts.
 * It renders at most 8 paragraphs (each clipped at 360 chars), turns the first
 * paragraph containing the lure host into the crossed-out red link box, and
 * appends that box at the end when no paragraph contains it.
 */
import {
  abuseReason,
  brandInSubdomain,
  domainLabel,
  emailDomain,
  htmlToText,
  isAllowlisted,
  isLookalikeDomain,
  registrableDomain,
  resolveHref,
} from './scoring.ts';

export const PHISH_CARD_BASE = 'https://www.cyberscorelab.com/api/phish-card/';
/** The renderer rejects tokens over 6000 chars; links this long survive every mail client. */
export const MAX_TOKEN_CHARS = 1500;
const MAX_PARAGRAPHS = 8;
const MAX_BODY_CHARS = 600;
const MAX_LURE_URL_CHARS = 300;

export interface PhishCardPayload {
  v: 1;
  /** Sender display name */
  n?: string;
  /** Sender address (the hacked mailbox) */
  e: string;
  /** Subject line */
  s: string;
  /** When we received it, ISO 8601 */
  d: string;
  /** Plain-text body excerpt, paragraphs separated by blank lines */
  b: string;
  /** The lure link as it appeared (shown crossed out) */
  l?: string;
  /** The lure host, used to spot the link line in the body */
  h?: string;
}

/** "12 Nov": UTC, no year, en-GB (the card itself prints en-GB too). */
export function phishDateLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

// ---------------------------------------------------------------------------
// HTML → lines, with every visible link numbered in place
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', rdquo: '”',
  ldquo: '“', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·', copy: '©', reg: '®',
  trade: '™', euro: '€', pound: '£', laquo: '«', raquo: '»', eacute: 'é', egrave: 'è', ecirc: 'ê',
  agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', ucirc: 'û', icirc: 'î', uuml: 'ü', ouml: 'ö',
  auml: 'ä', szlig: 'ß', zwnj: '', zwj: '', shy: '', thinsp: ' ', ensp: ' ', emsp: ' ',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, e: string) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : '';
    }
    return NAMED_ENTITIES[e.toLowerCase()] ?? whole;
  });
}

/** Preheader padding and direction marks phishing templates are full of (soft hyphen, CGJ, zero-width, bidi, fillers). */
const INVISIBLE_RE = new RegExp(
  '[' + ['00AD', '034F', '061C', '115F', '1160', '17B4', '17B5', '180E', '200B-\\u200F', '202A-\\u202E', '2060-\\u2064', '3164', 'FEFF', 'FFA0']
    .map((r) => `\\u${r}`).join('') + ']',
  'g',
);
const NBSP_RE = /\u00A0/g;
/** Where the lure link sat in the text (bodyExcerpt). */
const LURE_MARK = '\uE002';
/** "\uE000<n>\uE001" after the text of visible link n. */
const ANCHOR_MARK_RE = /\uE000(\d+)\uE001/g;
const stripMarks = (s: string) => s.replace(ANCHOR_MARK_RE, '');

const hostOf = (u: URL) => u.hostname.toLowerCase().replace(/^www\d?\./, '');

/** What the reader sees: no comments (MSO/VML blocks hide bait links there), styles or hidden preheaders. */
function visibleHtml(html: string): string {
  return html
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(style|script|head|title|xml)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    // Hidden preheaders ("You have 1 new document…" padded with invisible characters).
    .replace(/<(div|span|p|td)\b[^>]*style\s*=\s*["'][^"']*(display\s*:\s*none|mso-hide\s*:\s*all)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, ' ');
}

const ANCHOR_RE = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
const hrefOf = (attrs: string) => attrs.match(/\bhref\s*=\s*["']?\s*([^"'\s>]+)/i)?.[1];

/** Gateway banners added above the message: dropped, not a reason to stop. */
const BANNER_RE = /originated from outside|\bexternal (sender|e-?mail)\b|^\[external\]|^caution\b|you don'?t often get e-?mail from|learn why this is important/i;

/** The message proper ends here: quoted thread, legal notice, mobile footer. */
const CUT_RE = new RegExp([
  /^(-{2,}|_{5,}|={5,})/.source,
  /^-*\s*(original message|forwarded message|message d'origine|message transféré)/.source,
  /^(from|de|von|da)\s*:\s*\S/.source,
  /^(sent|envoyé|gesendet|inviato)\s*:/.source,
  /^on .{6,160}\bwrote\s*:?$/.source,
  /^le .{6,160}a écrit\s*:?$/.source,
  /^(notice of )?confidential(ity)?( notice| notification| statement)?\s*[:.–-]/.source,
  /this (e-?mail|message|communication)\b[^.]{0,80}\b(confidential|privileged|intended)/.source,
  /intended (solely |only )?for the (use of the )?(addressee|recipient|named|individual)/.source,
  /if you are not the (intended|named)/.source,
  /if you (have )?received this (e-?mail|message|communication) (in error|by mistake)/.source,
  /^disclaimer\b/.source,
  /this email is generated through/.source,
  /registered in (england|scotland|wales|ireland|northern ireland)|registered office|company (registration )?(no\b|number)/.source,
  /\bunsubscribe\b/.source,
  /^sent from my\b|^get outlook for\b/.source,
  // E-signature lure templates end with "Sent to <recipient>"; a stolen thread can follow with no header.
  /^sent to \S+@\S+\.\w+$/.source,
  /^google llc\b|you (have )?received this (e-?mail|message) because|you('re| are) receiving this (e-?mail|message)/.source,
  /avis de confidentialit|ce (message|courriel|mail) (et toutes|est confidentiel|est destiné)/.source,
].join('|'), 'i');

interface Anchor {
  url: URL | null;
  text: string;
}

interface ParsedMessage {
  lines: string[];
  anchors: Anchor[];
  /** First line after the message proper (quoted thread, notice); lines.length when none. */
  end: number;
}

/**
 * Plain-text lines. Raw HTML whitespace is collapsed first so only <br> and
 * block ends make lines; an empty block (<p>&nbsp;</p>, <div><br></div>) or a
 * margin-spaced block is the blank line that separates paragraphs.
 */
function parseMessage(html: string): ParsedMessage {
  const anchors: Anchor[] = [];
  const s = visibleHtml(html)
    .replace(ANCHOR_RE, (_m, attrs: string, inner: string) => {
      const href = hrefOf(attrs);
      anchors.push({ url: href ? resolveHref(href) : null, text: htmlToText(inner) });
      return `${inner}\uE000${anchors.length - 1}\uE001`;
    })
    // Outlook on the web and templates space paragraphs with CSS margins; Outlook
    // desktop and Gmail use empty blocks (<p>&nbsp;</p>, <div><br></div>).
    .replace(/<(div|p)\b[^>]*margin-(top|bottom)\s*:\s*(1em|[89]px|[1-9]\dpx)[^>]*>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote|ul|ol|center|section|article|header|footer)\s*>/gi, '\n')
    .replace(/<\/(td|th)\s*>/gi, ' ')
    .replace(/<[^>]+>/g, '');
  const lines = decodeEntities(s)
    .replace(INVISIBLE_RE, '')
    .replace(NBSP_RE, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t\f\v]+/g, ' ').trim());

  let end = lines.length;
  let started = false;
  for (let i = 0; i < lines.length; i++) {
    const plain = stripMarks(lines[i]);
    if (!plain) continue;
    if (!started && BANNER_RE.test(plain)) continue;
    if (CUT_RE.test(plain)) {
      if (started) { end = i; break; }
      continue;
    }
    started = true;
  }
  return { lines, anchors, end };
}

/** Links in the message proper, in reading order (not in the stolen thread pasted under it). */
function ownAnchors(msg: ParsedMessage): Anchor[] {
  const out: Anchor[] = [];
  for (const line of msg.lines.slice(0, msg.end)) {
    for (const m of line.matchAll(ANCHOR_MARK_RE)) out.push(msg.anchors[Number(m[1])]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Lure
// ---------------------------------------------------------------------------

const IMAGE_PATH_RE = /\.(png|jpe?g|gif|svg|webp|ico|bmp)$/i;
const CTA_RE = /\b(view|open|review|access|approve|complete|download|sign|pay|read|see|check|confirm|verify|acc[ée]der|ouvrir|consulter|voir|t[ée]l[ée]charger)\b|→/i;

interface LureContext {
  senderEmail: string;
  /** The scorer's foreign hosts, strongest first (analyzeContent().lureHosts). */
  lureHosts: string[];
  ownDomains: Set<string>;
}

/**
 * The host the card should cross out. The scorer lists every foreign link in
 * source order, which can start with bait links hidden in MSO comments, a logo
 * image, or links in the stolen thread pasted under the phish (a forwarded
 * Jotform receipt, a JobStreet newsletter, not always behind a "From:" line).
 * Prefer what the reader could click in the message itself, in reading order:
 * the first link that is suspicious or a call-to-action button, then a
 * suspicious host written in the text, then any foreign link.
 */
function pickLure(msg: ParsedMessage, ctx: LureContext): string {
  const senderReg = registrableDomain(emailDomain(ctx.senderEmail));
  const strong = (h: string) => {
    const reg = registrableDomain(h);
    return !!abuseReason(h) || isLookalikeDomain(reg, senderReg) || brandInSubdomain(h, reg, senderReg);
  };
  const foreign = (h: string) => {
    const reg = registrableDomain(h);
    return reg !== senderReg && !ctx.ownDomains.has(reg) && (!isAllowlisted(h) || ctx.lureHosts.includes(h));
  };
  const links = ownAnchors(msg)
    .filter((a): a is { url: URL; text: string } => !!a.url && !IMAGE_PATH_RE.test(a.url.pathname))
    .map((a) => ({ host: hostOf(a.url), text: a.text }))
    .filter((l) => foreign(l.host));
  const text = msg.lines.slice(0, msg.end).map(stripMarks).join('\n').toLowerCase();

  return links.find((l) => strong(l.host) || CTA_RE.test(l.text))?.host ??
    ctx.lureHosts.find((h) => strong(h) && text.includes(h)) ??
    links[0]?.host ??
    ctx.lureHosts[0] ??
    '';
}

export function pickLureHost(input: LureContext & { html: string }): string {
  return pickLure(parseMessage(input.html), input);
}

const trimToken = (t: string) => t.replace(/^[("'<[“‘]+/, '').replace(/[)"'>\]”’.,;:!?]+$/, '');

/**
 * The lure as it appeared: the first link to the lure host (rewriters removed,
 * since the recipient's gateway added those, not the attacker), else the text
 * token naming it ("copy and paste link: lure.example.com").
 */
function lureUrlIn(msg: ParsedMessage, html: string, host: string): string | null {
  if (!host) return null;
  const linked = [...ownAnchors(msg), ...msg.anchors].find((a) => a.url && hostOf(a.url) === host)?.url;
  if (linked) return linked.href.slice(0, MAX_LURE_URL_CHARS);
  for (const m of html.matchAll(/\bhref\s*=\s*["']?\s*([^"'\s>]+)/gi)) {
    const u = resolveHref(m[1]);
    if (u && hostOf(u) === host) return u.href.slice(0, MAX_LURE_URL_CHARS);
  }
  const token = htmlToText(html).split(/\s+/).find((t) => t.toLowerCase().includes(host));
  return token ? trimToken(token).slice(0, MAX_LURE_URL_CHARS) : null;
}

export function findLureUrl(html: string, lureHost: string): string | null {
  return lureUrlIn(parseMessage(html), html, lureHost.toLowerCase());
}

// ---------------------------------------------------------------------------
// Body excerpt
// ---------------------------------------------------------------------------

/** Phone, address-only, "M: …" / "E: …" labels, or a bare non-lure URL: signature detail. */
const CONTACT_LINE_RES = [
  /^[+()\d][\d\s().+-]{6,}$/,
  /^(tel|telephone|phone|mobile|mob|cell|fax|office|direct|main|e-?mail|web|website|o|m|t|c|f|p|e|w)\s*[.:]/i,
  /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/,
  /^(https?:\/\/|www\.)\S+$/i,
];

const SIGN_OFF_RE = /^(kind(est)? |best |warm(est)? |many |with )?(regards|wishes|thanks( (and|&) regards)?|thank you|cheers|sincerely|cordialement|bien (à|a) vous|merci|respectfully|best|yours (truly|sincerely|faithfully))\b[\s,.!]*$/i;
/** Name and title after the sign-off. */
const SIGNATURE_LINES = 2;

/**
 * The message's own words as paragraphs, up to the signature's name and title.
 * The first link to the lure host leaves LURE_MARK after its text.
 */
function messageParagraphs(msg: ParsedMessage, lureHost: string): string[][] {
  const lureAnchor = lureHost ? msg.anchors.findIndex((a) => a.url && hostOf(a.url) === lureHost) : -1;
  const lines = msg.lines.slice(0, msg.end).map((line) =>
    line.replace(ANCHOR_MARK_RE, (_m, n: string) => (Number(n) === lureAnchor ? LURE_MARK : ''))
  );
  const hasLure = (line: string) => line.includes(LURE_MARK) || (!!lureHost && line.toLowerCase().includes(lureHost));

  const out: string[][] = [];
  let cur: string[] = [];
  let sigLeft: number | null = null;
  const flush = () => {
    if (cur.length) out.push(cur);
    cur = [];
  };
  for (const line of lines) {
    if (!line || line === LURE_MARK) {
      // An image-only lure button: attach its mark to the text just above it.
      if (line === LURE_MARK) {
        const host = cur.length ? cur : out[out.length - 1];
        if (host) host[host.length - 1] += LURE_MARK;
      }
      // Blank lines inside a signature ("Kind Regards," / blank / "Declan Guy") keep it one paragraph.
      if (sigLeft === null) flush();
      continue;
    }
    const lure = hasLure(line);
    const started = out.length > 0 || cur.length > 0;
    if (!lure && !started && (BANNER_RE.test(line) || CUT_RE.test(line))) continue;
    if (!lure && started && CONTACT_LINE_RES.some((re) => re.test(line))) break;
    if (sigLeft !== null) {
      cur.push(line);
      if (SIGN_OFF_RE.test(line)) { sigLeft = SIGNATURE_LINES; continue; }
      if (--sigLeft === 0) break;
      continue;
    }
    cur.push(line);
    if (line.length <= 40 && SIGN_OFF_RE.test(line)) sigLeft = SIGNATURE_LINES;
  }
  flush();
  return out;
}

function clipWords(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/**
 * Body excerpt for the card: the message's paragraphs with the lure on a
 * paragraph of its own (so the renderer draws the red box in place), cut
 * before quoted threads, notices and long signatures, ≤ 8 paragraphs / ~600 chars.
 */
function excerptOf(
  msg: ParsedMessage,
  lureHost: string,
  lureUrl: string | null,
  cleanLure: (s: string) => string = (s) => s,
): string {
  const host = lureHost.toLowerCase();
  let paras = messageParagraphs(msg, host).map((lines) => lines.join('\n'));
  let lureIdx = -1;

  // The lure written out in the text: split it onto its own paragraph.
  const textIdx = host ? paras.findIndex((p) => p.toLowerCase().includes(host)) : -1;
  if (textIdx >= 0) {
    const p = paras[textIdx].replaceAll(LURE_MARK, '');
    const tokens = p.split(/(\s+)/);
    const ti = tokens.findIndex((t) => t.toLowerCase().includes(host));
    const before = tokens.slice(0, ti).join('').trim();
    const token = cleanLure(trimToken(tokens[ti]));
    const after = tokens.slice(ti + 1).join('').trim();
    paras.splice(textIdx, 1, ...[before, token, after].filter(Boolean));
    lureIdx = textIdx + (before ? 1 : 0);
  } else {
    // A linked button or phrase: the link box goes right after its paragraph.
    // The renderer draws the box from the payload's l; the paragraph only has to name the host.
    const markIdx = paras.findIndex((p) => p.includes(LURE_MARK));
    if (markIdx >= 0 && (lureUrl || host)) {
      paras.splice(markIdx + 1, 0, lureUrl && lureUrl.length <= 100 ? lureUrl : host);
      lureIdx = markIdx + 1;
    }
  }
  paras = paras.map((p) => p.replaceAll(LURE_MARK, '').trim());

  const picked: string[] = [];
  let total = 0;
  for (let i = 0; i < paras.length && picked.length < MAX_PARAGRAPHS; i++) {
    const p = paras[i];
    if (!p) continue;
    // The renderer shows the lure as a box with the URL clipped to 64 chars.
    const cost = i === lureIdx ? Math.min(p.length, 80) : p.length;
    if (total + cost <= MAX_BODY_CHARS) {
      picked.push(p);
      total += cost + 2;
      continue;
    }
    // Over budget: keep the lines that still fit, or a clipped first line, then stop.
    const lines = p.split('\n');
    const kept: string[] = [];
    for (const line of lines) {
      if (total + line.length > MAX_BODY_CHARS) break;
      kept.push(line);
      total += line.length + 1;
    }
    const room = MAX_BODY_CHARS - total;
    if (kept.length > 0) picked.push(kept.join('\n'));
    else if (picked.length === 0 || room >= 120) picked.push(clipWords(lines[0], Math.max(room, 120)));
    break;
  }
  return picked.join('\n\n');
}

export function bodyExcerpt(html: string, lureHost: string, lureUrl: string | null): string {
  return excerptOf(parseMessage(html), lureHost, lureUrl);
}

// ---------------------------------------------------------------------------
// Signing (must match cyberlead server/phishcard.ts signPhishCard)
// ---------------------------------------------------------------------------

function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * base64url(HMAC-SHA256(key, body)) for a token's first part. In production the
 * key stays in Vault and Postgres signs (sign_phish_card RPC); hmacSigner is the
 * same computation in-process.
 */
export type PhishCardSigner = (body: string) => Promise<string>;

export function hmacSigner(secret: string): PhishCardSigner {
  const enc = new TextEncoder();
  const key = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return async (body) => b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await key, enc.encode(body))));
}

export async function signPhishCard(payload: PhishCardPayload, signer: PhishCardSigner): Promise<string> {
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  return `${body}.${await signer(body)}`;
}

export const phishCardUrl = (token: string) => `${PHISH_CARD_BASE}${token}.png`;

/** Signs the card, dropping trailing paragraphs until the token fits MAX_TOKEN_CHARS. */
export async function phishCardToken(payload: PhishCardPayload, signer: PhishCardSigner): Promise<string> {
  let p = payload;
  let token = await signPhishCard(p, signer);
  while (token.length > MAX_TOKEN_CHARS) {
    const paras = p.b.split('\n\n');
    if (paras.length > 1) p = { ...p, b: paras.slice(0, -1).join('\n\n') };
    else if (p.b.length > 120) p = { ...p, b: clipWords(p.b, Math.floor(p.b.length * 0.7)) };
    else break;
    token = await signPhishCard(p, signer);
  }
  return token;
}

// ---------------------------------------------------------------------------
// Redaction: our mailboxes, brands and personas never leave in a card
// ---------------------------------------------------------------------------
// The phish was usually addressed to one of our sender personas on another of
// our brands ("Hello scarlett.white@aiautomatedleads.com", "Vendor Aging
// Reports – Fast Deals Ai"). The card goes to the hacked business and its
// payload is readable base64 in the image URL, so all of that is replaced
// before signing. cyberlead's redactRecipient is only a safety net.

export interface Persona {
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  displayName?: string | null;
}

export interface RedactionContext {
  /** The hacked mailbox; addresses, brand and people on its domain stay. */
  senderEmail: string;
  senderName?: string;
  /** Registrable domains of every mailbox the org owns, plus its primary domain. */
  orgDomains: Iterable<string>;
  /** The mailbox that received the phish. */
  persona?: Persona | null;
}

export type Redactor = (text: string) => string;

const OUR_ADDRESS = '[our address]';
const OUR_COMPANY = '[our company]';
const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const GREETING_RE = /^([ \t]*(?:hi|hello|hey|dear|hiya|hallo|hola|ciao|bonjour|salut))[ \t]+(?:\[our address\]|\p{L}[\p{L}'’.-]*)(?:[ \t]+\p{L}[\p{L}'’.-]*){0,2}(?=[ \t]*(?:[,!:;?]|$))/gimu;
/** Words in a persona's display name that are not a name. */
const NOT_A_NAME = new Set(['team', 'sales', 'info', 'support', 'admin', 'contact', 'hello', 'office', 'mail', 'the', 'and', 'from']);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const compactOf = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, '');

function nameTokens(...parts: Array<string | null | undefined>): string[] {
  const out = new Set<string>();
  for (const part of parts) {
    for (const t of (part ?? '').split(/[\s._+-]+/)) {
      const w = t.toLowerCase().replace(/[^\p{L}'’]/gu, '');
      if (w.length >= 3 && !NOT_A_NAME.has(w)) out.add(w);
    }
  }
  return [...out];
}

/** "fast-deals-ai.com" matches "fast-deals-ai", "Fast Deals Ai", "fastdealsai", "FastDealsAI.com". */
function brandPattern(reg: string): string {
  const compact = compactOf(domainLabel(reg));
  if (compact.length < 5) return `(?:www\\.)?${escapeRe(reg)}`;
  return `(?:www\\.)?${[...compact].map(escapeRe).join('[\\s._-]?')}(?:\\.[a-z]{2,24}){0,2}`;
}

export function makeRedactor(ctx: RedactionContext): Redactor {
  const senderReg = registrableDomain(emailDomain(ctx.senderEmail));
  const orgRegs = new Set([...ctx.orgDomains].map((d) => registrableDomain(d.toLowerCase())).filter((d) => d && d !== senderReg));
  const brandRe = orgRegs.size
    ? new RegExp(`(?<![\\p{L}\\d])(?:${[...orgRegs].map(brandPattern).join('|')})(?![\\p{L}\\d])`, 'giu')
    : null;
  // The hacked person's own names stay, even when a persona shares one.
  const senderNames = new Set(nameTokens(ctx.senderEmail.split('@')[0], ctx.senderName));
  const personaNames = nameTokens(
    ctx.persona?.email?.split('@')[0],
    ctx.persona?.firstName,
    ctx.persona?.lastName,
    ctx.persona?.displayName,
  ).filter((n) => !senderNames.has(n));

  return (text: string) => {
    if (!text) return text;
    const names = new Set(personaNames);
    let out = text.replace(EMAIL_RE, (addr) => {
      const reg = registrableDomain(emailDomain(addr));
      if (reg === senderReg) return addr;
      if (orgRegs.has(reg)) for (const n of nameTokens(addr.split('@')[0])) if (!senderNames.has(n)) names.add(n);
      return OUR_ADDRESS;
    });
    out = out.replace(GREETING_RE, '$1 there');
    if (brandRe) out = out.replace(brandRe, OUR_COMPANY);
    if (names.size) {
      const namesRe = new RegExp(`(?<![\\p{L}\\d])(?:${[...names].map(escapeRe).join('|')})(?![\\p{L}\\d])`, 'giu');
      out = out.replace(namesRe, OUR_COMPANY);
    }
    return out.replace(/\[our company\](?:[\s,&/·|-]+\[our company\])+/g, OUR_COMPANY);
  };
}

/** Per-recipient identifiers live in the query, the fragment or an encoded path segment. */
function looksLikeIdentity(segment: string, brands: string[]): boolean {
  let s = segment;
  try {
    s = decodeURIComponent(segment);
  } catch { /* keep raw */ }
  if (s.includes('@')) return true;
  if (!/^[A-Za-z0-9+/_=-]{12,}$/.test(s)) return false;
  try {
    const b64 = s.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)).toLowerCase();
    return decoded.includes('@') || brands.some((b) => decoded.replace(/[^a-z0-9]/g, '').includes(b));
  } catch {
    return false;
  }
}

/** The lure as shown on the card: no query or fragment, no encoded recipient, redacted. */
function cleanLureLink(raw: string, redact: Redactor, brands: string[]): string {
  const hasScheme = /^https?:\/\//i.test(raw);
  try {
    const u = new URL(hasScheme ? raw : `http://${raw}`);
    const path = u.pathname.split('/').map((seg) => (seg && looksLikeIdentity(seg, brands) ? '…' : seg)).join('/');
    return redact(hasScheme ? `${u.protocol}//${u.host}${path}` : `${u.host}${path === '/' ? '' : path}`);
  } catch {
    return redact(raw.split(/[?#]/)[0]);
  }
}

// ---------------------------------------------------------------------------
// Contact names
// ---------------------------------------------------------------------------

/** Words attackers put in a mailbox's display name ("WorkFlow Notifys", "Noreply_System_Approval"). */
const FAKE_NAME_RE = /notif|no-?reply|system|workflow|\bteam\b|admin|\binfo\b|support|billing|document|approval|service|secure|portal|\bmail|account|office|payroll|helpdesk/i;

const titleCase = (s: string) =>
  s.split(/([\s'’-])/).map((w) => (w.length > 1 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toUpperCase())).join('');
const needsCase = (s: string) => /\p{L}/u.test(s) && (s === s.toLowerCase() || s === s.toUpperCase());

/**
 * {{first_name}} for a hacked-mailbox contact. A name that came from the phish's
 * display name is cleared when it is not a person ("Notification") and
 * title-cased when it is ("sam mcquade" → "Sam Mcquade"); a name from anywhere
 * else (a CSV import) is only cleared when it is plainly fake. Empty first_name
 * makes ACA greet "Hi there".
 */
export function cleanContactName(input: {
  firstName: string | null;
  lastName: string | null;
  company?: string | null;
  senderEmail: string;
  fromName: string;
}): { firstName: string | null; lastName: string | null } {
  const first = (input.firstName ?? '').trim();
  const last = (input.lastName ?? '').trim();
  if (!first && !last) return { firstName: input.firstName, lastName: input.lastName };
  const label = compactOf(domainLabel(registrableDomain(emailDomain(input.senderEmail))));
  const company = compactOf(input.company ?? '');
  const isCompany = (s: string) => !!s && ((!!company && compactOf(s) === company) || (!!label && compactOf(s) === label));
  const fake = (s: string) => !!s && (FAKE_NAME_RE.test(s) || /[_\d@]/.test(s) || !/\p{L}/u.test(s) || isCompany(s));
  const whole = [first, last].filter(Boolean).join(' ');

  if (input.fromName && compactOf(whole) === compactOf(input.fromName)) {
    if (fake(input.fromName) || fake(first) || fake(whole)) return { firstName: null, lastName: null };
    return {
      firstName: first && needsCase(first) ? titleCase(first) : input.firstName,
      lastName: last && needsCase(last) ? titleCase(last) : input.lastName,
    };
  }
  if (isCompany(whole)) return { firstName: null, lastName: null };
  return { firstName: fake(first) ? null : input.firstName, lastName: fake(last) ? null : input.lastName };
}

// ---------------------------------------------------------------------------
// Everything for one message
// ---------------------------------------------------------------------------

export interface EvidenceInput extends LureContext {
  html: string;
  fromName: string;
  subject: string;
  receivedAt: string;
  /** Used when the message itself names no lure (stored verdict's first host). */
  fallbackLureHost?: string;
  /** The mailbox that received it; its persona is redacted along with every org brand. */
  persona?: Persona | null;
}

export interface Evidence {
  phishDate: string;
  /** Redacted: what the card and custom_fields carry. */
  lureHost: string;
  lureUrl: string | null;
  subject: string;
  payload: PhishCardPayload;
}

export function buildEvidence(input: EvidenceInput): Evidence {
  const msg = parseMessage(input.html);
  const host = (pickLure(msg, input) || input.fallbackLureHost || '').toLowerCase();
  const rawLure = lureUrlIn(msg, input.html, host);
  const redact = makeRedactor({
    senderEmail: input.senderEmail,
    senderName: input.fromName,
    orgDomains: input.ownDomains,
    persona: input.persona,
  });
  const brands = [...input.ownDomains].map((d) => compactOf(domainLabel(registrableDomain(d)))).filter((b) => b.length >= 5);
  const clean = (s: string) => cleanLureLink(s, redact, brands);
  const lureUrl = rawLure ? clean(rawLure) : null;
  const name = redact(input.fromName.trim());
  const subject = redact(input.subject).slice(0, 200);
  const payload: PhishCardPayload = {
    v: 1,
    n: name && !name.includes('@') && name.toLowerCase() !== input.senderEmail.toLowerCase() ? name.slice(0, 80) : undefined,
    e: input.senderEmail,
    s: subject,
    d: new Date(input.receivedAt).toISOString(),
    b: redact(excerptOf(msg, host, lureUrl, clean)),
    l: lureUrl ?? undefined,
    h: redact(host) || undefined,
  };
  return { phishDate: phishDateLabel(input.receivedAt), lureHost: payload.h ?? '', lureUrl, subject, payload };
}
