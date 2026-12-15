import { classifyGraphError, GRAPH_VERSION, graphGet, MetaError, normalizeAccountId } from './meta-ads.ts';

const CAMPAIGN_FIELDS = 'id,account_id,name,objective,status,effective_status,special_ad_categories,special_ad_category_country';
const AD_SET_FIELDS = 'id,account_id,name,campaign_id,status,effective_status,daily_budget';
const PAGE_AD_FIELDS = 'id,account_id,name,adset_id,status,effective_status,creative{id,object_story_id,effective_object_story_id}';
const OBJECTIVES = new Set([
  'OUTCOME_AWARENESS', 'OUTCOME_TRAFFIC', 'OUTCOME_ENGAGEMENT',
  'OUTCOME_LEADS', 'OUTCOME_APP_PROMOTION', 'OUTCOME_SALES',
]);
const SPECIAL_CATEGORIES = new Set([
  'EMPLOYMENT', 'HOUSING', 'CREDIT', 'FINANCIAL_PRODUCTS_SERVICES',
  'ISSUES_ELECTIONS_POLITICS', 'ONLINE_GAMBLING_AND_GAMING',
]);

interface PageOptions {
  after?: unknown;
}

interface CreateCampaignInput {
  name?: unknown;
  objective?: unknown;
  special_ad_categories?: unknown;
  special_ad_category_country?: unknown;
}

interface UpdateDeliveryInput {
  name?: unknown;
  status?: unknown;
  confirm_resume?: unknown;
}

interface CreatePageAdSetInput {
  name?: unknown;
  campaign_id?: unknown;
  daily_budget?: unknown;
  currency?: unknown;
  countries?: unknown;
  dsa_beneficiary?: unknown;
  dsa_payor?: unknown;
}

interface AdPageOptions extends PageOptions {
  adset_id?: unknown;
}

interface CreatePageAdInput {
  name?: unknown;
  adset_id?: unknown;
  post_id?: unknown;
}

export interface MetaCampaign {
  id: string;
  name: string;
  objective: string;
  status: string;
  effective_status: string | null;
  special_ad_categories: string[];
  special_ad_category_country: string[];
}

export interface MetaAdSet {
  id: string;
  name: string;
  campaign_id: string;
  status: string;
  effective_status: string | null;
  daily_budget: string | null;
  currency?: string;
}

export interface MetaPageAd {
  id: string;
  name: string;
  adset_id: string;
  post_id: string;
  creative_id: string | null;
  status: string;
  effective_status: string | null;
}

function isMetaId(value: unknown): value is string {
  return typeof value === 'string' && /^\d{3,25}$/.test(value);
}

function metaId(value: unknown, label: string): string {
  if (!isMetaId(value)) throw new MetaError(`Select a valid Meta ${label}.`, 'input');
  return value;
}

function nameFrom(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || [...value.trim()].length > 256) {
    throw new MetaError(`Enter a ${label} name between 1 and 256 characters.`, 'input');
  }
  return value.trim();
}

function normalizedList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function campaignFrom(row: Record<string, unknown>, id: string): MetaCampaign {
  return {
    id,
    name: typeof row.name === 'string' ? row.name : '',
    objective: typeof row.objective === 'string' ? row.objective : '',
    status: typeof row.status === 'string' ? row.status : '',
    effective_status: typeof row.effective_status === 'string' ? row.effective_status : null,
    special_ad_categories: normalizedList(row.special_ad_categories),
    special_ad_category_country: normalizedList(row.special_ad_category_country),
  };
}

function adSetFrom(row: Record<string, unknown>, id: string, campaignId: string): MetaAdSet {
  return {
    id,
    name: typeof row.name === 'string' ? row.name : '',
    campaign_id: campaignId,
    status: typeof row.status === 'string' ? row.status : '',
    effective_status: typeof row.effective_status === 'string' ? row.effective_status : null,
    daily_budget: typeof row.daily_budget === 'string' ? row.daily_budget : null,
  };
}

function postIsOnPage(post: unknown, pageId: string): post is string {
  return typeof post === 'string' && post.startsWith(`${pageId}_`) && isMetaId(post.slice(pageId.length + 1));
}

