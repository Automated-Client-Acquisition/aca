/**
 * Sender (unipile_accounts) profile photos.
 *
 * LinkedIn serves profile photos from signed CDN links (media.licdn.com ...?e=<expiry>&t=...)
 * that stop working after a few weeks. Sender rows only fetch their photo when the account
 * is connected, so storing that link as-is leaves every sender showing initials once it
 * expires. Copy the image into our public `avatars` bucket instead and store that URL.
 *
 * One file per account (`senders/<orgId>/<unipileAccountId>.<ext>`), overwritten in place on
 * refresh, so nothing here ever deletes other files in the bucket. The `?v=` suffix busts
 * browser caches after an overwrite.
 */

// deno-lint-ignore no-explicit-any
type SupabaseLike = any;

const BUCKET = 'avatars';
const FOLDER = 'senders';
const FETCH_TIMEOUT_MS = 10_000;
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Pull a profile photo URL out of a Unipile v1 profile response. */
export function pickProfilePictureUrl(profile: Record<string, unknown> | null | undefined): string | null {
  const url = profile?.profile_picture_url_large ||
    profile?.profile_picture_url ||
    profile?.avatar_url ||
    profile?.picture_url ||
    profile?.image_url ||
    null;
  return typeof url === 'string' && url ? url : null;
}

/** True when the URL already points at our own copy, so there is nothing to persist. */
export function isStoredSenderAvatar(url: string | null | undefined): boolean {
  return !!url && url.includes(`/storage/v1/object/public/${BUCKET}/${FOLDER}/`);
}

/**
 * True for a signed CDN link whose expiry has passed: LinkedIn's `e=<unix seconds>` or
 * Instagram/Facebook's `oe=<hex unix seconds>`.
 */
export function isExpiredSignedAvatar(url: string | null | undefined, now = Date.now()): boolean {
  if (!url) return false;
  let expiresAt: number | null = null;
  if (url.includes('licdn.com')) {
    const match = url.match(/[?&]e=(\d+)/);
    if (match) expiresAt = Number(match[1]);
  } else if (url.includes('cdninstagram.com') || url.includes('fbcdn.net')) {
    const match = url.match(/[?&]oe=([0-9A-Fa-f]+)/);
    if (match) expiresAt = parseInt(match[1], 16);
  }
  return expiresAt !== null && expiresAt * 1000 <= now;
}

/**
 * Copy a sender's photo into storage and return the permanent public URL.
 * Falls back to the source URL when the copy fails, so a connect never loses a photo it
 * could have shown (the source keeps working until it expires). Returns null for no source.
 */
export async function persistSenderAvatar(
  supabase: SupabaseLike,
  organizationId: string,
  unipileAccountId: string,
  sourceUrl: string | null | undefined,
): Promise<string | null> {
  if (!sourceUrl) return null;
  if (isStoredSenderAvatar(sourceUrl)) return sourceUrl;

  try {
    const res = await fetch(sourceUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) {
      console.warn(`[sender-avatar] download ${res.status} for ${unipileAccountId}`);
      return sourceUrl;
    }
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const ext = EXTENSIONS[contentType];
    if (!ext) {
      console.warn(`[sender-avatar] unsupported content-type '${contentType}' for ${unipileAccountId}`);
      return sourceUrl;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const safeId = unipileAccountId.replace(/[^A-Za-z0-9_-]/g, '_');
    const path = `${FOLDER}/${organizationId}/${safeId}.${ext}`;

    const { error } = await supabase.storage.from(BUCKET).upload(path, bytes, {
      contentType,
      upsert: true,
      cacheControl: '86400',
    });
    if (error) {
      console.warn(`[sender-avatar] upload failed for ${unipileAccountId}:`, error.message ?? error);
      return sourceUrl;
    }
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return `${data.publicUrl}?v=${Date.now()}`;
  } catch (error) {
    console.warn(`[sender-avatar] persist failed for ${unipileAccountId}:`, error instanceof Error ? error.message : error);
    return sourceUrl;
  }
}
