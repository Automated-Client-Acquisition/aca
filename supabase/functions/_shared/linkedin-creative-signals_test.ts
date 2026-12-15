import { assertEquals, assertMatch } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { collectLinkedInCreativeSignals, directLinkedInFindings, normalizeLinkedInWatchTarget, ownLinkedInFindings, publicLinkedInFindings } from './linkedin-creative-signals.ts';

const NOW = Date.parse('2026-12-06T12:00:00Z');
const DAY = 86_400_000;
const PROFILE = 'https://www.linkedin.com/in/example';
const PAGE = 'https://www.linkedin.com/company/example';

Deno.test('accepts and normalizes LinkedIn targets without leaking query parameters', () => {
  assertEquals(normalizeLinkedInWatchTarget('https://fr.linkedin.com/company/Example/posts/?tracking=private'), PAGE);
  assertEquals(normalizeLinkedInWatchTarget('https://linkedin.com/in/Example/#private'), PROFILE);
  assertEquals(normalizeLinkedInWatchTarget('https://evillinkedin.com/in/example'), null);
  assertEquals(normalizeLinkedInWatchTarget('https://linkedin.com.evil.example/in/example'), null);
  assertEquals(normalizeLinkedInWatchTarget('https://someone@linkedin.com/in/example'), null);
  assertEquals(normalizeLinkedInWatchTarget('https://linkedin.com/in/example%2Felsewhere'), null);
  assertEquals(normalizeLinkedInWatchTarget('https://linkedin.com/posts/example'), null);
});

function metric(id: string, daysAgo: number, likes: number, account = 'connected-account') {
  return {
    queue_id: id, account_id: account, status: 'synced', post_url: `https://www.linkedin.com/feed/update/urn:li:activity:${id}/`,
    published_at: new Date(NOW - daysAgo * DAY).toISOString(),
    impressions: 1000, views: 0, likes, comments: 0, shares: 0, saves: 0,
  };
}

Deno.test('owned winners require a material change, usable sample, and earlier posts from the same LinkedIn account', () => {
  const baseline = [metric('1', 18, 30), metric('2', 17, 40), metric('3', 15, 50)];
  const winner = metric('4', 0.1, 80);
  const small = { ...metric('5', 0.2, 80), impressions: 102 };
  const pending = { ...metric('6', 0.3, 80), status: 'pending' };
  const otherAccount = metric('7', 0.4, 120, 'other');
  const captions = new Map([['4', '3 onboarding mistakes\nExamples']]);
  const findings = ownLinkedInFindings([winner, small, pending, otherAccount, ...baseline], captions, NOW);
  assertEquals(findings.map((finding) => finding.source_key), ['own:4']);
  assertEquals(findings[0].title, '3 onboarding mistakes');
  assertMatch(findings[0].reason, /8% engagement.+versus 4% across 3 earlier posts/);
  assertMatch(findings[0].action, /quantified opening/);
  assertEquals(ownLinkedInFindings([winner, ...baseline.slice(0, 2)], captions, NOW), []);
});

Deno.test('direct LinkedIn includes same-account public findings without inventing impressions', () => {
  const post = (postId: string, daysAgo: number, likes: number, accountId = 'own-profile', impressions: number | null = null) => ({
    postId, accountId, url: `https://www.linkedin.com/feed/update/urn:li:activity:${postId}`, text: '3 lessons from onboarding',
    publishedAt: new Date(NOW - daysAgo * DAY).toISOString(), impressions, likes, comments: 1, shares: 0, saves: null,
  });
  const earlier = [post('1', 18, 3), post('2', 17, 4), post('3', 15, 5)];
  const findings = directLinkedInFindings([post('4', 1, 12), post('5', 1, 12, 'own-company'), post('6', 1, 3), ...earlier], NOW);
  assertEquals(findings.map(({ source_key, kind }) => ({ source_key, kind })), [{ source_key: 'own:linkedin:4', kind: 'own' }]);
  assertMatch(findings[0].reason, /13 public interactions versus a median of 5/);
  assertEquals(findings[0].reason.includes('impressions'), false);
  const withImpressions = directLinkedInFindings([post('4', 1, 12, 'own-profile', 1000), ...earlier.map((p) => ({ ...p, impressions: 1000 }))], NOW);
  assertEquals(withImpressions.length, 1);
  assertMatch(withImpressions[0].reason, /1.3% engagement from 1,000 impressions/);
  const discussion = directLinkedInFindings([{ ...post('7', 1, 0), comments: 4 }, ...earlier], NOW);
  assertMatch(discussion[0].reason, /4 LinkedIn comments versus a median of 1/);
  assertMatch(discussion[0].action, /repeated questions or objections/);
});

function actorPost(id: string, daysAgo: number, interactions: number, page = PROFILE) {
  return {
    type: 'post',
    id,
    linkedinUrl: `https://www.linkedin.com/posts/example_topic-activity-${id}-abc?private=tracking`,
    content: 'How do you fix onboarding drop-off?\nShow a user doing the first task.',
    author: { name: 'Example Research', linkedinUrl: page },
    postedAt: { timestamp: NOW - daysAgo * DAY },
    document: { title: 'Workflow teardown' },
    engagement: { likes: interactions - 2, comments: 2, shares: 0 },
  };
}

