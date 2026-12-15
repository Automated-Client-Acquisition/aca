import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { MetaError } from './meta-ads.ts';
import {
  createMetaCampaign, createMetaPageAd, createMetaPageAdSet, listMetaAdSets, listMetaCampaigns,
  listMetaPageAds, updateMetaAdSet, updateMetaCampaign, updateMetaPageAd,
} from './meta-campaigns.ts';

function mockGraph(responses: Array<unknown | Error>) {
  const calls: Array<{ url: URL; method: string; body: Record<string, string>; auth: string | null }> = [];
  const fetcher: typeof fetch = (input, init) => {
    const url = new URL(String(input));
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: Object.fromEntries(new URLSearchParams(String(init?.body ?? ''))),
      auth: new Headers(init?.headers).get('authorization'),
    });
    const result = responses.shift();
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(Response.json(result ?? {}));
  };
  return { calls, fetcher };
}

Deno.test('campaign list passes an opaque cursor and verifies returned account', async () => {
  const fixture = mockGraph([{
    data: [{ id: '601', account_id: '101', name: 'Spring', status: 'ACTIVE' }],
    paging: { next: 'https://graph.facebook.com/next', cursors: { after: 'next-page' } },
  }]);
  const result = await listMetaCampaigns('101', 'fixture-ads-token', { after: 'first-page' }, fixture.fetcher);
  assertEquals(result.campaigns.map(({ id, name }) => ({ id, name })), [{ id: '601', name: 'Spring' }]);
  assertEquals(result.next_cursor, 'next-page');
  assertEquals(fixture.calls[0].url.searchParams.get('after'), 'first-page');
  assertEquals(fixture.calls[0].url.pathname.endsWith('/act_101/campaigns'), true);
});

Deno.test('campaign creation always sends one paused mutation and never retries ambiguous responses', async () => {
  const fixture = mockGraph([{ id: '602' }]);
  const result = await createMetaCampaign('act_101', 'fixture-ads-token', {
    name: '  Spring campaign  ', objective: 'OUTCOME_TRAFFIC',
    special_ad_categories: ['HOUSING', 'HOUSING'], special_ad_category_country: ['US'],
  }, fixture.fetcher);
  assertEquals(result.id, '602');
  assertEquals(result.status, 'PAUSED');
  assertEquals(fixture.calls[0].method, 'POST');
  assertEquals(fixture.calls[0].auth, 'Bearer fixture-ads-token');
  assertEquals(fixture.calls[0].url.searchParams.has('access_token'), false);
  assertEquals(fixture.calls[0].body, {
    name: 'Spring campaign',
    objective: 'OUTCOME_TRAFFIC',
    status: 'PAUSED',
    is_adset_budget_sharing_enabled: '0',
    special_ad_categories: '["HOUSING"]',
    special_ad_category_country: '["US"]',
  });

  const failure = mockGraph([new TypeError('fetch failed')]);
  await assertRejects(() => createMetaCampaign('101', 'fixture-ads-token', {
    name: 'Spring campaign', objective: 'OUTCOME_TRAFFIC',
  }, failure.fetcher), MetaError, 'Check the campaign list before trying again');
  assertEquals(failure.calls.length, 1);
});

Deno.test('campaign mutations require matching account, and resume requires confirmation', async () => {
  const fixture = mockGraph([{ id: '601', account_id: '999', name: 'Spring', status: 'ACTIVE' }]);
  await assertRejects(() => updateMetaCampaign('101', 'fixture-ads-token', '601', {
    status: 'ACTIVE',
  }, fixture.fetcher), MetaError, 'Confirm that resuming');
  assertEquals(fixture.calls.length, 0);
  await assertRejects(() => updateMetaCampaign('101', 'fixture-ads-token', '601', {
    status: 'PAUSED',
  }, fixture.fetcher), MetaError, 'does not belong');
  assertEquals(fixture.calls.map(({ method }) => method), ['GET']);
});

