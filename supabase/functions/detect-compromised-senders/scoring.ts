/**
 * Phishing scoring for inbound email — pure functions, no I/O.
 *
 * The case this exists for: a real small business gets its mailbox taken over,
 * and the attacker mails everyone in that mailbox a "proposal / shared document"
 * lure. Our cold-email senders are in those mailboxes, so the phish lands in the
 * ACA inbox from a sender that looks legitimate (it IS the real domain). Email
 * headers are not stored (crm_messages.email_headers is {}), so there is no
 * SPF/DKIM to lean on — everything here is content + history.
 *
 * Signals and weights (flag at FLAG_THRESHOLD, and only when at least one
 * "phishy" signal is present, so a cold pitch with a webflow.io link and no lure
 * is never flagged on weak signals alone):
 *
 *   abuse_host         +3  free site builder / open redirect / personal SharePoint / junk TLD
 *   lookalike_domain   +3  link domain one or two edits from the sender's (lanceapartner → lanceapartners)
 *   brand_in_subdomain +3  sender's brand as a subdomain of an unrelated domain (elatestaff…docx.kalvutiren.com)
 *   compromise_notice  +4  "my email account was compromised, delete any emails from me"
 *   brand_in_path      +2  unrelated host with the sender's brand in the path (lure page built for the victim)
 *   lure               +2  proposal / RFP / shared document / eDocument / disbursement / secure PDF / action required
 *   foreign_link       +1  a linked host that is neither the sender's domain nor allowlisted
 *   not_reply          +1  no In-Reply-To, or one that matches nothing we sent (computed by the caller)
 *   first_contact      +1  first inbound message ever from this contact (computed by the caller)
 */

export const FLAG_THRESHOLD = 5;
export const SCORER_VERSION = 1;

export type PhishingKind = 'hacked_mailbox' | 'impersonation' | 'scam';

export interface HostFinding {
  host: string;
  reason: string;
}

export interface ContentAnalysis {
  /** Signals derivable from the message alone. */
  signals: Record<string, number>;
  reasons: string[];
  lureHosts: string[];
  lurePhrases: string[];
  isNewsletter: boolean;
  /** abuse / lookalike / brand-in-subdomain / compromise notice: strong enough to beat the newsletter exclusion. */
  hasHardSignal: boolean;
  /** lure, compromise notice, lookalike or brand-in-subdomain: required for a flag. */
  hasPhishySignal: boolean;
  compromiseNotice: boolean;
  lookalike: boolean;
  /** The sender's brand shows up in the subject/display name, i.e. the mail claims to be from its own domain. */
  claimsUnrelatedCompany: boolean;
}

// ---------------------------------------------------------------------------
// Domains
// ---------------------------------------------------------------------------

const MULTI_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'net.uk', 'sch.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au', 'id.au',
  'co.nz', 'org.nz', 'net.nz', 'co.za', 'org.za', 'com.br', 'net.br', 'com.mx', 'co.jp', 'ne.jp',
  'co.in', 'net.in', 'org.in', 'com.sg', 'com.hk', 'com.tr', 'co.il', 'com.cn', 'com.ar', 'co.kr',
  'com.my', 'com.ph', 'com.pk', 'com.ng', 'co.id', 'com.tw', 'com.sa', 'com.eg', 'co.th', 'com.vn',
  'com.co', 'com.pe', 'com.ua', 'qc.ca', 'on.ca', 'bc.ca', 'ab.ca', 'gc.ca', 'com.es', 'com.pl',
  'co.at', 'or.at', 'com.cy', 'com.mt', 'co.ke', 'com.gh',
]);

export function registrableDomain(host: string): string {
  const h = host.toLowerCase().replace(/\.$/, '').replace(/^www\d?\./, '');
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const lastTwo = parts.slice(-2).join('.');
  return MULTI_PART_SUFFIXES.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo;
}

/** "examplecompany7.test" → "lanceapartner", "examplecompany8.co.uk" → "elatestaff". */
export function domainLabel(reg: string): string {
  return reg.split('.')[0] ?? reg;
}

export function emailDomain(email: string | null | undefined): string {
  const at = (email ?? '').lastIndexOf('@');
  return at >= 0 ? (email ?? '').slice(at + 1).trim().toLowerCase() : '';
}

