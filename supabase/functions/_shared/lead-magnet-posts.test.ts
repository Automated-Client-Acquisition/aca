import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { linkedInPostUrlFromV2Id, registerLeadMagnetPost } from './lead-magnet-posts.ts';

const ACC = { id: 'acc-v2', organization_id: 'org-1' };
const POST_ID = 'WyJhY3Rpdml0eTo3NTMzMDc3OTAyNjYyMjU4Njg4Il0='; // ["activity:7533077902662258688"]

/** Just enough of supabase-js: two selects and one upsert, recorded. */
function fakeDb(campaigns: Record<string, unknown>[], auto: Record<string, unknown>[] = [], upsertError: unknown = null) {
  const upserts: Array<{ rows: Record<string, unknown>[]; opts: unknown }> = [];
  const client = {
    from: (table: string) => ({
      select: () => ({
        eq: () => Promise.resolve({ data: table === 'unipile_campaign_auto_accounts' ? auto : campaigns, error: null }),
      }),
      upsert: (rows: Record<string, unknown>[], opts: unknown) => {
        upserts.push({ rows, opts });
        return Promise.resolve({ error: upsertError });
      },
    }),
  };
  return { client, upserts };
}

Deno.test('the feed URL comes out of the v2 post id', () => {
  assertEquals(linkedInPostUrlFromV2Id(POST_ID), 'https://www.linkedin.com/feed/update/urn:li:activity:7533077902662258688/');
  assertEquals(linkedInPostUrlFromV2Id('7533077902662258688'), 'https://www.linkedin.com/feed/update/urn:li:activity:7533077902662258688/');
  assertEquals(linkedInPostUrlFromV2Id('not-an-id'), null);
});

Deno.test('one row per active campaign on the account or listing it for auto-add', async () => {
  const { client, upserts } = fakeDb([
    { id: 'clay', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true },
    { id: 'claude', account_id: 'acc-v2', status: 'paused', is_active: false, auto_add_posts: true }, // inactive: skipped
    { id: 'picked', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: false }, // hand-picked posts only: skipped
    { id: 'outbound', account_id: 'acc-old', status: 'active', is_active: true, auto_add_posts: true }, // other account, listed for auto-add
    { id: 'build', account_id: 'acc-ig', status: 'active', is_active: true, auto_add_posts: true }, // other account: skipped
  ], [{ campaign_id: 'outbound' }]);
  const n = await registerLeadMagnetPost(client, ACC, { postId: POST_ID, caption: 'REA just passed 480,000 stars', authorName: 'Cedric' },
    new Date('2026-11-30T15:00:00Z'));
  assertEquals(n, 2);
  assertEquals(upserts[0].opts, { onConflict: 'campaign_id,post_id', ignoreDuplicates: true });
  assertEquals(upserts[0].rows.map((r) => r.campaign_id), ['clay', 'outbound']);
  const row = upserts[0].rows[0];
  assertEquals(row.post_id, POST_ID);
  assertEquals(row.social_id, POST_ID);
  assertEquals(row.provider, 'LINKEDIN');
  assertEquals(row.source_account_id, 'acc-v2');
  assertEquals(row.post_url, 'https://www.linkedin.com/feed/update/urn:li:activity:7533077902662258688/');
  assertEquals(row.post_created_at, '2026-11-30T15:00:00.000Z');
  assertEquals(row.is_active, true);
});

Deno.test('no campaign, no write; a write error never throws', async () => {
  const none = fakeDb([]);
  assertEquals(await registerLeadMagnetPost(none.client, ACC, { postId: POST_ID }), 0);
  assertEquals(none.upserts.length, 0);
  const failing = fakeDb([{ id: 'clay', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true }], [], { message: 'boom' });
  assertEquals(await registerLeadMagnetPost(failing.client, ACC, { postId: POST_ID }), 0);
});

Deno.test('page-scoped campaigns watch their own page only, and unscoped ones skip a page that has its own', async () => {
  const campaigns = [
    { id: 'claude', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true, auto_add_page_ids: null },
    { id: 'clay', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true, auto_add_page_ids: [] },
    { id: 'funnel', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true, auto_add_page_ids: ['147068143'] },
    { id: 'scan', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true, auto_add_page_ids: ['147072018'] },
    { id: 'profile-only', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true, auto_add_page_ids: ['profile'] },
  ];
  const ids = async (pageId?: string | null) => {
    const { client, upserts } = fakeDb(campaigns);
    await registerLeadMagnetPost(client, ACC, { postId: POST_ID, pageId });
    return upserts[0]?.rows.map((r) => r.campaign_id) ?? [];
  };
  // The Funnel Farming page has its own campaign: only that one watches it.
  assertEquals(await ids('147068143'), ['funnel']);
  // A page nobody claimed (the ACA page) is not watched: unscoped campaigns watch the member's feed only.
  assertEquals(await ids('433510293'), []);
  assertEquals(await upsertedPageId(campaigns, '147068143'), '147068143');
  // The member's own feed is claimed by 'profile-only', so the unscoped ones step aside there too.
  assertEquals(await ids(null), ['profile-only']);
  assertEquals(await ids(undefined), ['profile-only']);
});

function upsertedPageId(campaigns: unknown[], pageId: string): Promise<unknown> {
  const { client, upserts } = fakeDb(campaigns as never);
  return registerLeadMagnetPost(client, ACC, { postId: POST_ID, pageId }).then(() => upserts[0]?.rows[0]?.linkedin_page_id ?? null);
}

Deno.test('unscoped campaigns watch the member feed when nobody claims it', async () => {
  const campaigns = [
    { id: 'claude', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true, auto_add_page_ids: null },
    { id: 'funnel', account_id: 'acc-v2', status: 'active', is_active: true, auto_add_posts: true, auto_add_page_ids: ['147068143'] },
  ];
  const { client, upserts } = fakeDb(campaigns);
  await registerLeadMagnetPost(client, ACC, { postId: POST_ID, pageId: null });
  assertEquals(upserts[0].rows.map((r) => r.campaign_id), ['claude']);
  assertEquals(upserts[0].rows[0].linkedin_page_id, null);
});