Deno.test('public watchlist findings normalize evidence URLs and compare stable IDs to the same author', () => {
  const baseline = ['10', '11', '12', '13'].map((id, i) => actorPost(id, 10 + i, 10));
  const winner = actorPost('14', 0.5, 25);
  const alternateLink = { ...winner, linkedinUrl: 'https://www.linkedin.com/feed/update/urn:li:activity:14' };
  const otherPage = actorPost('15', 0.2, 80, PAGE);
  const missingMetrics = { ...actorPost('16', 0.4, 30), engagement: { likes: 30 } };
  const findings = publicLinkedInFindings([...baseline, winner, alternateLink, otherPage, missingMetrics], [PROFILE, PAGE], NOW);
  assertEquals(findings.map((finding) => finding.source_key), ['public:14']);
  assertEquals(findings[0].url, 'https://www.linkedin.com/feed/update/urn:li:activity:14');
  assertEquals(findings[0].title, 'How do you fix onboarding drop-off?');
  assertMatch(findings[0].reason, /25 public interactions versus a median of 10 across 4 earlier posts/);
  assertMatch(findings[0].action, /document format and its opening question/);
  assertEquals(publicLinkedInFindings([...baseline, winner], [PAGE], NOW), []);
  assertEquals(publicLinkedInFindings([...baseline.slice(0, 3), winner], [PROFILE], NOW), []);
});

Deno.test('collector scopes sources to the workspace and runs at most one bounded paid refresh', async () => {
  const encryptionKey = '11'.repeat(32);
  const previousKey = Deno.env.get('ENCRYPTION_KEY');
  const previousFetch = globalThis.fetch;
  const iv = new Uint8Array(12);
  const key = await crypto.subtle.importKey('raw', new Uint8Array(32).fill(17), 'AES-GCM', false, ['encrypt']);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('test-workspace-key'));
  const encrypted = btoa(String.fromCharCode(...iv, ...new Uint8Array(ciphertext)));
  const checks: Array<{ table: string; args: unknown[] }> = [];
  const database = {
    from(table: string) {
      const query = Object.assign(Promise.resolve({ data: table === 'api_keys' ? { key_encrypted: encrypted } : [], error: null }), {
        select: () => query,
        eq: (...args: unknown[]) => {
          checks.push({ table, args });
          return query;
        },
        ilike: () => query, gte: () => query, order: () => query, limit: () => query, maybeSingle: () => query,
      });
      return query;
    },
    rpc(name: string, args: Record<string, unknown>) {
      assertEquals(name, 'get_trending_content');
      assertEquals(args.p_org, 'example-workspace');
      assertEquals(args.p_platform, 'linkedin');
      return Promise.resolve({ data: [], error: null });
    },
  } as unknown as Parameters<typeof collectLinkedInCreativeSignals>[0];

  let actorCalls = 0;
  try {
    Deno.env.set('ENCRYPTION_KEY', encryptionKey);
    globalThis.fetch = (input, init) => {
      actorCalls++;
      const url = new URL(String(input));
      const body = JSON.parse(String(init?.body));
      assertEquals(url.hostname, 'api.apify.com');
      assertEquals(url.searchParams.get('maxTotalChargeUsd'), '0.25');
      assertEquals(url.searchParams.get('limit'), '75');
      assertEquals(url.searchParams.has('maxItems'), false);
      assertEquals(url.searchParams.has('token'), false);
      assertEquals(new Headers(init?.headers).get('Authorization'), 'Bearer test-workspace-key');
      assertEquals(body.targetUrls.length, 5);
      assertEquals(body.scrapeComments, false);
      assertEquals(body.scrapeReactions, false);
      return Promise.resolve(Response.json([]));
    };
    const storedOnly = await collectLinkedInCreativeSignals(database, 'example-workspace', []);
    assertEquals(actorCalls, 0);
    assertEquals(checks.some((entry) => entry.table === 'api_keys'), false);
    assertEquals(storedOnly.warning, null);
    const targets = Array.from({ length: 6 }, (_, index) => `https://www.linkedin.com/company/target-${index}`);
    const full = await collectLinkedInCreativeSignals(database, 'example-workspace', targets);
    assertEquals(actorCalls, 1);
    assertMatch(full.warning ?? '', /no usable recent posts for 5 of 5/);
    const scopedTables = checks.filter((entry) => entry.args[0] === 'organization_id' && entry.args[1] === 'example-workspace').map((entry) => entry.table);
    assertEquals([...new Set(scopedTables)].sort(), ['api_keys', 'publish_queue', 'social_post_metrics']);
    globalThis.fetch = () => Promise.resolve(Response.json({
      error: { type: 'platform-feature-disabled', message: 'Upstream account detail' },
    }, { status: 403 }));
    const blocked = await collectLinkedInCreativeSignals(database, 'example-workspace', targets);
    assertMatch(blocked.warning ?? '', /Check the account’s usage limits and billing/);
    assertEquals(blocked.warning?.includes('Upstream account detail'), false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) Deno.env.delete('ENCRYPTION_KEY');
    else Deno.env.set('ENCRYPTION_KEY', previousKey);
  }
});
