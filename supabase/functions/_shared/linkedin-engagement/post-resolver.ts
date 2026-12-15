/**
 * LinkedIn post URL parsing.
 *
 * Engagement on a post (reactors, commenters) is scraped with Apify, see
 * ./apify-engagement.ts. The Unipile social_id resolver that used to live here
 * was removed when scraping moved off Unipile (2026-11-13).
 */

/**
 * Extract post activity ID and author username from a LinkedIn URL
 */
export function extractPostInfo(url: string): { activityId: string | null; username: string | null } {
  let activityId: string | null = null;
  let username: string | null = null;

  // Format: https://www.linkedin.com/posts/username_activity-7123456789012345678-abcd
  const postsMatch = url.match(/linkedin\.com\/posts\/([^_\/]+)_.*activity-(\d+)/i);
  if (postsMatch) {
    username = postsMatch[1];
    activityId = postsMatch[2];
    return { activityId, username };
  }

  // Just activity ID
  const activityMatch = url.match(/activity-(\d+)/i);
  if (activityMatch) activityId = activityMatch[1];

  // Format: https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678
  const urnMatch = url.match(/urn:li:(activity|share):(\d+)/i);
  if (urnMatch) activityId = urnMatch[2];

  return { activityId, username };
}