Deno.test('pausing a campaign is safe to retry after an already applied change', async () => {
  const current = { id: '601', account_id: '101', name: 'Spring', status: 'ACTIVE' };
  const fixture = mockGraph([current, { success: true }, { ...current, status: 'PAUSED' }]);
  const params = ['101', 'fixture-ads-token', '601', { status: 'PAUSED' }, fixture.fetcher] as const;
  assertEquals((await updateMetaCampaign(...params)).status, 'PAUSED');
  assertEquals((await updateMetaCampaign(...params)).status, 'PAUSED');
  assertEquals(fixture.calls.map(({ method }) => method), ['GET', 'POST', 'GET']);
});

Deno.test('ad set list omits archived options and Page ad is created paused from an owned post', async () => {
  const fixture = mockGraph([
    { data: [
      { id: '701', account_id: '101', campaign_id: '601', name: 'Ready', status: 'ACTIVE' },
      { id: '702', account_id: '101', campaign_id: '601', name: 'Archived', status: 'ARCHIVED' },
    ] },
    { account_id: '101', status: 'ACTIVE', promoted_object: { page_id: '901' } },
    { id: '901_902', from: { id: '901' }, is_published: true },
    { id: '801' },
    { id: '802' },
  ]);
  assertEquals((await listMetaAdSets('101', 'fixture-ads-token', {}, fixture.fetcher)).adsets.map(({ id }) => id), ['701']);
  const ad = await createMetaPageAd('101', 'fixture-ads-token', '901', 'fixture-page-token', {
    name: 'An ad', adset_id: '701', post_id: '901_902',
  }, fixture.fetcher);
  assertEquals(ad, {
    id: '802', name: 'An ad', status: 'PAUSED', adset_id: '701', post_id: '901_902', creative_id: '801',
  });
  assertEquals(fixture.calls[2].url.searchParams.get('access_token'), 'fixture-page-token');
  assertEquals(fixture.calls[3].body.object_story_id, '901_902');
  assertEquals(fixture.calls[4].body.creative, '{"creative_id":"801"}');
  assertEquals(fixture.calls[4].body.status, 'PAUSED');
});

Deno.test('a Page ad cannot be created for a foreign or unpublished post', async () => {
  const fixture = mockGraph([
    { account_id: '101', status: 'PAUSED' },
    { id: '901_902', from: { id: '901' }, is_published: false },
  ]);
  await assertRejects(() => createMetaPageAd('101', 'fixture-ads-token', '901', 'fixture-page-token', {
    name: 'An ad', adset_id: '701', post_id: '999_902',
  }, fixture.fetcher), MetaError, 'selected Facebook Page');
  assertEquals(fixture.calls.length, 0);
  await assertRejects(() => createMetaPageAd('101', 'fixture-ads-token', '901', 'fixture-page-token', {
    name: 'An ad', adset_id: '701', post_id: '901_902',
  }, fixture.fetcher), MetaError, 'Choose a published post');
  assertEquals(fixture.calls.map(({ method }) => method), ['GET', 'GET']);
});

Deno.test('engagement ad set creates paused with exact currency units, Facebook targeting and DSA names', async () => {
  const fixture = mockGraph([
    { id: '601', account_id: '101', objective: 'OUTCOME_ENGAGEMENT', status: 'PAUSED', buying_type: 'AUCTION' },
    { id: 'act_101', currency: 'EUR', min_daily_budget: 100, default_dsa_beneficiary: 'Account beneficiary' },
    { id: '701' },
  ]);
  const adSet = await createMetaPageAdSet('101', 'fixture-ads-token', '901', {
    name: 'France engagement', campaign_id: '601', daily_budget: 1800, currency: 'EUR',
    countries: ['FR', 'FR', 'BE'], dsa_payor: 'Workspace payer',
  }, fixture.fetcher);
  assertEquals(adSet, {
    id: '701', name: 'France engagement', campaign_id: '601', daily_budget: '1800',
    currency: 'EUR', status: 'PAUSED', effective_status: null,
  });
  assertEquals(fixture.calls[2].body, {
    name: 'France engagement', campaign_id: '601', daily_budget: '1800', destination_type: 'ON_POST',
    optimization_goal: 'POST_ENGAGEMENT', billing_event: 'IMPRESSIONS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    targeting: '{"geo_locations":{"countries":["FR","BE"]},"publisher_platforms":["facebook"],"facebook_positions":["feed"]}',
    promoted_object: '{"page_id":"901"}', status: 'PAUSED',
    dsa_beneficiary: 'Account beneficiary', dsa_payor: 'Workspace payer',
  });
});

