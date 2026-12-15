/**
 * VC portfolio referrals: who invested in a company, and what else each fund backs.
 *
 *   findInvestors(company) → Google (via Oxylabs) for its funding announcements, read the top
 *                            articles, LLM-extract the rounds and the firms in them.
 *   scrapeFund(firm)       → find the fund's site, its portfolio and team pages, LLM-extract the
 *                            portfolio companies and the people (with a seniority band, so junior
 *                            partners can be asked first).
 *
 * Both write to a global cache (vc_firms, vc_people, vc_portfolio_companies, company_investors,
 * company_investor_lookups) and reuse it for CACHE_DAYS, so a fund or a company is scraped once for
 * every organization. Scraping runs on the calling org's Oxylabs account and LLM calls on its own
 * OpenRouter key.
 *
 * Used by the "Find investors" enrichment column on tables (makeInvestors), the older vc-referrals
 * job, and the workflow steps company_investors and vc_portfolio.
 */
import { llmChatCompletion } from './llm-client.ts';
import { openRouterKey, type CellResult, type Row } from './table-runners.ts';
import {
  extractLinks, fetchPage, googleSearch, hostOf, htmlToText, isBlockedUrl, oxylabsCreds, type OxylabsCreds, type PageLink,
} from './oxylabs-client.ts';

export const CACHE_DAYS = 30;
const MODEL = 'anthropic/claude-haiku-4.5';
const ARTICLES_PER_COMPANY = 3;
const MAX_PORTFOLIO = 400;
const MAX_PEOPLE = 120;

export type VcContext = { creds: OxylabsCreds; openRouterApiKey: string };

/** Oxylabs + OpenRouter for an org. Throws a user-facing error when either key is missing. */
export async function vcContext(supabase: any, organizationId: string): Promise<VcContext> {
  const [creds, openRouterApiKey] = await Promise.all([oxylabsCreds(supabase, organizationId), openRouterKey(supabase, organizationId)]);
  return { creds, openRouterApiKey };
}

export type InvestorOut = {
  firm_id: string; name: string; domain: string | null; round: string | null; amount: string | null;
  announced_on: string | null; is_lead: boolean; source_url: string | null;
};
export type PortfolioOut = { name: string; domain: string | null; status: string; description: string | null };
export type PersonOut = { name: string; title: string | null; seniority: Seniority; linkedin_url: string | null; profile_url: string | null };
export type FundOut = {
  firm_id: string; name: string; domain: string | null; status: string; error: string | null;
  portfolio: PortfolioOut[]; people: PersonOut[]; portfolio_url: string | null; team_url: string | null;
};

// ---------------------------------------------------------------------------
// Normalization

export const normDomain = (v: unknown) => String(v ?? '').trim().toLowerCase()
  .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '').replace(/\.$/, '');

const FIRM_SUFFIXES = new Set(['llc', 'inc', 'lp', 'llp', 'ltd', 'gmbh', 'sa', 'sas', 'management', 'fund', 'funds', 'ventures', 'venture', 'capital', 'partners', 'vc', 'group', 'investments', 'the']);
/** "Index Ventures" and "Index Ventures LLC" are one firm; the key strips legal and generic suffixes. */
export function firmKey(name: string): string {
  const words = name.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
  while (words.length > 1 && words[0] === 'the') words.shift();
  while (words.length > 1 && FIRM_SUFFIXES.has(words[words.length - 1])) words.pop();
  return words.join(' ');
}

