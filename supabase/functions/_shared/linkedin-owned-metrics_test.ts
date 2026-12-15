import { assertEquals, assertMatch } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { fetchOwnedLinkedInMetrics, normalizeOwnedLinkedInPost } from './linkedin-owned-metrics.ts';

const now = Date.parse('2026-12-06T16:00:00Z');
const profile = {
  accountId: 'native-profile', userId: 'me', authorIds: ['author-1', 'our-profile'], organization: false,
};
const company = {
  accountId: 'native-company', userId: '1001', authorIds: ['1001'], organization: true,
};

function providerPost(postId: string, author = { id: 'author-1', type: 'individual' }) {
  return {
    id: btoa(JSON.stringify([`activity:${postId}`])),
    share_url: `https://www.linkedin.com/feed/update/urn:li:activity:${postId}/?utm_source=provider`,
    created_at: '2026-12-05T16:00:00Z',
    text: 'Workflow teardown',
    author,
    is_repost: false,
    reactions_counter: [{ reaction: 'LIKE', count: 15 }, { reaction: 'PRAISE', count: 2 }],
    comments_counter: 3,
    reposts_counter: 0,
    analytics: { impressions_counter: 1200, engagements_counter: 40 },
  };
}

Deno.test('normalizes native private impressions separately from public reactions, comments, and reposts', () => {
  const input = providerPost('1234567890123456');
  const post = normalizeOwnedLinkedInPost(input, profile, now);
  assertEquals(post, {
    accountId: 'native-profile',
    postId: '1234567890123456',
    url: 'https://www.linkedin.com/feed/update/urn:li:activity:1234567890123456',
    publishedAt: '2026-12-05T16:00:00.000Z',
    text: 'Workflow teardown',
    impressions: 1200, likes: 17, comments: 3, shares: 0, saves: null,
  });
  const publicOnly = normalizeOwnedLinkedInPost({
    ...input, analytics: { users_reached_counter: 1200 }, reactions_counter: null, comments_counter: 0,
  }, profile, now);
  assertEquals(publicOnly?.impressions, null);
  assertEquals(publicOnly?.likes, null);
  assertEquals(publicOnly?.comments, 0);
});

Deno.test('rejects reposts and authors outside the connected profile or managed page', () => {
  const input = providerPost('1234567890123456');
  assertEquals(normalizeOwnedLinkedInPost({ ...input, is_repost: true }, profile, now), null);
  assertEquals(normalizeOwnedLinkedInPost(providerPost('1234567890123456', { id: 'other', type: 'individual' }), profile, now), null);
  assertEquals(normalizeOwnedLinkedInPost(input, company, now), null);
  const ownCompanyPost = providerPost('1234567890123457', { id: 'urn:li:organization:1001', type: 'organization' });
  assertEquals(normalizeOwnedLinkedInPost(ownCompanyPost, company, now)?.accountId, company.accountId);
  assertEquals(normalizeOwnedLinkedInPost(ownCompanyPost, profile, now), null);
});

Deno.test('calls the active workspace’s own profile and managed pages and distinguishes public-only coverage', async () => {
  const initialFetch = globalThis.fetch;
  const initialKey = Deno.env.get('UNIPILE_V2_API_KEY');
  const calls: string[] = [];
  const filters: [string, string][] = [];
  const result = {
    data: [{
      id: 'workspace-account',
      unipile_account_id: 'acc_workspace_account',
      access_token_encrypted: null,
      metadata: {
        unipile_v2: { user_id: 'author-1' },
        company_pages: [...Array.from({ length: 5 }, (_, i) => ({ id: String(2000 + i), name: 'Other page' })), { id: '1001', name: 'Acme' }],
        company_pages_at: new Date(now - 60_000).toISOString(),
      },
    }],
    error: null,
  };
  const sb = { from: (table: string) => {
    const chain = {
      select: () => chain, order: () => chain, like: () => chain, gte: () => chain,
      limit: () => Promise.resolve(table === 'unipile_accounts' ? result : { data: [{ account_id: 'unipile:workspace-account:1001' }], error: null }),
      eq: (field: string, value: string) => {
        filters.push([field, value]);
        return chain;
      },
    };
    return chain;
  } } as unknown as Parameters<typeof fetchOwnedLinkedInMetrics>[0];

  try {
    Deno.env.set('UNIPILE_V2_API_KEY', 'test-key');
    globalThis.fetch = (input, init) => {
      const { pathname, searchParams, hostname } = new URL(String(input));
      assertEquals(hostname, 'api.unipile.com');
      assertEquals(new Headers(init?.headers).get('Cache-Control'), 'no-cache');
      calls.push(pathname + (searchParams.get('cursor') ?? ''));
      const profile = pathname.endsWith('/me/posts');
      const inputPost = profile
        ? providerPost('1234567890123456')
        : providerPost('1234567890123457', { id: '1001', type: 'organization' });
      return Promise.resolve(Response.json({
        data: [{ ...inputPost, analytics: undefined }],
        next_cursor: profile ? 'more' : undefined,
      }));
    };
    const report = await fetchOwnedLinkedInMetrics(sb, 'target-workspace', now);
    assertEquals(filters, [
      ['organization_id', 'target-workspace'], ['provider', 'LINKEDIN'], ['api_version', 'v2'], ['status', 'active'],
      ['organization_id', 'target-workspace'], ['platform', 'linkedin'], ['status', 'published'],
    ]);
    assertEquals(calls, [
      '/v2/acc_workspace_account/users/me/posts',
      '/v2/acc_workspace_account/users/me/postsmore',
      '/v2/acc_workspace_account/users/1001/posts',
    ]);
    assertEquals(report.posts.map((post) => post.impressions), [null, null]);
    assertEquals(report.companyFeeds, [{ pageId: '1001', received: true }]);
    assertMatch(report.warning ?? '', /public engagement only/);

    globalThis.fetch = () => Promise.resolve(Response.json({ data: [] }));
    const empty = await fetchOwnedLinkedInMetrics(sb, 'target-workspace', now);
    assertEquals(empty.posts, []);
    assertMatch(empty.warning ?? '', /no usable post metrics/);
  } finally {
    globalThis.fetch = initialFetch;
    if (initialKey === undefined) Deno.env.delete('UNIPILE_V2_API_KEY');
    else Deno.env.set('UNIPILE_V2_API_KEY', initialKey);
  }
});