function adForPage(
  row: {
    id?: unknown;
    name?: unknown;
    adset_id?: unknown;
    status?: unknown;
    effective_status?: unknown;
    creative?: { id?: unknown; object_story_id?: unknown; effective_object_story_id?: unknown };
  },
  pageId: string,
): MetaPageAd | null {
  const postId = row.creative?.effective_object_story_id ?? row.creative?.object_story_id;
  if (!isMetaId(row.id) || !isMetaId(row.adset_id) || !postIsOnPage(postId, pageId)) return null;
  return {
    id: row.id,
    name: typeof row.name === 'string' ? row.name : '',
    adset_id: row.adset_id,
    post_id: postId,
    creative_id: isMetaId(row.creative?.id) ? row.creative.id : null,
    status: typeof row.status === 'string' ? row.status : '',
    effective_status: typeof row.effective_status === 'string' ? row.effective_status : null,
  };
}

function listParams(fields: string, options: PageOptions): Record<string, string> {
  const params: Record<string, string> = { fields, limit: '50' };
  if (options.after !== undefined && options.after !== null && options.after !== '') {
    if (typeof options.after !== 'string' || options.after.length > 2048) {
      throw new MetaError('The Meta page cursor is invalid.', 'input');
    }
    params.after = options.after;
  }
  return params;
}

function nextCursor(result: { paging?: { next?: unknown; cursors?: { after?: unknown } } }): string | null {
  const after = result.paging?.cursors?.after;
  return result.paging?.next && typeof after === 'string' ? after : null;
}

function assertAccountOwnership(accountId: string, owner: unknown, label: string) {
  if (owner !== accountId.slice(4) && owner !== accountId) {
    throw new MetaError(`The selected ${label} does not belong to this ad account.`, 'permission', 403);
  }
}

async function graphRead(path: string, token: string, params: Record<string, string>, fetcher: typeof fetch) {
  try {
    return await graphGet(path, token, params, fetcher);
  } catch (error) {
    if (error instanceof MetaError) throw error;
    throw new MetaError('ACA could not read this information from Meta. Try again shortly.', 'other', 502);
  }
}