export type Seniority = 'analyst' | 'associate' | 'principal' | 'venture_partner' | 'partner' | 'other';
export function seniorityOf(title: string | null | undefined): Seniority {
  const t = String(title ?? '').toLowerCase();
  if (!t) return 'other';
  if (/venture partner|operating partner|partner emerit|advisor|scout/.test(t)) return 'venture_partner';
  if (/\banalyst\b/.test(t)) return 'analyst';
  if (/\bassociate\b/.test(t) && !/associate partner/.test(t)) return 'associate';
  if (/\bprincipal\b|vice president|\bvp\b|associate partner|investment manager|investor\b/.test(t)) return 'principal';
  if (/\bpartner\b|founder|managing director|\bgp\b|general partner/.test(t)) return 'partner';
  return 'other';
}
/** Who to ask first: people still proving themselves answer intro asks more often. */
export const SENIORITY_RANK: Record<Seniority, number> = { principal: 1, associate: 2, venture_partner: 3, partner: 4, analyst: 5, other: 6 };
export const SENIORITY_LABEL: Record<Seniority, string> = {
  principal: 'Principal', associate: 'Associate', venture_partner: 'Venture partner', partner: 'Partner', analyst: 'Analyst', other: 'Other',
};

const fresh = (at: string | null | undefined, days = CACHE_DAYS) => !!at && Date.now() - new Date(at).getTime() < days * 86400_000;

// ---------------------------------------------------------------------------
// LLM

async function llmJson<T>(ctx: VcContext, system: string, user: string, maxTokens = 4000): Promise<T | null> {
  const res = await llmChatCompletion({
    model: MODEL,
    openRouterApiKey: ctx.openRouterApiKey,
    temperature: 0,
    max_tokens: maxTokens,
    response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    timeoutMs: 90_000,
  });
  const raw = String(res.content ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try { return JSON.parse(raw) as T; } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { return JSON.parse(m[0]) as T; } catch { return null; }
  }
}

// ---------------------------------------------------------------------------
// Firms

export async function upsertFirm(supabase: any, name: string, domain?: string | null): Promise<{ id: string; name: string; domain: string | null } | null> {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, 160);
  const key = firmKey(clean);
  if (!key || key.length < 2) return null;
  const { data: existing } = await supabase.from('vc_firms').select('id, name, domain').eq('name_key', key).maybeSingle();
  if (existing) {
    const d = normDomain(domain);
    if (d && !existing.domain) await supabase.from('vc_firms').update({ domain: d, updated_at: new Date().toISOString() }).eq('id', existing.id);
    return { ...existing, domain: existing.domain ?? (d || null) };
  }
  const { data, error } = await supabase.from('vc_firms')
    .upsert({ name: clean, name_key: key, domain: normDomain(domain) || null }, { onConflict: 'name_key', ignoreDuplicates: false })
    .select('id, name, domain').single();
  if (error) throw new Error(`vc_firms: ${error.message}`);
  return data;
}

// ---------------------------------------------------------------------------
// Investors of a company

async function cachedInvestors(supabase: any, domain: string): Promise<InvestorOut[]> {
  const { data } = await supabase.from('company_investors')
    .select('firm_id, round, amount, announced_on, is_lead, source_url, vc_firms(name, domain)')
    .eq('company_domain', domain).limit(50);
  return (data ?? []).map((r: any) => ({
    firm_id: r.firm_id, name: r.vc_firms?.name ?? '', domain: r.vc_firms?.domain ?? null, round: r.round, amount: r.amount,
    announced_on: r.announced_on, is_lead: !!r.is_lead, source_url: r.source_url,
  })).sort((a: InvestorOut, b: InvestorOut) => Number(b.is_lead) - Number(a.is_lead) || String(b.announced_on ?? '').localeCompare(String(a.announced_on ?? '')));
}

/** The part of an article around mentions of the company, so a long page doesn't drown the model. */
function excerptAbout(text: string, needles: string[], max = 6000): string {
  const lower = text.toLowerCase();
  const hits: number[] = [];
  for (const n of needles.filter((x) => x.length >= 3)) {
    let i = lower.indexOf(n.toLowerCase());
    while (i >= 0 && hits.length < 30) { hits.push(i); i = lower.indexOf(n.toLowerCase(), i + n.length); }
  }
  if (!hits.length) return text.slice(0, Math.min(max, 2500));
  hits.sort((a, b) => a - b);
  const parts: string[] = [];
  let used = 0;
  let lastEnd = -1;
  for (const h of hits) {
    const s = Math.max(h - 600, lastEnd), e = Math.min(text.length, h + 900);
    if (e <= s) continue;
    parts.push(text.slice(s, e));
    used += e - s; lastEnd = e;
    if (used >= max) break;
  }
  return parts.join('\n…\n').slice(0, max);
}