const FREE_MAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'yahoo.fr', 'ymail.com', 'rocketmail.com',
  'hotmail.com', 'hotmail.co.uk', 'hotmail.fr', 'outlook.com', 'outlook.fr', 'live.com', 'live.co.uk',
  'live.fr', 'msn.com', 'aol.com', 'icloud.com', 'me.com', 'mac.com', 'gmx.net', 'gmx.com', 'gmx.de',
  'gmx.at', 'gmx.ch', 'web.de', 't-online.de', 'mail.com', 'email.com', 'proton.me', 'protonmail.com',
  'pm.me', 'zoho.com', 'zohomail.com', 'yandex.com', 'yandex.ru', 'mail.ru', 'inbox.ru', 'bk.ru',
  'list.ru', 'qq.com', '163.com', '126.com', 'sina.com', 'naver.com', 'orange.fr', 'wanadoo.fr',
  'free.fr', 'sfr.fr', 'laposte.net', 'libero.it', 'virgilio.it', 'tiscali.it', 'btinternet.com',
  'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'cox.net', 'charter.net', 'bigpond.com',
  'optusnet.com.au', 'shaw.ca', 'rogers.com', 'sympatico.ca', 'tutanota.com', 'fastmail.com',
  'hushmail.com', 'rediffmail.com', 'seznam.cz', 'wp.pl', 'o2.pl', 'interia.pl',
]);

/** noreply@, microsoft-noreply@, notifications@, mailer-daemon@ … */
export const AUTOMATED_SENDER_RE = /^[^@]*(no-?reply|do-?not-?reply|notifications?)[^@]*@|^(mailer-daemon|postmaster)@/i;

/**
 * Our own Message-IDs carry our sending domain (<person1@demo-sales-ai.test>), sometimes
 * mangled by the receiving gateway (…@demosalesai.test-alert). True when any of the
 * In-Reply-To / References ids points at one of the org's domains.
 */
export function threadIdsPointAtOwnDomain(ids: string[], ownDomains: Set<string>): boolean {
  for (const id of ids) {
    const m = id.toLowerCase().match(/@([a-z0-9.-]+\.[a-z]{2,})/);
    if (m && ownDomains.has(registrableDomain(m[1]))) return true;
  }
  return false;
}