/** Do not repeat a Graph write when Meta did not confirm the result. */
async function graphWrite(
  path: string,
  token: string,
  payload: Record<string, string>,
  unconfirmedMessage: string,
  fetcher: typeof fetch,
) {
  const url = new URL(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`);
  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: `Bearer ${token}` },
      body: new URLSearchParams(payload),
    });
  } catch {
    throw new MetaError(unconfirmedMessage, 'other', 502);
  }
  const body = await response.json().catch(() => null);
  if (!body || response.status >= 500) throw new MetaError(unconfirmedMessage, 'other', 502);
  if (!response.ok || body.error) throw classifyGraphError(body, response.status);
  return body;
}

export async function listMetaCampaigns(
  accountId: string,
  token: string,
  options: PageOptions = {},
  fetcher: typeof fetch = fetch,
): Promise<{ campaigns: MetaCampaign[]; next_cursor: string | null }> {
  const account = normalizeAccountId(accountId);
  const result = await graphRead(`${account}/campaigns`, token, listParams(CAMPAIGN_FIELDS, options), fetcher);
  const campaigns: MetaCampaign[] = [];
  for (const row of result.data ?? []) {
    if (!isMetaId(row.id)) continue;
    assertAccountOwnership(account, row.account_id, 'campaign');
    campaigns.push(campaignFrom(row, row.id));
  }
  return { campaigns, next_cursor: nextCursor(result) };
}

function readCountryCodes(value: unknown, message: string): string[] {
  if (!Array.isArray(value) || value.length > 249 ||
      value.some((country) => typeof country !== 'string' || !/^[A-Z]{2}$/.test(country))) {
    throw new MetaError(message, 'input');
  }
  return [...new Set<string>(value)];
}

function specialAdCategories(input: CreateCampaignInput) {
  const values = input.special_ad_categories === undefined ? [] : input.special_ad_categories;
  if (!Array.isArray(values) || values.some((value) => !SPECIAL_CATEGORIES.has(value))) {
    throw new MetaError('Select the applicable Meta special ad categories, or leave them empty.', 'input');
  }
  const countries = readCountryCodes(
    input.special_ad_category_country ?? [], 'Enter the applicable two-letter country codes for the special ad categories.',
  );
  if (countries.length && !values.length) {
    throw new MetaError('Select a Meta special ad category before adding its countries.', 'input');
  }
  return { categories: [...new Set<string>(values)], countries };
}

export async function createMetaCampaign(
  accountId: string,
  token: string,
  input: CreateCampaignInput,
  fetcher: typeof fetch = fetch,
): Promise<MetaCampaign> {
  const account = normalizeAccountId(accountId);
  const name = nameFrom(input.name, 'campaign');
  const objective = input.objective;
  if (typeof objective !== 'string' || !OBJECTIVES.has(objective)) {
    throw new MetaError('Select a supported Meta campaign objective.', 'input');
  }
  const { categories, countries } = specialAdCategories(input);
  const unconfirmed = 'Meta did not confirm campaign creation. Check the campaign list before trying again.';
  const result = await graphWrite(`${account}/campaigns`, token, {
    name,
    objective,
    status: 'PAUSED',
    is_adset_budget_sharing_enabled: '0',
    special_ad_categories: JSON.stringify(categories),
    ...(countries.length > 0 && { special_ad_category_country: JSON.stringify(countries) }),
  }, unconfirmed, fetcher);
  if (!isMetaId(result.id)) throw new MetaError(unconfirmed, 'other', 502);
  return {
    id: result.id, name, objective, status: 'PAUSED', effective_status: null,
    special_ad_categories: categories, special_ad_category_country: countries,
  };
}

function updateFields(input: UpdateDeliveryInput, label: string): Record<string, string> {
  const fields: Record<string, string> = {};
  if (input.name !== undefined) fields.name = nameFrom(input.name, label);
  if (input.status !== undefined) {
    if (input.status !== 'ACTIVE' && input.status !== 'PAUSED') {
      throw new MetaError('Choose Paused or Active.', 'input');
    }
    fields.status = input.status;
    if (fields.status === 'ACTIVE' && input.confirm_resume !== true) {
      throw new MetaError(`Confirm that resuming this ${label} can restart delivery and spending.`, 'input');
    }
  }
  if (!Object.keys(fields).length) throw new MetaError(`Enter a new ${label} name or status.`, 'input');
  return fields;
}

function canEditDelivery(status: unknown) {
  return status === 'ACTIVE' || status === 'PAUSED';
}

async function applyUpdate(
  id: string,
  token: string,
  current: Record<string, unknown>,
  fields: Record<string, string>,
  label: string,
  fetcher: typeof fetch,
) {
  if (!canEditDelivery(current.status)) {
    throw new MetaError(`Only active or paused ${label} entries can be edited in ACA.`, 'input');
  }
  if (Object.entries(fields).every(([key, value]) => current[key] === value)) return current;

  const unconfirmed = `Meta did not confirm the ${label} update. Refresh the list to check its current state.`;
  const result = await graphWrite(id, token, fields, unconfirmed, fetcher);
  if (result.success !== true && result.id !== id) throw new MetaError(unconfirmed, 'other', 502);
  return {
    ...current,
    ...fields,
    effective_status: fields.status && fields.status !== current.status ? null : current.effective_status,
  };
}

export async function updateMetaCampaign(
  accountId: string,
  token: string,
  campaignId: string,
  input: UpdateDeliveryInput,
  fetcher: typeof fetch = fetch,
): Promise<MetaCampaign> {
  const account = normalizeAccountId(accountId);
  const id = metaId(campaignId, 'campaign');
  const fields = updateFields(input, 'campaign');
  const current = await graphRead(id, token, { fields: CAMPAIGN_FIELDS }, fetcher);
  assertAccountOwnership(account, current.account_id, 'campaign');
  return campaignFrom(await applyUpdate(id, token, current, fields, 'campaign', fetcher), id);
}

export async function listMetaAdSets(
  accountId: string,
  token: string,
  options: PageOptions = {},
  fetcher: typeof fetch = fetch,
): Promise<{ adsets: MetaAdSet[]; next_cursor: string | null }> {
  const account = normalizeAccountId(accountId);
  const result = await graphRead(`${account}/adsets`, token, listParams(AD_SET_FIELDS, options), fetcher);
  const adsets: MetaAdSet[] = [];
  for (const row of result.data ?? []) {
    if (!isMetaId(row.id) || !isMetaId(row.campaign_id) || !canEditDelivery(row.status)) continue;
    assertAccountOwnership(account, row.account_id, 'ad set');
    adsets.push(adSetFrom(row, row.id, row.campaign_id));
  }
  return { adsets, next_cursor: nextCursor(result) };
}

function disclosureName(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !value.trim() || [...value.trim()].length > 512) {
    throw new MetaError(`Enter a valid ${label} (512 characters or fewer).`, 'input');
  }
  return value.trim();
}

/** Create a paused, Facebook Feed post-engagement ad set under an auction campaign. */
export async function createMetaPageAdSet(
  accountId: string,
  token: string,
  pageId: string,
  input: CreatePageAdSetInput,
  fetcher: typeof fetch = fetch,
): Promise<MetaAdSet> {
  const account = normalizeAccountId(accountId);
  const page = metaId(pageId, 'Page');
  const campaign = metaId(input.campaign_id, 'campaign');
  const name = nameFrom(input.name, 'ad set');
  const budget = input.daily_budget;
  if (typeof budget !== 'number' || !Number.isSafeInteger(budget) || budget <= 0) {
    throw new MetaError('Enter a positive whole-number budget in the ad account currency’s smallest unit.', 'input');
  }
  const countries = readCountryCodes(input.countries, 'Choose at least one valid two-letter country code.');
  if (!countries.length) throw new MetaError('Choose at least one country to target.', 'input');
  const beneficiary = disclosureName(input.dsa_beneficiary, 'ad beneficiary');
  const payor = disclosureName(input.dsa_payor, 'ad payer');

  const [campaignDetails, accountDetails] = await Promise.all([
    graphRead(campaign, token, {
      fields: 'id,account_id,objective,status,buying_type,daily_budget,lifetime_budget',
    }, fetcher),
    graphRead(account, token, { fields: 'id,currency,min_daily_budget,default_dsa_beneficiary,default_dsa_payor' }, fetcher),
  ]);
  assertAccountOwnership(account, campaignDetails.account_id, 'campaign');
  if (campaignDetails.objective !== 'OUTCOME_ENGAGEMENT' || campaignDetails.buying_type !== 'AUCTION' ||
      !canEditDelivery(campaignDetails.status)) {
    throw new MetaError('Choose an active or paused engagement campaign with auction buying.', 'input');
  }
  if (Number(campaignDetails.daily_budget) > 0 || Number(campaignDetails.lifetime_budget) > 0) {
    throw new MetaError('Choose an engagement campaign with ad-set budgets to set a daily budget here.', 'input');
  }
  const currency = accountDetails.currency;
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
    throw new MetaError('Meta did not return this ad account’s currency.', 'other', 502);
  }
  if (input.currency !== undefined && input.currency !== currency) {
    throw new MetaError('The ad account currency has changed. Refresh the account and confirm the budget.', 'input');
  }
  const minBudget = Number(accountDetails.min_daily_budget);
  if (Number.isSafeInteger(minBudget) && minBudget > budget) {
    throw new MetaError(`This ad account’s minimum daily budget is ${minBudget} in ${currency} minor units.`, 'input');
  }

  const dsaBeneficiary = beneficiary ?? accountDetails.default_dsa_beneficiary;
  const dsaPayor = payor ?? accountDetails.default_dsa_payor;
  const unconfirmed = 'Meta did not confirm ad set creation. Check the ad set list before trying again.';
  const result = await graphWrite(`${account}/adsets`, token, {
    name,
    campaign_id: campaign,
    daily_budget: String(budget),
    destination_type: 'ON_POST',
    optimization_goal: 'POST_ENGAGEMENT',
    billing_event: 'IMPRESSIONS',
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    targeting: JSON.stringify({ geo_locations: { countries }, publisher_platforms: ['facebook'], facebook_positions: ['feed'] }),
    promoted_object: JSON.stringify({ page_id: page }),
    status: 'PAUSED',
    ...(typeof dsaBeneficiary === 'string' && dsaBeneficiary.trim() && { dsa_beneficiary: dsaBeneficiary }),
    ...(typeof dsaPayor === 'string' && dsaPayor.trim() && { dsa_payor: dsaPayor }),
  }, unconfirmed, fetcher);
  if (!isMetaId(result.id)) throw new MetaError(unconfirmed, 'other', 502);
  return {
    id: result.id, name, campaign_id: campaign, status: 'PAUSED', effective_status: null,
    daily_budget: String(budget), currency,
  };
}

export async function updateMetaAdSet(
  accountId: string,
  token: string,
  adSetId: string,
  input: UpdateDeliveryInput,
  fetcher: typeof fetch = fetch,
): Promise<MetaAdSet> {
  const account = normalizeAccountId(accountId);
  const id = metaId(adSetId, 'ad set');
  const fields = updateFields(input, 'ad set');
  const current = await graphRead(id, token, { fields: AD_SET_FIELDS }, fetcher);
  assertAccountOwnership(account, current.account_id, 'ad set');
  if (!isMetaId(current.campaign_id)) throw new MetaError('Meta did not return the ad set’s campaign.', 'other', 502);
  return adSetFrom(await applyUpdate(id, token, current, fields, 'ad set', fetcher), id, current.campaign_id);
}

export async function listMetaPageAds(
  accountId: string,
  token: string,
  pageId: string,
  options: AdPageOptions = {},
  fetcher: typeof fetch = fetch,
): Promise<{ ads: MetaPageAd[]; next_cursor: string | null }> {
  const account = normalizeAccountId(accountId);
  const page = metaId(pageId, 'Page');
  let edge = `${account}/ads`;
  if (options.adset_id !== undefined && options.adset_id !== null && options.adset_id !== '') {
    const adSet = metaId(options.adset_id, 'ad set');
    const remoteSet = await graphRead(adSet, token, { fields: 'account_id,promoted_object' }, fetcher);
    assertAccountOwnership(account, remoteSet.account_id, 'ad set');
    if (remoteSet.promoted_object?.page_id && remoteSet.promoted_object.page_id !== page) {
      throw new MetaError('This ad set promotes a different Facebook Page.', 'input');
    }
    edge = `${adSet}/ads`;
  }
  const result = await graphRead(edge, token, listParams(PAGE_AD_FIELDS, options), fetcher);
  const ads: MetaPageAd[] = [];
  for (const row of result.data ?? []) {
    const ad = adForPage(row, page);
    if (!ad) continue;
    assertAccountOwnership(account, row.account_id, 'ad');
    ads.push(ad);
  }
  return { ads, next_cursor: nextCursor(result) };
}

export async function updateMetaPageAd(
  accountId: string,
  token: string,
  pageId: string,
  adId: string,
  input: UpdateDeliveryInput,
  fetcher: typeof fetch = fetch,
): Promise<MetaPageAd> {
  const account = normalizeAccountId(accountId);
  const page = metaId(pageId, 'Page');
  const id = metaId(adId, 'ad');
  const fields = updateFields(input, 'ad');
  const current = await graphRead(id, token, { fields: PAGE_AD_FIELDS }, fetcher);
  assertAccountOwnership(account, current.account_id, 'ad');
  const ad = adForPage(current, page);
  if (!ad) throw new MetaError('The selected ad does not promote a post from this Facebook Page.', 'permission', 403);
  const updated = await applyUpdate(id, token, current, fields, 'ad', fetcher);
  return { ...ad, name: String(updated.name ?? ''), status: String(updated.status ?? ''),
    effective_status: typeof updated.effective_status === 'string' ? updated.effective_status : null };
}

/** Create a paused ad from an existing, published Page post in an existing ad set. */
export async function createMetaPageAd(
  accountId: string,
  adsToken: string,
  pageId: string,
  pageToken: string,
  input: CreatePageAdInput,
  fetcher: typeof fetch = fetch,
) {
  const account = normalizeAccountId(accountId);
  const page = metaId(pageId, 'Page');
  const adSet = metaId(input.adset_id, 'ad set');
  const name = nameFrom(input.name, 'ad');
  const postId = input.post_id;
  if (!postIsOnPage(postId, page)) {
    throw new MetaError('Choose a post from the selected Facebook Page.', 'input');
  }

  const [adSetDetails, post] = await Promise.all([
    graphRead(adSet, adsToken, { fields: 'id,account_id,status,promoted_object' }, fetcher),
    graphRead(postId, pageToken, { fields: 'id,from,is_published' }, fetcher),
  ]);
  assertAccountOwnership(account, adSetDetails.account_id, 'ad set');
  if (!canEditDelivery(adSetDetails.status)) {
    throw new MetaError('Select an active or paused ad set.', 'input');
  }
  const promotedPage = adSetDetails.promoted_object?.page_id;
  if (promotedPage && promotedPage !== page) {
    throw new MetaError('This ad set promotes a different Facebook Page.', 'input');
  }
  if (post.id !== postId || post.from?.id !== page || post.is_published !== true) {
    throw new MetaError('Choose a published post owned by the selected Facebook Page.', 'permission', 403);
  }

  // Meta reuses an existing creative for the same object_story_id on this ad account.
  const unconfirmedCreative = 'Meta did not confirm the Page post creative. Check Ads Manager before trying again.';
  const creative = await graphWrite(`${account}/adcreatives`, adsToken, {
    name: [...name].slice(0, 100).join(''),
    object_story_id: postId,
  }, unconfirmedCreative, fetcher);
  if (!isMetaId(creative.id)) throw new MetaError(unconfirmedCreative, 'other', 502);

  const unconfirmedAd = 'Meta did not confirm ad creation. Check Ads Manager before trying again.';
  const ad = await graphWrite(`${account}/ads`, adsToken, {
    name,
    adset_id: adSet,
    creative: JSON.stringify({ creative_id: creative.id }),
    status: 'PAUSED',
  }, unconfirmedAd, fetcher);
  if (!isMetaId(ad.id)) throw new MetaError(unconfirmedAd, 'other', 502);
  return { id: ad.id, name, status: 'PAUSED' as const, adset_id: adSet, post_id: postId, creative_id: creative.id };
}