export async function findInvestors(
  supabase: any, ctx: VcContext, input: { domain?: string | null; company?: string | null }, opts: { refresh?: boolean } = {},
): Promise<{ investors: InvestorOut[]; cached: boolean; sources: string[] }> {
  const domain = normDomain(input.domain);
  const company = String(input.company ?? '').trim();
  if (!domain && !company) throw new Error('Give a company domain or name.');
  const key = domain || `name:${company.toLowerCase()}`;

  if (!opts.refresh) {
    const { data: lookup } = await supabase.from('company_investor_lookups').select('looked_up_at, sources').eq('company_domain', key).maybeSingle();
    if (lookup && fresh(lookup.looked_up_at)) return { investors: await cachedInvestors(supabase, key), cached: true, sources: lookup.sources ?? [] };
  }

  const name = company || domain.split('.')[0];
  const queries = [`"${name}" raises funding round led by`, ...(domain ? [`"${domain}" funding investors`] : [])];
  const serp = (await Promise.all(queries.map((q) => googleSearch(ctx.creds, q, { limit: 8 }).catch(() => [])))).flat();
  const seen = new Set<string>();
  const nameRe = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const candidates = serp.filter((r) => {
    if (isBlockedUrl(r.url) || seen.has(r.url)) return false;
    seen.add(r.url);
    return nameRe.test(`${r.title} ${r.desc}`) || (domain && r.url.includes(domain));
  }).slice(0, ARTICLES_PER_COMPANY);

  const articles = await Promise.all(candidates.map(async (r) => {
    try {
      const { html } = await fetchPage(ctx.creds, r.url, { timeoutMs: 45_000 });
      return { url: r.url, title: r.title, text: excerptAbout(htmlToText(html), [name, domain]) };
    } catch { return { url: r.url, title: r.title, text: r.desc }; }
  }));
  const snippets = serp.slice(0, 10).map((r) => `- ${r.title}: ${r.desc} (${r.url})`).join('\n');

  type Extract = { rounds?: Array<{ round?: string; amount?: string; date?: string; source_url?: string; investors?: Array<{ name?: string; website?: string; lead?: boolean }> }> };
  const out = articles.length || snippets
    ? await llmJson<Extract>(ctx,
      `You extract venture funding rounds from news. Only rounds raised by the company described by the user, never by another company named in the same article.
Only institutional investors: VC firms, corporate venture arms, accelerators, growth and PE funds. Leave out individual angels and the company itself.
Reply with JSON only: {"rounds":[{"round":"Seed|Series A|…","amount":"$12M","date":"YYYY-MM or YYYY","source_url":"…","investors":[{"name":"Firm name as written","website":"firm domain if stated, else empty","lead":true}]}]}
If nothing fits, reply {"rounds":[]}. Do not guess.`,
      `Company: ${name}${domain ? ` (${domain})` : ''}

Search results:
${snippets}

${articles.map((a, i) => `Article ${i + 1}: ${a.title}\n${a.url}\n${a.text}`).join('\n\n---\n\n')}`.slice(0, 30_000), 2500)
    : null;

  const rounds = (out?.rounds ?? []).slice().sort((a, b) => String(a.date ?? '').localeCompare(String(b.date ?? '')));
  const sources = [...new Set(rounds.map((r) => r.source_url).filter(Boolean) as string[])];
  for (const r of rounds) {
    for (const inv of r.investors ?? []) {
      if (!inv?.name || inv.name.length > 120) continue;
      const firm = await upsertFirm(supabase, inv.name, inv.website);
      if (!firm) continue;
      // Oldest round first, so the newest one's details win on the (company, firm) row.
      const { error } = await supabase.from('company_investors').upsert({
        company_domain: key, company_name: company || null, firm_id: firm.id, round: r.round ?? null, amount: r.amount ?? null,
        announced_on: r.date ?? null, is_lead: !!inv.lead, source: 'news', source_url: r.source_url ?? null, updated_at: new Date().toISOString(),
      }, { onConflict: 'company_domain,firm_id' });
      if (error) console.error('company_investors upsert', error.message);
    }
  }
  const investors = await cachedInvestors(supabase, key);
  await supabase.from('company_investor_lookups').upsert({
    company_domain: key, company_name: company || null, found: investors.length, sources, looked_up_at: new Date().toISOString(),
  }, { onConflict: 'company_domain' });
  return { investors, cached: false, sources };
}