Deno.test('ad set creation rejects a fractional budget, ownership mismatch, and stale currency', async () => {
  const name = 'France engagement';
  const base = { name, campaign_id: '601', daily_budget: 1800, countries: ['FR'] };
  const campaign = {
    id: '601', account_id: '101', status: 'PAUSED', buying_type: 'AUCTION', objective: 'OUTCOME_ENGAGEMENT',
  };
  const fixture = mockGraph([
    { ...campaign, account_id: '202' }, { id: 'act_101', currency: 'EUR' },
    campaign, { id: 'act_101', currency: 'EUR' },
  ]);
  const create = (input: Record<string, unknown>) => createMetaPageAdSet('101', 'fixture-ads-token', '901', {
    ...base, ...input,
  }, fixture.fetcher);
  await assertRejects(() => create({ daily_budget: 18.5 }), MetaError, 'whole-number budget');
  assertEquals(fixture.calls.length, 0);
  await assertRejects(() => create({}), MetaError, 'does not belong');
  await assertRejects(() => create({ currency: 'GBP' }), MetaError, 'currency has changed');
  assertEquals(fixture.calls.map(({ method }) => method), ['GET', 'GET', 'GET', 'GET']);
});

Deno.test('ad set resume and Page ad resume require explicit confirmation', async () => {
  const set = { id: '701', account_id: '101', campaign_id: '601', status: 'PAUSED', daily_budget: '1800' };
  const ad = {
    id: '802', account_id: '101', adset_id: '701', status: 'PAUSED', name: 'A new ad',
    creative: { id: '801', effective_object_story_id: '901_902' },
  };
  const fixture = mockGraph([set, { success: true }, ad, { success: true }]);
  await assertRejects(() => updateMetaAdSet('101', 'fixture-ads-token', '701', {
    status: 'ACTIVE',
  }, fixture.fetcher), MetaError, 'Confirm that resuming');
  await assertRejects(() => updateMetaPageAd('101', 'fixture-ads-token', '901', '802', {
    status: 'ACTIVE',
  }, fixture.fetcher), MetaError, 'Confirm that resuming');
  assertEquals(fixture.calls.length, 0);
  const updatedSet = await updateMetaAdSet('101', 'fixture-ads-token', '701', {
    status: 'ACTIVE', confirm_resume: true,
  }, fixture.fetcher);
  assertEquals(updatedSet.status, 'ACTIVE');
  const updatedAd = await updateMetaPageAd('101', 'fixture-ads-token', '901', '802', {
    status: 'ACTIVE', confirm_resume: true,
  }, fixture.fetcher);
  assertEquals(updatedAd.status, 'ACTIVE');
  assertEquals(fixture.calls.map(({ method }) => method), ['GET', 'POST', 'GET', 'POST']);
});

Deno.test('Page ads list and edit verify the Page and ad account before a mutation', async () => {
  const first = {
    id: '801', account_id: '101', adset_id: '701', status: 'PAUSED',
    creative: { effective_object_story_id: '900_911' },
  };
  const second = {
    id: '802', account_id: '101', adset_id: '701', status: 'PAUSED',
    creative: { effective_object_story_id: '901_912' },
  };
  const fixture = mockGraph([
    { account_id: '101', promoted_object: { page_id: '901' } }, { data: [first, second] }, first, second, { success: true },
  ]);
  const listed = await listMetaPageAds('101', 'fixture-ads-token', '901', { adset_id: '701' }, fixture.fetcher);
  assertEquals(listed.ads.map(({ id }) => id), ['802']);
  await assertRejects(() => updateMetaPageAd('101', 'fixture-ads-token', '901', '801', {
    name: 'Updated',
  }, fixture.fetcher), MetaError, 'does not promote a post');
  assertEquals((await updateMetaPageAd('101', 'fixture-ads-token', '901', '802', {
    name: 'Updated',
  }, fixture.fetcher)).name, 'Updated');
  assertEquals(fixture.calls.map(({ method }) => method), ['GET', 'GET', 'GET', 'GET', 'POST']);
});
