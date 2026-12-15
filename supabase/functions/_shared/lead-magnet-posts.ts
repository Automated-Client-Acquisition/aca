/**
 * Registers a LinkedIn post ACA just published so the org's lead magnet campaigns watch its comments.
 *
 * Unipile v2 rate-limits each account per route, so listing every account's and page's posts to
 * discover new ones would spend the budget the comment reads need. The publisher knows the post id
 * the moment it exists (and that id is the one v2's comment routes accept), so posts are registered
 * here instead: one `unipile_monitored_posts` row per active campaign on the publishing account,
 * for the member profile and every company page alike. unipile-poll-comments takes it from there.
 */

// deno-lint-ignore no-explicit-any
type Db = any;

export interface LeadMagnetPublishingAccount {
  id: string;
  organization_id: string;
}

export interface PublishedPost {
  postId: string;
  /** The company page it went out on (LinkedIn organization id); null or missing for the member's own feed. */
  pageId?: string | null;
  postUrl?: string | null;
  caption?: string | null;
  authorName?: string | null;
}

/**
 * LinkedIn feed URL for a v2 post id. v2 ids are base64 of a JSON array such as
 * `["activity:7533077902662258688"]`; anything else returns null.
 */
export function linkedInPostUrlFromV2Id(postId: string): string | null {
  try {
    const decoded = JSON.parse(atob(postId));
    const urn = Array.isArray(decoded) ? decoded.find((v) => typeof v === 'string' && /^(activity|ugcPost|share):\d+$/.test(v)) : null;
    return urn ? `https://www.linkedin.com/feed/update/urn:li:${urn}/` : null;
  } catch {
    return /^\d+$/.test(postId) ? `https://www.linkedin.com/feed/update/urn:li:activity:${postId}/` : null;
  }
}

type CampaignRow = {
  id: string;
  account_id: string;
  status: string | null;
  is_active: boolean | null;
  auto_add_posts: boolean | null;
  auto_add_page_ids: string[] | null;
};

/** Where a post went out, in auto_add_page_ids' words: the page's organization id, or 'profile'. */
const placeOf = (pageId: string | null | undefined) => (pageId ? String(pageId) : 'profile');

/**
 * Active campaigns that auto-add new posts (`auto_add_posts`) from this account: their own account,
 * or one listed in unipile_campaign_auto_accounts. Campaigns that only watch hand-picked posts are left alone.
 *
 * Page scope (`auto_add_page_ids`): one LinkedIn account publishes to the member's feed and to every
 * page it manages, and keywords match as plain substrings, so a brand page's campaign (FUNNEL on the
 * Funnel Farming page) would otherwise fire on "funnel" in any comment on any of them. A campaign with
 * page ids only watches posts on those places ('profile' = the member's own feed). A place that has
 * campaigns of its own is watched by those only: unscoped campaigns skip it, so a "Claude" comment on
 * a brand page does not trigger the profile's CLAUDE campaign.
 *
 * Unscoped campaigns watch the member's own feed only (since 2026-12-03): every watched place costs
 * a Unipile counter check, and comment reads are capped per account (about 100 a day), so pages are
 * watched only by campaigns that name them.
 */
async function campaignIdsFor(supabase: Db, account: LeadMagnetPublishingAccount, pageId?: string | null): Promise<string[]> {
  const { data: auto } = await supabase.from('unipile_campaign_auto_accounts').select('campaign_id').eq('account_id', account.id);
  const autoIds = (auto ?? []).map((r: { campaign_id: string }) => r.campaign_id);
  const { data: campaigns } = await supabase
    .from('unipile_campaigns')
    .select('id, account_id, status, is_active, auto_add_posts, auto_add_page_ids')
    .eq('organization_id', account.organization_id);
  const eligible = ((campaigns ?? []) as CampaignRow[]).filter((c) =>
    (c.status === 'active' || c.is_active === true) && c.auto_add_posts === true
    && (c.account_id === account.id || autoIds.includes(c.id)));
  const place = placeOf(pageId);
  const scoped = (c: CampaignRow) => Array.isArray(c.auto_add_page_ids) && c.auto_add_page_ids.length > 0;
  const claimed = eligible.some((c) => scoped(c) && c.auto_add_page_ids!.map(String).includes(place));
  return eligible
    .filter((c) => (scoped(c) ? c.auto_add_page_ids!.map(String).includes(place) : place === 'profile' && !claimed))
    .map((c) => c.id);
}

/**
 * Best effort: logs and returns the number of rows registered, never throws (a publish must not fail
 * or be retried because of this). Re-registering the same post is a no-op.
 */
export async function registerLeadMagnetPost(
  supabase: Db,
  account: LeadMagnetPublishingAccount,
  post: PublishedPost,
  now = new Date(),
): Promise<number> {
  try {
    const campaignIds = await campaignIdsFor(supabase, account, post.pageId);
    if (!campaignIds.length) return 0;
    const rows = campaignIds.map((campaignId) => ({
      campaign_id: campaignId,
      organization_id: account.organization_id,
      provider: 'LINKEDIN',
      post_id: post.postId,
      social_id: post.postId,
      post_url: post.postUrl || linkedInPostUrlFromV2Id(post.postId),
      post_content: post.caption ? post.caption.slice(0, 5000) : null,
      post_author_name: post.authorName ?? null,
      linkedin_page_id: post.pageId ? String(post.pageId) : null,
      post_created_at: now.toISOString(),
      source_account_id: account.id,
      is_active: true,
    }));
    const { error } = await supabase.from('unipile_monitored_posts')
      .upsert(rows, { onConflict: 'campaign_id,post_id', ignoreDuplicates: true });
    if (error) {
      console.error(`[lead-magnet-posts] Could not register post ${post.postId}: ${error.message}`);
      return 0;
    }
    console.log(`[lead-magnet-posts] Post ${post.postId} watched by ${rows.length} lead magnet campaign(s)`);
    return rows.length;
  } catch (error) {
    console.error(`[lead-magnet-posts] Could not register post ${post.postId}:`, error instanceof Error ? error.message : error);
    return 0;
  }
}