// ---------------------------------------------------------------------------
// A fund's site, portfolio and team

const NOT_A_FUND_SITE = /(wikipedia\.org|medium\.com|techcrunch\.com|bloomberg\.com|forbes\.com|reuters\.com|youtube\.com|github\.com|substack\.com|wsj\.com|ft\.com|businessinsider\.com|signal\.nfx\.com|openvc\.app|angel\.co|wellfound\.com|glassdoor\.|indeed\.|zoominfo\.com|owler\.com|craft\.co|prnewswire\.com|businesswire\.com|globenewswire\.com)$/i;

async function findFundSite(ctx: VcContext, name: string): Promise<string | null> {
  const results = await googleSearch(ctx.creds, `${name} venture capital firm official website`, { limit: 10 });
  const tokens = firmKey(name).split(' ').filter((t) => t.length >= 3);
  const usable = results.filter((r) => !isBlockedUrl(r.url) && !NOT_A_FUND_SITE.test(hostOf(r.url)));
  const hostHit = usable.find((r) => tokens.some((t) => hostOf(r.url).replace(/[^a-z0-9]/g, '').includes(t)));
  const titleHit = usable.find((r) => r.title.toLowerCase().includes(name.toLowerCase()));
  const hit = hostHit ?? titleHit;
  return hit ? hostOf(hit.url) : null;
}

const PORTFOLIO_RE = /(portfolio|our-companies|companies|investments|founders|backed)/i;
const TEAM_RE = /(team|people|our-team|about-us|who-we-are|partners|leadership)/i;

function pickPage(links: PageLink[], host: string, re: RegExp, avoid?: string | null): string | null {
  const same = links.filter((l) => hostOf(l.href) === host || hostOf(l.href).endsWith(`.${host}`));
  const scored = same
    .map((l) => { let path = ''; try { path = new URL(l.href).pathname.toLowerCase(); } catch { /* */ } return { href: l.href.split('#')[0], path, text: l.text.toLowerCase() }; })
    .filter((l) => l.href !== avoid && (re.test(l.path) || re.test(l.text.replace(/\s+/g, '-'))))
    .filter((l) => l.path.split('/').filter(Boolean).length <= 2)
    .sort((a, b) => a.path.length - b.path.length);
  return scored[0]?.href ?? null;
}

async function cachedFund(supabase: any, firm: any): Promise<FundOut> {
  const [{ data: pc }, { data: pp }] = await Promise.all([
    supabase.from('vc_portfolio_companies').select('company_name, domain, status, description').eq('firm_id', firm.id).limit(MAX_PORTFOLIO),
    supabase.from('vc_people').select('name, title, seniority, linkedin_url, profile_url').eq('firm_id', firm.id).limit(MAX_PEOPLE),
  ]);
  return {
    firm_id: firm.id, name: firm.name, domain: firm.domain, status: firm.scrape_status, error: firm.scrape_error ?? null,
    portfolio_url: firm.portfolio_url ?? null, team_url: firm.team_url ?? null,
    portfolio: (pc ?? []).map((r: any) => ({ name: r.company_name, domain: r.domain, status: r.status, description: r.description })),
    people: (pp ?? []).map((r: any) => ({ name: r.name, title: r.title, seniority: r.seniority, linkedin_url: r.linkedin_url, profile_url: r.profile_url }))
      .sort((a: PersonOut, b: PersonOut) => SENIORITY_RANK[a.seniority] - SENIORITY_RANK[b.seniority]),
  };
}