/** "Re: RE: Fwd: 2 calls on us" → "2 calls on us". */
export function baseSubject(subject: string): string {
  return (subject ?? '')
    .replace(/^\s*((re|aw|sv|tr|r|réf|ref|fw|fwd|wg)\s*(\[\d+\])?\s*:\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isFreeMailDomain(domain: string): boolean {
  return FREE_MAIL_DOMAINS.has(domain.toLowerCase());
}

/**
 * Hosts that show up in ordinary business mail and say nothing about the sender:
 * Google / Microsoft / social / scheduling. Matched on the registrable domain.
 */
const ALLOWLISTED_DOMAINS = new Set([
  'google.com', 'googleusercontent.com', 'gstatic.com', 'googleapis.com', 'g.page', 'g.co',
  'youtube.com', 'youtu.be', 'gmail.com', 'google.fr', 'google.co.uk',
  'microsoft.com', 'office.com', 'office365.com', 'office.net', 'outlook.com', 'live.com', 'aka.ms',
  'microsoftonline.com', 'sharepoint.com', 'bing.com', 'msn.com', 'skype.com', 'windows.com',
  'linkedin.com', 'lnkd.in', 'facebook.com', 'fb.com', 'fb.me', 'instagram.com', 'twitter.com', 'x.com',
  'tiktok.com', 'pinterest.com', 'threads.net', 'whatsapp.com', 'wa.me', 'snapchat.com', 'reddit.com',
  'calendly.com', 'zoom.us', 'teams.live.com', 'apple.com', 'icloud.com', 'loom.com', 'vimeo.com',
  'wisestamp.com', 'schema.org', 'w3.org', 'gravatar.com', 'hubspot.com', 'docusign.net', 'docusign.com',
  'adobe.com', 'dropbox.com', 'slack.com', 'zoominfo.com', 'trustpilot.com', 'yelp.com',
  'onmicrosoft.com', 'azure.net', 'azure.com', 'windows.net',
]);

/**
 * SaaS where every customer gets a subdomain or path of their own
 * (pitzlfinancial.sharefile.com, encyro.com/jmjltd-cpa, wizardspodcast.systeme.io).
 * The sender's brand showing up there is normal, not a lure built for the victim.
 */
const TENANT_PLATFORMS = new Set([
  'systeme.io', 'sharefile.com', 'sharefile.eu', 'citrixdata.com', 'encyro.com', 'kajabi.com', 'mykajabi.com',
  'kartra.com', 'clickfunnels.com', 'myclickfunnels.com', 'hs-sites.com', 'hubspotpagebuilder.com',
  'zendesk.com', 'freshdesk.com', 'force.com', 'salesforce.com', 'typeform.com', 'atlassian.net',
  'myshopify.com', 'squarespace.com', 'teachable.com', 'thinkific.com', 'podia.com', 'gumroad.com',
  'wordpress.com', 'blogspot.com', 'webex.com', 'egnyte.com', 'box.com', 'smartsheet.com', 'monday.com',
  'bamboohr.com', 'workable.com', 'lever.co', 'greenhouse.io', 'clio.com', 'smartvault.com', 'canopytax.com',
  'taxdome.com', 'liscio.me', 'citrix.com', 'brightfile.com', 'verifyle.com', 'suralink.com', 'docsend.com',
  'mailchimpsites.com', 'linktr.ee', 'beacons.ai', 'stan.store', 'substack.com', 'beehiiv.com', 'ghost.io',
]);

export function isTenantPlatform(host: string): boolean {
  return TENANT_PLATFORMS.has(registrableDomain(host));
}

/** Hosts an attacker can stand a lure page on for free, or bounce a click through. */
const ABUSE_HOST_SUFFIXES: Array<[string, string]> = [
  ['draftium.site', 'free_site_builder'], ['weeblysite.com', 'free_site_builder'],
  ['weebly.com', 'free_site_builder'], ['wixsite.com', 'free_site_builder'], ['wixstudio.io', 'free_site_builder'],
  ['webflow.io', 'free_site_builder'], ['framer.website', 'free_site_builder'], ['framer.app', 'free_site_builder'],
  ['godaddysites.com', 'free_site_builder'], ['square.site', 'free_site_builder'], ['carrd.co', 'free_site_builder'],
  ['mystrikingly.com', 'free_site_builder'], ['jimdosite.com', 'free_site_builder'],
  ['jimdofree.com', 'free_site_builder'], ['site123.me', 'free_site_builder'], ['tilda.ws', 'free_site_builder'],
  ['ukit.me', 'free_site_builder'], ['000webhostapp.com', 'free_site_builder'], ['notion.site', 'free_site_builder'],
  ['canva.site', 'free_site_builder'], ['typedream.app', 'free_site_builder'], ['softr.app', 'free_site_builder'],
  ['bubbleapps.io', 'free_site_builder'], ['sites.google.com', 'free_site_builder'],
  ['glitch.me', 'free_hosting'], ['netlify.app', 'free_hosting'], ['vercel.app', 'free_hosting'],
  ['pages.dev', 'free_hosting'], ['workers.dev', 'free_hosting'], ['firebaseapp.com', 'free_hosting'],
  ['web.app', 'free_hosting'], ['r2.dev', 'free_hosting'], ['azurewebsites.net', 'free_hosting'],
  ['blob.core.windows.net', 'free_hosting'], ['web.core.windows.net', 'free_hosting'],
  ['storage.googleapis.com', 'free_hosting'], ['ipfs.io', 'free_hosting'], ['dweb.link', 'free_hosting'],
  ['jotform.com', 'form_builder'], ['jotfor.ms', 'form_builder'],
  ['mailinblack.com', 'open_redirect'], ['hs-sales-engage.com', 'open_redirect'],
  ['url.jobstreet.com', 'open_redirect'],
];

const ABUSE_TLDS = new Set([
  'xyz', 'top', 'click', 'icu', 'cfd', 'sbs', 'buzz', 'monster', 'rest', 'quest', 'lat', 'cyou', 'bond',
  'autos', 'boats', 'mom', 'beauty', 'hair', 'skin', 'makeup', 'zip', 'mov', 'country', 'gq', 'tk', 'ml',
  'ga', 'cf',
]);

/** Newsletter / ESP sending and tracking hosts. Their presence means bulk mail, not a person. */
const ESP_HOST_PATTERNS: RegExp[] = [
  /(^|\.)kit-mail\d*\.com$/, /(^|\.)convertkit[\w-]*\.com$/, /(^|\.)ck\.page$/, /(^|\.)list-manage\.com$/,
  /(^|\.)mailchimp\.com$/, /(^|\.)mcusercontent\.com$/, /(^|\.)campaign-archive\.com$/, /(^|\.)beehiiv\.com$/,
  /(^|\.)substack\.com$/, /(^|\.)mailerlite\.com$/, /(^|\.)mlsend\.com$/, /(^|\.)klaviyo(mail)?\.com$/,
  /(^|\.)customeriomail\.com$/, /(^|\.)sendibt\d*\.com$/, /(^|\.)constantcontact\.com$/, /(^|\.)rs6\.net$/,
  /(^|\.)getresponse\.com$/, /(^|\.)aweber\.com$/, /(^|\.)activehosted\.com$/, /(^|\.)mailjet\.com$/,
  /(^|\.)hubspotlinks\.com$/, /(^|\.)hubspotemail\.net$/, /(^|\.)hs-analytics\.net$/, /(^|\.)mailgun\.org$/,
  /(^|\.)emlnk\d*\.com$/, /(^|\.)ghost\.io$/, /(^|\.)flodesk\.com$/, /(^|\.)omnisend\.com$/,
];

export function abuseReason(host: string): string | null {
  const h = host.toLowerCase();
  if (/-my\.sharepoint\.com$/.test(h)) return 'personal_sharepoint';
  if (/^ablink\./.test(h)) return 'open_redirect';
  for (const [suffix, why] of ABUSE_HOST_SUFFIXES) {
    if (h === suffix || h.endsWith(`.${suffix}`)) return why;
  }
  const tld = h.split('.').pop() ?? '';
  if (ABUSE_TLDS.has(tld)) return 'abuse_tld';
  return null;
}

export function isAllowlisted(host: string): boolean {
  return ALLOWLISTED_DOMAINS.has(registrableDomain(host));
}

function isEspHost(host: string): boolean {
  return ESP_HOST_PATTERNS.some((p) => p.test(host));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 3) return 99;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * A domain one or two edits from the sender's (examplecompany7.test → examplecompany7s.org).
 * The same name on another TLD (webinarjam.net / webinarjam.com, valentin-chambraud /
 * valentinchambraud) is how real companies hold their brand, so it does not count.
 */
export function isLookalikeDomain(hostReg: string, senderReg: string): boolean {
  if (!senderReg || hostReg === senderReg) return false;
  const a = compact(domainLabel(hostReg));
  const b = compact(domainLabel(senderReg));
  if (b.length < 5 || a === b) return false;
  const d = levenshtein(a, b);
  return d > 0 && d <= (b.length >= 9 ? 2 : 1);
}

function compact(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function brandInSubdomain(host: string, hostReg: string, senderReg: string): boolean {
  const brand = compact(domainLabel(senderReg));
  if (brand.length < 5 || hostReg === senderReg || TENANT_PLATFORMS.has(hostReg)) return false;
  const sub = host.length > hostReg.length ? host.slice(0, host.length - hostReg.length - 1) : '';
  return sub.length > 0 && compact(sub).includes(brand);
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

export function htmlToText(html: string): string {
  return (html ?? '')
    .replace(/<(style|script|head|title)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h\d|table)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

const HREF_RE = /\bhref\s*=\s*["']?\s*([^"'\s>]+)/gi;
const TEXT_URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;
const WWW_RE = /\bwww\d?\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
// Bare "something.com" in the text, not part of an email address. Only used for the
// lookalike / brand / abuse checks: hacked-mailbox lures often paste the lure
// domain as plain text ("copy and paste link: elatestaffingsolutionsdocx.kalvutiren.com").
const BARE_DOMAIN_RE = /(?<![@\w./-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}))(?![\w@-])/gi;
const BARE_TLDS = new Set([
  'com', 'net', 'org', 'io', 'co', 'site', 'online', 'xyz', 'top', 'click', 'info', 'biz', 'app', 'dev',
  'page', 'link', 'live', 'shop', 'store', 'cloud', 'pro', 'me', 'us', 'uk', 'au', 'ca', 'it', 'fr', 'de',
  'es', 'nl', 'be', 'ch', 'at', 'ie', 'nz', 'za', 'in', 'br', 'mx', 'jp', 'ru', 'pl', 'se', 'no', 'dk',
  'fi', 'pt', 'tv', 'ms', 'ly', 'to', 'sh', 'ai', 'cc', 'ws', 'icu', 'cfd', 'sbs', 'buzz', 'rest', 'lat',
  'cyou', 'bond', 'work', 'world', 'today', 'space', 'website', 'digital', 'email', 'tech', 'zip', 'mov',
]);

function decodeHref(raw: string): string {
  return raw.replace(/&amp;/gi, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/').trim();
}

/** Mailinblack's securelink carries the destination in `key`: base64url JSON {"url": …}. */
function mailinblackTarget(u: URL): string | null {
  const key = u.searchParams.get('key');
  if (!key) return null;
  try {
    const b64 = key.trim().replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
    return typeof parsed?.url === 'string' ? parsed.url : null;
  } catch {
    return null;
  }
}

/** One layer of Safe Links / URL Defense / Mailinblack / Trend Micro / google.com/url. */
function unwrapOnce(u: URL): URL {
  const host = u.hostname.toLowerCase();
  let inner: string | null = null;
  if (host.endsWith('mailinblack.com') && u.pathname.startsWith('/securelink')) inner = mailinblackTarget(u);
  else if (host.endsWith('trendmicro.com') && u.pathname.includes('/clicktime/')) inner = u.searchParams.get('url');
  else if (host.endsWith('hornetsecurity.com') && host.startsWith('atpscan.')) inner = u.searchParams.get('u');
  else if (host.endsWith('safelinks.protection.outlook.com')) inner = u.searchParams.get('url');
  else if (/(^|\.)google\.[a-z.]+$/.test(host) && u.pathname === '/url') inner = u.searchParams.get('q') ?? u.searchParams.get('url');
  else if (host.endsWith('urldefense.com') || host.endsWith('urldefense.proofpoint.com')) {
    const m = u.href.match(/__(https?:\/\/[^_]+)__/);
    inner = m ? m[1] : u.searchParams.get('u');
  } else if (host.endsWith('avanan.click')) {
    // Check Point: https://url.avanan.click/v2/r01/___https://real.example/path___.<sig>
    const m = u.href.match(/___(https?:\/\/.+?)___/);
    inner = m ? m[1] : null;
  } else if (host === 'linkprotect.cudasvc.com') {
    inner = u.searchParams.get('a'); // Barracuda
  }
  if (!inner) return u;
  try {
    return new URL(inner);
  } catch {
    return u;
  }
}

/**
 * Unwrap link rewriters so the real destination is scored. Gateways stack:
 * Mailinblack wraps a Trend Micro click-time link that wraps the phish.
 */
function unwrapUrl(u: URL): URL {
  let cur = u;
  for (let i = 0; i < 4; i++) {
    const next = unwrapOnce(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

/** An href or text URL as the browser would follow it, rewriters removed. Null when it is not a web link. */
export function resolveHref(raw: string): URL | null {
  const s = decodeHref(raw);
  if (!/^https?:\/\//i.test(s) && !/^www\d?\./i.test(s)) return null;
  try {
    const u = unwrapUrl(new URL(/^https?:/i.test(s) ? s : `http://${s}`));
    return u.hostname.includes('.') ? u : null;
  } catch {
    return null;
  }
}

export interface ExtractedLinks {
  /** Real links: href targets, plain-text URLs, www.* text. */
  linkUrls: URL[];
  /** Bare domains mentioned in the text that are not already linked. */
  mentionedHosts: string[];
}

export function extractLinks(html: string, text: string): ExtractedLinks {
  const urls: URL[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const u = resolveHref(raw);
    if (!u) return;
    const key = `${u.hostname}${u.pathname}`;
    if (seen.has(key)) return;
    seen.add(key);
    urls.push(u);
  };
  for (const m of html.matchAll(HREF_RE)) push(m[1]);
  for (const m of text.matchAll(TEXT_URL_RE)) push(m[0].replace(/[.,;:!?]+$/, ''));
  for (const m of text.matchAll(WWW_RE)) push(m[0].replace(/[.,;:!?]+$/, ''));

  const linked = new Set(urls.map((u) => u.hostname.toLowerCase().replace(/^www\d?\./, '')));
  const mentioned = new Set<string>();
  for (const m of text.matchAll(BARE_DOMAIN_RE)) {
    const host = m[1].toLowerCase().replace(/^www\d?\./, '');
    const tld = m[2].toLowerCase();
    if (!BARE_TLDS.has(tld)) continue;
    if (host.split('.').length < 2 || linked.has(host)) continue;
    mentioned.add(host);
  }
  return { linkUrls: urls, mentionedHosts: [...mentioned] };
}

/** Phrases that carry the lure. Matched on subject + body text. */
const LURE_PATTERNS: Array<[RegExp, string]> = [
  [/\b(rfp|rfq)\b/i, 'rfp/rfq'],
  [/\brequest for (proposal|quot(e|ation))\b/i, 'request for proposal'],
  [/\binvitation to (bid|tender|propos|submit|quote)/i, 'invitation to bid'],
  [/\btender (opportunity|documents?|invitation|submission)\b/i, 'tender'],
  [/\bbid (documents?|due|invitation|package|request)\b/i, 'bid documents'],
  [/\bproposal (for|to) (your )?(review|signature|approval|consideration)\b/i, 'proposal for review'],
  [/\bsubmit (a |your )?(competitive )?(proposal|bid|quote)\b/i, 'submit a proposal'],
  [/\b(review|approval) (and|&) (e-?)?sign(ature)?\b/i, 'review and sign'],
  [/\bproject invitation\b/i, 'project invitation'],
  [/\bshared (a |an |the )?["“']?[\w\s"“”'-]{0,40}(document|file|folder|statement|pdf|invoice)s?\b/i, 'shared document'],
  [/\b(has )?invited you to (view|edit|access|review)\b/i, 'invited you to view'],
  [/\b(shared|sent) (you )?(a |an )?(secure |important |new )?(document|file|folder)\b/i, 'shared document'],
  [/\bstatement (document|notification|of account|attached|available)\b|\b(shared|open|view) statement\b/i, 'shared statement'],
  [/\be-?document\b/i, 'eDocument'],
  [/\bdisburse(d|ment|ments)?\b/i, 'disbursement'],
  [/\bremittance (advice|copy|details|slip)\b/i, 'remittance'],
  // Not "Secure Document Portal" / "securely upload files": CPA and finance signatures carry those.
  [/\bsecure(d)? (pdf|documents?|file|message|link)s?\b(?!\s*(portal|upload|center|centre|exchange))|\bencrypted (message|document)\b/i, 'secure PDF'],
  [/\bkindly review\b|\boverdue invoice\b|\bview (&|and) pay\b|\bpay invoice\b/i, 'overdue invoice'],
  [/\ba partag[ée] avec vous\b|\bdocument partag[ée]\b|\bcopier et coller\b|\bcode d['’]acc[èe]s\b/i, 'document partagé'],
  [/\b(action|attention) required\b/i, 'action required'],
  [/\b(wages?|salary|payroll) (adjustment|increase|review|update)\b/i, 'payroll adjustment'],
  [/\bvendor aging\b/i, 'vendor aging'],
  [/\b(view|open|access|download) (the |your |this )?(secure |shared )?(document|file|pdf|statement|invoice|proposal)s?\b/i, 'view document'],
  [/\bdocuments? for your review\b/i, 'documents for your review'],
  [/\b(please )?(find|see) (the )?(attached|enclosed)\b[^.\n]{0,40}\b(review|documents?|proposal|statement|invoice)\b/i, 'see attached for review'],
  [/\bcopy and paste (the )?link\b/i, 'copy and paste link'],
  [/\b(password|mailbox) (expir|is full|storage)/i, 'mailbox/password alert'],
  [/\bverify your (email|account|mailbox)\b/i, 'verify your account'],
  [/\b(nda|confidentiality agreement)\b[^.\n]{0,40}\b(ready|review|sign|completed)\b/i, 'NDA to sign'],
];

const COMPROMISE_PATTERNS: RegExp[] = [
  /\b(my|our)\s+(e-?mail|mail|mailbox|office ?365|outlook)?\s*(account|mailbox|e-?mail)\s+(was|has been|had been|got|have been|is)\s+(compromised|hacked|breached|accessed)/i,
  /\b(e-?mail|mailbox) (account )?(was|has been|got) (compromised|hacked)\b/i,
  /\bplease (delete|ignore|disregard) (any |the |all )?(previous |last |earlier )?(e-?mails?|messages?)\b[^.\n]{0,80}\bdo not (open|click)/i,
  /\bplease (delete|ignore|disregard) any (e-?mails?|messages?) you (may )?have received from (me|us)\b/i,
];

const UNSUBSCRIBE_RE = /\bunsubscribe\b|\bopt[- ]out\b|\bmanage (your )?(email |subscription )?preferences\b|\bupdate (your )?(email )?preferences\b|\bemail preferences\b/i;

const COMPANY_SUFFIX_RE = /\b((?:[A-Z][\w&.'-]*\s+){1,4})(LLC|L\.L\.C\.|Inc\.?|Ltd\.?|Limited|Holdings|Partners|Group|Capital|Corp\.?|Corporation|Company|Solutions|Staffing|Construction|Excavating|Associates|Advisors|Ventures|Consulting|Services|Industries|Enterprises|Investments|Finance|Bank)\b/g;

/**
 * True when the subject/display name names a company ("Commerce Street Holdings")
 * that has nothing to do with the sending domain (profitproapp.com).
 */
export function claimsUnrelatedCompany(senderReg: string, subject: string, fromName: string): boolean {
  const label = compact(domainLabel(senderReg));
  if (!label) return false;
  const source = `${subject ?? ''} | ${fromName ?? ''}`;
  let sawCompany = false;
  for (const m of source.matchAll(COMPANY_SUFFIX_RE)) {
    sawCompany = true;
    const words = `${m[1]} ${m[2]}`.split(/\s+/).map(compact).filter((w) => w.length >= 4);
    const joined = compact(`${m[1]}${m[2]}`);
    if (joined.includes(label) || label.includes(joined)) return false;
    if (words.some((w) => label.includes(w) || (w.length >= 5 && w.includes(label)))) return false;
    // Initialisms: "AGP Alliance" from allianceg.com is covered above by "alliance".
  }
  return sawCompany;
}

export interface AnalyzeInput {
  senderEmail: string;
  fromName: string;
  subject: string;
  html: string;
  /** Registrable domains that belong to the org (its mailboxes, primary domain). */
  ownDomains: Set<string>;
}

export function analyzeContent(input: AnalyzeInput): ContentAnalysis {
  const senderDomain = emailDomain(input.senderEmail);
  const senderReg = registrableDomain(senderDomain);
  const text = htmlToText(input.html ?? '');
  const subject = input.subject ?? '';
  const haystack = `${subject}\n${text}`;

  const signals: Record<string, number> = {};
  const reasons: string[] = [];
  const lureHosts: string[] = [];
  const add = (key: string, weight: number, reason: string) => {
    if (signals[key] === undefined) signals[key] = weight;
    if (!reasons.includes(reason)) reasons.push(reason);
  };
  const addLureHost = (h: string) => {
    if (!lureHosts.includes(h)) lureHosts.push(h);
  };

  const { linkUrls, mentionedHosts } = extractLinks(input.html ?? '', text);

  let espHost = false;
  let unsubscribeLink = false;
  for (const u of linkUrls) {
    const host = u.hostname.toLowerCase().replace(/^www\d?\./, '');
    const reg = registrableDomain(host);
    if (/unsubscribe|optout|opt-out|preferences/i.test(u.pathname + u.search)) unsubscribeLink = true;
    if (isEspHost(host)) espHost = true;

    if (reg === senderReg || input.ownDomains.has(reg)) continue;

    const abuse = abuseReason(host);
    if (abuse) {
      add('abuse_host', 3, `${abuse}: ${host}`);
      addLureHost(host);
      continue;
    }
    if (isLookalikeDomain(reg, senderReg)) {
      add('lookalike_domain', 3, `lookalike of ${senderReg}: ${host}`);
      addLureHost(host);
      continue;
    }
    if (brandInSubdomain(host, reg, senderReg)) {
      add('brand_in_subdomain', 3, `sender brand in subdomain: ${host}`);
      addLureHost(host);
      continue;
    }
    if (isAllowlisted(host) || isEspHost(host)) continue;

    const brand = compact(domainLabel(senderReg));
    const isImage = /\.(png|jpe?g|gif|svg|webp|ico)$/i.test(u.pathname);
    if (brand.length >= 5 && !isImage && !TENANT_PLATFORMS.has(reg) && compact(u.pathname).includes(brand)) {
      add('brand_in_path', 2, `sender brand in path: ${host}${u.pathname}`);
      addLureHost(host);
    }
    add('foreign_link', 1, 'links to an unrelated domain');
    if (!lureHosts.includes(host) && lureHosts.length < 5) addLureHost(host);
  }

  for (const host of mentionedHosts) {
    const reg = registrableDomain(host);
    if (reg === senderReg || input.ownDomains.has(reg) || isAllowlisted(host)) continue;
    const abuse = abuseReason(host);
    if (abuse && abuse !== 'abuse_tld') {
      add('abuse_host', 3, `${abuse}: ${host}`);
      addLureHost(host);
    } else if (isLookalikeDomain(reg, senderReg)) {
      add('lookalike_domain', 3, `lookalike of ${senderReg}: ${host}`);
      addLureHost(host);
    } else if (brandInSubdomain(host, reg, senderReg)) {
      add('brand_in_subdomain', 3, `sender brand in subdomain: ${host}`);
      addLureHost(host);
    }
  }

  const lurePhrases: string[] = [];
  for (const [re, label] of LURE_PATTERNS) {
    if (re.test(haystack) && !lurePhrases.includes(label)) lurePhrases.push(label);
  }
  if (lurePhrases.length > 0) add('lure', 2, `lure language: ${lurePhrases.slice(0, 3).join(', ')}`);

  const compromiseNotice = COMPROMISE_PATTERNS.some((re) => re.test(text));
  if (compromiseNotice) add('compromise_notice', 4, 'sender says their mailbox was compromised');

  const isNewsletter = espHost || unsubscribeLink || UNSUBSCRIBE_RE.test(text);
  const hasHardSignal = ['abuse_host', 'lookalike_domain', 'brand_in_subdomain', 'compromise_notice']
    .some((k) => k in signals);
  // Neither a lookalike link (warmup pools are full of near-twin domains) nor an
  // abuse host (a cold pitch linking its webflow.io demo) is enough on its own.
  // See verdictFor for the reply / non-reply rules.
  const hasPhishySignal = ['lure', 'compromise_notice', 'brand_in_subdomain'].some((k) => k in signals);

  // Brand-in-path / foreign hosts list can be long; keep the strongest first.
  lureHosts.sort((a, b) => Number(!abuseReason(a)) - Number(!abuseReason(b)));

  return {
    signals,
    reasons,
    lureHosts: lureHosts.slice(0, 5),
    lurePhrases,
    isNewsletter,
    hasHardSignal,
    hasPhishySignal,
    compromiseNotice,
    lookalike: 'lookalike_domain' in signals,
    claimsUnrelatedCompany: claimsUnrelatedCompany(senderReg, subject, input.fromName),
  };
}

export function scoreOf(signals: Record<string, number>): number {
  return Object.values(signals).reduce((a, b) => a + b, 0);
}

export interface VerdictInput {
  analysis: ContentAnalysis;
  senderEmail: string;
  notReply: boolean;
  firstContact: boolean;
  /** The org emailed this address (send log or outbound CRM message). */
  orgEmailedSender: boolean;
}

export interface Verdict {
  flagged: boolean;
  score: number;
  kind: PhishingKind;
  reasons: string[];
  lure_hosts: string[];
  signals: Record<string, number>;
}

export function classifyKind(input: VerdictInput): PhishingKind {
  const domain = emailDomain(input.senderEmail);
  if (isFreeMailDomain(domain)) return 'scam';
  if (input.analysis.lookalike) return 'impersonation';
  if (input.analysis.compromiseNotice || input.orgEmailedSender) return 'hacked_mailbox';
  if (input.analysis.claimsUnrelatedCompany) return 'impersonation';
  return 'hacked_mailbox';
}

export function verdictFor(input: VerdictInput): Verdict {
  const signals = { ...input.analysis.signals };
  const reasons = [...input.analysis.reasons];
  if (input.notReply) {
    signals.not_reply = 1;
    reasons.push('not a reply to anything we sent');
  }
  if (input.firstContact) {
    signals.first_contact = 1;
    reasons.push('first message from this sender');
  }
  const kind = classifyKind(input);
  if (kind === 'hacked_mailbox' && input.orgEmailedSender) reasons.push('we had emailed this address before');
  const score = scoreOf(signals);
  const has = (k: string) => k in input.analysis.signals;
  const excludedAsNewsletter = input.analysis.isNewsletter && !input.analysis.hasHardSignal;

  let phishy: boolean;
  if (input.notReply) {
    // Not abuse_host alone: a cold pitch linking its webflow.io demo is not a phish.
    phishy = has('lure') || has('compromise_notice') || has('brand_in_subdomain');
  } else {
    // A genuine reply to mail we sent. Their signature can carry link rewriters and
    // document portals, so only a compromise notice, or a lure riding on a hard
    // signal, is enough.
    phishy = has('compromise_notice') ||
      (has('lure') && (has('abuse_host') || has('lookalike_domain') || has('brand_in_subdomain')));
  }
  const flagged = !excludedAsNewsletter && phishy && score >= FLAG_THRESHOLD;
  return { flagged, score, kind, reasons, lure_hosts: input.analysis.lureHosts, signals };
}

/** Best case score once the DB-backed signals are added; used to skip lookups that cannot change the outcome. */
export function maxPossibleScore(analysis: ContentAnalysis): number {
  return scoreOf(analysis.signals) + 2;
}