/** Scrape (or reuse) a fund. firm is a vc_firms row, or a name / domain to look up first. */
export async function scrapeFund(
  supabase: any, ctx: VcContext, ref: { firm_id?: string; name?: string; domain?: string }, opts: { refresh?: boolean } = {},
): Promise<FundOut> {
  let firm: any = null;
  if (ref.firm_id) ({ data: firm } = await supabase.from('vc_firms').select('*').eq('id', ref.firm_id).maybeSingle());
  else if (ref.domain && !ref.name) ({ data: firm } = await supabase.from('vc_firms').select('*').eq('domain', normDomain(ref.domain)).limit(1).maybeSingle());
  if (!firm && (ref.name || ref.domain)) {
    const made = await upsertFirm(supabase, ref.name || normDomain(ref.domain).split('.')[0], ref.domain);
    if (made) ({ data: firm } = await supabase.from('vc_firms').select('*').eq('id', made.id).maybeSingle());
  }
  if (!firm) throw new Error('Give a fund name or website.');
  if (!opts.refresh && fresh(firm.last_scraped_at) && firm.scrape_status !== 'pending') return await cachedFund(supabase, firm);

  const mark = async (patch: Record<string, unknown>) => {
    const row = { ...patch, last_scraped_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    await supabase.from('vc_firms').update(row).eq('id', firm.id);
    firm = { ...firm, ...row };
  };

  try {
    const host = normDomain(firm.domain) || await findFundSite(ctx, firm.name);
    if (!host) { await mark({ scrape_status: 'no_site', scrape_error: 'No website found for this fund.' }); return await cachedFund(supabase, firm); }
    if (host !== firm.domain) await supabase.from('vc_firms').update({ domain: host }).eq('id', firm.id);
    firm.domain = host;

    const home = await fetchPage(ctx.creds, `https://${host}/`, { render: true });
    const homeLinks = extractLinks(home.html, `https://${host}/`);
    const portfolioUrl = pickPage(homeLinks, host, PORTFOLIO_RE) ?? `https://${host}/`;
    const teamUrl = pickPage(homeLinks, host, TEAM_RE, portfolioUrl);

    // Portfolio: text plus the outbound links (a logo grid is mostly links with alt text).
    const pf = portfolioUrl === `https://${host}/` ? home : await fetchPage(ctx.creds, portfolioUrl, { render: true });
    const pfLinks = extractLinks(pf.html, portfolioUrl);
    const outbound = pfLinks.filter((l) => { const h = hostOf(l.href); return h && h !== host && !h.endsWith(`.${host}`) && !isBlockedUrl(l.href); })
      .slice(0, 500).map((l) => `${l.text || '(no text)'} -> ${hostOf(l.href)}`).join('\n');
    type PExtract = { companies?: Array<{ name?: string; domain?: string; status?: string; description?: string }> };
    const pex = await llmJson<PExtract>(ctx,
      `You read a venture capital firm's portfolio page and list the companies it has invested in.
Ignore navigation, the firm itself, news outlets, social networks, LPs and service providers.
Reply with JSON only: {"companies":[{"name":"…","domain":"company domain if known from the links, else empty","status":"active|exited|unknown","description":"a few words if shown, else empty"}]}`,
      `Firm: ${firm.name} (${host})\nPage: ${portfolioUrl}\n\nOutbound links (text -> domain):\n${outbound}\n\nPage text:\n${htmlToText(pf.html, 20_000)}`.slice(0, 40_000), 8000);
    const companies = (pex?.companies ?? []).filter((c) => c?.name && c.name.length <= 120).slice(0, MAX_PORTFOLIO);

    let people: PersonOut[] = [];
    if (teamUrl) {
      const tm = await fetchPage(ctx.creds, teamUrl, { render: true }).catch(() => null);
      if (tm?.html) {
        const tmLinks = extractLinks(tm.html, teamUrl);
        const li = tmLinks.filter((l) => /linkedin\.com\/in\//i.test(l.href)).map((l) => `${l.text || '(no text)'} -> ${l.href}`).slice(0, 300).join('\n');
        const prof = tmLinks.filter((l) => hostOf(l.href) === host && /\/(team|people)\/[^/]+/i.test(l.href)).map((l) => `${l.text} -> ${l.href}`).slice(0, 300).join('\n');
        type TExtract = { people?: Array<{ name?: string; title?: string; linkedin_url?: string; profile_url?: string }> };
        const tex = await llmJson<TExtract>(ctx,
          `You read a venture capital firm's team page and list its people with their exact titles.
Match LinkedIn and profile links to people only when the link text or order makes it clear.
Reply with JSON only: {"people":[{"name":"…","title":"as written, else empty","linkedin_url":"","profile_url":""}]}`,
          `Firm: ${firm.name}\nPage: ${teamUrl}\n\nLinkedIn links:\n${li}\n\nProfile links:\n${prof}\n\nPage text:\n${htmlToText(tm.html, 20_000)}`.slice(0, 40_000), 5000);
        people = (tex?.people ?? []).filter((p) => p?.name && p.name.length <= 80).slice(0, MAX_PEOPLE).map((p) => ({
          name: String(p.name).trim(), title: p.title ? String(p.title).trim() : null, seniority: seniorityOf(p.title),
          linkedin_url: /linkedin\.com\/in\//i.test(String(p.linkedin_url ?? '')) ? String(p.linkedin_url) : null,
          profile_url: /^https?:\/\//.test(String(p.profile_url ?? '')) ? String(p.profile_url) : null,
        }));
      }
    }

    const now = new Date().toISOString();
    if (companies.length) {
      const rows = new Map<string, any>();
      for (const c of companies) {
        const status = c.status === 'exited' || c.status === 'active' ? c.status : 'unknown';
        rows.set(String(c.name).toLowerCase(), { firm_id: firm.id, company_name: String(c.name).trim(), domain: normDomain(c.domain) || null, status, description: c.description || null, updated_at: now });
      }
      // The unique index is on lower(company_name): replace this fund's list rather than upsert by expression.
      await supabase.from('vc_portfolio_companies').delete().eq('firm_id', firm.id);
      const { error } = await supabase.from('vc_portfolio_companies').insert([...rows.values()]);
      if (error) throw new Error(`portfolio: ${error.message}`);
    }
    if (people.length) {
      const rows = new Map<string, any>();
      for (const p of people) rows.set(p.name.toLowerCase(), { firm_id: firm.id, ...p, updated_at: now });
      await supabase.from('vc_people').delete().eq('firm_id', firm.id);
      const { error } = await supabase.from('vc_people').insert([...rows.values()]);
      if (error) throw new Error(`team: ${error.message}`);
    }
    await mark({ scrape_status: 'done', scrape_error: companies.length ? null : 'No portfolio companies found on the site.', portfolio_url: portfolioUrl, team_url: teamUrl });
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    // A missing key or a rate limit is about the caller, not the fund: don't cache it as a failure.
    if (/Settings > Integrations|rate limiting/i.test(msg)) throw e;
    await mark({ scrape_status: 'failed', scrape_error: msg });
  }
  return await cachedFund(supabase, firm);
}

export function investorsLabel(investors: InvestorOut[]): string {
  return investors.slice(0, 6).map((i) => `${i.name}${i.is_lead ? ' (lead)' : ''}`).join(', ') + (investors.length > 6 ? ` +${investors.length - 6}` : '');
}

// ---------------------------------------------------------------------------
// "Find investors" enrichment column

/** The fields one investors column fills, in order. Each can have its own column (config.output_columns). */
export const INVESTOR_FIELDS = [
  'Lead investor', 'Round', 'Amount', 'Announced', 'Lead investor website', 'Who to ask', 'Their title', 'Their LinkedIn',
] as const;

/** One row's lookups can take a minute or two the first time (search, articles, the fund's pages). */
const ROW_TIMEOUT_MS = 110_000;
const withTimeout = <T>(p: Promise<T>, ms: number, what: string) => new Promise<T>((resolve, reject) => {
  const t = setTimeout(() => reject(new Error(`${what} took too long. Run the row again.`)), ms);
  p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
});

/**
 * Column runner (type 'enrichment', config.kind 'investors'). Config:
 *   inputs: { domain?: column key, company?: column key }
 *   who_to_ask: boolean (default true): also read the lead investor's team page and pick the person
 *               to ask for an intro (principals and associates before partners)
 *   output_columns: { [field in INVESTOR_FIELDS]: column key }
 * The cell itself holds the investor names; the rest spill into their own columns.
 * Throws when the Oxylabs or OpenRouter key is missing, so the run fails with that message.
 */
export async function makeInvestors(supabase: any, col: any, organizationId: string, ctxOverride?: VcContext) {
  const cfg = col.config ?? {};
  const ctx = ctxOverride ?? await vcContext(supabase, organizationId);
  const outCols: Record<string, string> = cfg.output_columns ?? {};
  const whoToAsk = cfg.who_to_ask !== false;
  const blank = () => Object.fromEntries(Object.values(outCols).map((k) => [k, null]));

  return async (row: Row): Promise<CellResult> => {
    const at = new Date().toISOString();
    const domain = cfg.inputs?.domain ? String(row.data[cfg.inputs.domain] ?? '').trim() : '';
    const company = cfg.inputs?.company ? String(row.data[cfg.inputs.company] ?? '').trim() : '';
    if (!domain && !company) {
      return { value: null, extra: blank(), credits: 0, outcome: 'not_found', meta: { status: 'not_found', provider: 'oxylabs', at, error: 'No company domain or name on this row' } };
    }
    try {
      return await withTimeout((async (): Promise<CellResult> => {
        const { investors, sources } = await findInvestors(supabase, ctx, { domain, company });
        if (!investors.length) {
          return { value: null, extra: blank(), credits: 0, outcome: 'not_found', meta: { status: 'not_found', provider: 'oxylabs', at, sources } };
        }
        const lead = investors.find((i) => i.is_lead) ?? investors[0];
        let person: PersonOut | null = null;
        let fundError: string | null = null;
        if (whoToAsk) {
          try {
            const fund = await scrapeFund(supabase, ctx, { firm_id: lead.firm_id });
            person = fund.people[0] ?? null;
            if (!person && fund.error) fundError = fund.error;
          } catch (e) {
            // Missing key / rate limit: fail the row so it is retried. Anything else: keep the investors.
            if (/Settings > Integrations|rate limiting/i.test((e as Error).message)) throw e;
            fundError = (e as Error).message;
          }
        }
        const fields: Record<string, unknown> = {
          'Lead investor': lead.name,
          'Round': lead.round,
          'Amount': lead.amount,
          'Announced': lead.announced_on,
          'Lead investor website': lead.domain ? `https://${lead.domain}` : null,
          'Who to ask': person?.name ?? null,
          'Their title': person?.title ?? null,
          'Their LinkedIn': person?.linkedin_url ?? null,
        };
        const extra: Record<string, unknown> = {};
        for (const [f, key] of Object.entries(outCols)) extra[key] = fields[f] ?? null;
        return {
          value: investorsLabel(investors), extra, fields, credits: 0, outcome: 'found',
          meta: {
            status: 'found', provider: 'oxylabs', at, fields, sources,
            investors: investors.map((i) => ({ name: i.name, website: i.domain, round: i.round, amount: i.amount, date: i.announced_on, lead: i.is_lead, source_url: i.source_url })),
            ...(person ? { contact_seniority: SENIORITY_LABEL[person.seniority] } : {}),
            ...(fundError ? { note: `Lead investor's team page: ${fundError}` } : {}),
          },
        };
      })(), ROW_TIMEOUT_MS, 'Looking up investors');
    } catch (e) {
      return { value: null, credits: 0, outcome: 'error', meta: { status: 'error', provider: 'oxylabs', at, error: (e as Error).message.slice(0, 300) } };
    }
  };
}
