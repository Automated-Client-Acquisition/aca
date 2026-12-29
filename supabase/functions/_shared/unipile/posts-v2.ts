/**
 * Native LinkedIn publishing on Unipile v2, for unipile_accounts rows with api_version = 'v2'
 * (the v1 path is publishLinkedInPost in ../linkedin-publishing.ts, on the SDK).
 *
 * POST /v2/{account_id}/posts            { text, attachments?, post_as? }  (v1 as_organization → post_as)
 * POST /v2/{account_id}/posts/{id}/comments { text, comment_as? }          (the first comment)
 * GET  /v2/{account_id}/linkedin/company/pages                              (pages the member manages)
 *
 * v2 takes attachments either as base64 JSON objects { filename, content_type, content } or as
 * multipart/form-data. Unipile rejects large JSON bodies ("The body of the request exceeded the
 * allowed size limit. Use multipart body"). On 2026-11-26 the cut-off sat at a 1 MiB JSON body:
 * a 784 KB GIF posted and a 786 KB one failed (base64 adds a third). So when the JSON body would
 * pass JSON_BODY_BUDGET_BYTES the post goes out as multipart instead:
 * text and post_as as plain fields, files as attachments[0], attachments[1], ... (the field naming
 * of Unipile's documented multipart example, api-usage "Sending Files"). Smaller media keeps the
 * JSON path that is known to work.
 *
 * @see docs/planning/unipile-v2-reference.md §3.5 (posts, comments), §1.11 (attachments)
 */
import { Buffer } from 'node:buffer';
import { accountPath, type UnipileV2Client } from './v2-client.ts';
import { carouselPdf, documentFilename, postsAsDocument } from '../linkedin-document.ts';
import {
  downloadLinkedInMedia,
  LinkedInPublishValidationError,
  type LinkedInPublishContent,
  type LinkedInPublishResult,
} from '../linkedin-publishing.ts';

/** Combined media per post on v2. */
export const V2_MAX_MEDIA_BYTES = 50 * 1024 * 1024;
/** Unipile caps JSON bodies at 1 MiB; above this estimated body size the post goes out as multipart. */
export const JSON_BODY_BUDGET_BYTES = 900 * 1024;

/** Base64 media plus the caption, the bulk of a JSON post body. */
export function estimatedJsonBodyBytes(mediaBytes: number, caption: string): number {
  return Math.ceil(mediaBytes / 3) * 4 + new TextEncoder().encode(caption).byteLength;
}

export interface V2CompanyPage {
  id: string;
  name: string;
  avatar_url?: string;
}

type V2Client = Pick<UnipileV2Client, 'get' | 'post'>;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function str(value: unknown): string | undefined {
  if (typeof value === 'string' && value) return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

/**
 * Fetches company page logos (GET /linkedin/company/{id}) for pages missing one, three at a time.
 * Logos already present in `knownLogos` skip the network call; failed lookups leave that page without one.
 */
export async function fillPageLogosV2(
  client: V2Client,
  accountId: string,
  listed: V2CompanyPage[],
  knownLogos?: Record<string, string>,
): Promise<V2CompanyPage[]> {
  const pages = listed.map((p) => (!p.avatar_url && knownLogos?.[p.id] ? { ...p, avatar_url: knownLogos[p.id] } : p));
  if (pages.every((p) => p.avatar_url)) return pages;
  const logoOf = async (id: string): Promise<string | undefined> => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const profile = record(await client.get<unknown>(accountPath(accountId, `/linkedin/company/${encodeURIComponent(id)}`)));
        return str(profile.public_picture_url) ?? str(profile.logo) ?? str(profile.picture_url);
      } catch {
        if (attempt === 0) await new Promise((r) => setTimeout(r, 700));
      }
    }
    return undefined;
  };
  // Three at a time: nine pages fired at once got most lookups rejected.
  const out = [...pages];
  for (let i = 0; i < out.length; i += 3) {
    await Promise.all(out.slice(i, i + 3).map(async (p, k) => {
      if (p.avatar_url) return;
      const logo = await logoOf(p.id);
      if (logo) out[i + k] = { ...p, avatar_url: logo };
    }));
  }
  return out;
}

/**
 * Company pages the account's member administers. Ids are LinkedIn's numeric organization ids.
 * The pages list carries no picture, so `withLogos` reads each page's company profile
 * (GET /linkedin/company/{id}, `public_picture_url`) in parallel; a failed lookup just leaves that page without one.
 */
export async function listCompanyPagesV2(
  client: V2Client, accountId: string, opts: { withLogos?: boolean; knownLogos?: Record<string, string> } = {},
): Promise<V2CompanyPage[]> {
  const listed = await listCompanyPagesRaw(client, accountId);
  if (!opts.withLogos) return listed;
  return fillPageLogosV2(client, accountId, listed, opts.knownLogos);
}

async function listCompanyPagesRaw(client: V2Client, accountId: string): Promise<V2CompanyPage[]> {
  const res = await client.get<unknown>(accountPath(accountId, '/linkedin/company/pages'), { noCache: true });
  const body = record(res);
  const items = Array.isArray(res) ? res : Array.isArray(body.items) ? body.items : Array.isArray(body.data) ? body.data : [];
  const pages = new Map<string, V2CompanyPage>();
  for (const raw of items) {
    const page = record(raw);
    const id = str(page.id) ?? str(page.organization_id) ?? str(page.company_id);
    const name = str(page.name) ?? str(page.display_name);
    if (!id || !/^\d+$/.test(id) || !name) continue;
    const avatar = str(page.logo) ?? str(page.profile_picture_url) ?? str(page.picture_url);
    pages.set(id, { id, name, ...(avatar ? { avatar_url: avatar } : {}) });
  }
  return [...pages.values()];
}

/** Fresh check so a cached page choice can't post after the member lost admin rights. */
export async function assertCompanyPageAccessV2(client: V2Client, accountId: string, organizationId: string): Promise<void> {
  if (!/^\d+$/.test(organizationId)) throw new LinkedInPublishValidationError('Invalid LinkedIn company page ID');
  const pages = await listCompanyPagesV2(client, accountId);
  if (!pages.some((p) => p.id === organizationId)) {
    throw new LinkedInPublishValidationError('This LinkedIn account no longer manages the selected company page');
  }
}

/**
 * Publishes a post as the member or one of their company pages. `onPublished` runs right after the
 * post exists (it records the publication), before the optional first comment, so a failed comment
 * can never make the caller retry and double-post.
 */
export async function publishLinkedInPostV2(
  client: V2Client,
  accountId: string,
  organizationId: string | undefined,
  content: LinkedInPublishContent,
  onPublished: (result: LinkedInPublishResult) => Promise<void>,
  download = downloadLinkedInMedia,
): Promise<LinkedInPublishResult> {
  const files: Array<{ filename: string; content_type: string; bytes: Buffer }> = [];
  let totalBytes = 0;
  const tooLarge = () => new LinkedInPublishValidationError('Media is too large for one LinkedIn post (50 MB)');
  const add = async (url: string, kind: 'image' | 'video') => {
    const [filename, bytes] = await download(url, kind);
    totalBytes += bytes.byteLength;
    if (totalBytes > V2_MAX_MEDIA_BYTES) throw tooLarge();
    const ext = filename.split('.').pop() || (kind === 'image' ? 'jpg' : 'mp4');
    files.push({ filename, content_type: `${kind}/${ext === 'jpg' ? 'jpeg' : ext}`, bytes });
  };
  for (const url of content.images || []) await add(url, 'image');
  if (content.videoUrl) await add(content.videoUrl, 'video');
  // Several pictures go out as one swipeable document, as they did through GHL (LinkedIn takes
  // several images or ONE file of another type). A slide that isn't PNG or JPEG keeps the pictures.
  if (postsAsDocument(content)) {
    const pdf = await carouselPdf(files.map((f) => f.bytes), content.documentTitle);
    if (pdf && pdf.byteLength > V2_MAX_MEDIA_BYTES) throw tooLarge();
    if (pdf) files.splice(0, files.length, { filename: documentFilename(content.documentTitle), content_type: 'application/pdf', bytes: Buffer.from(pdf) });
  }
  const mediaBytes = files.reduce((sum, f) => sum + f.bytes.byteLength, 0);
  let request: { body: unknown } | { form: FormData };
  if (estimatedJsonBodyBytes(mediaBytes, content.caption) > JSON_BODY_BUDGET_BYTES) {
    const form = new FormData();
    form.append('text', content.caption);
    if (organizationId) form.append('post_as', organizationId);
    files.forEach((f, i) => form.append(`attachments[${i}]`, new Blob([new Uint8Array(f.bytes)], { type: f.content_type }), f.filename));
    request = { form };
  } else {
    const attachments = files.map((f) => ({ filename: f.filename, content_type: f.content_type, content: f.bytes.toString('base64') }));
    request = {
      body: {
        text: content.caption,
        ...(attachments.length ? { attachments } : {}),
        ...(organizationId ? { post_as: organizationId } : {}),
      },
    };
  }
  files.length = 0; // the raw bytes now live in the request

  const created = record(await client.post<unknown>(accountPath(accountId, '/posts'), request));
  const result: LinkedInPublishResult = {};
  const postId = str(created.id) ?? str(created.post_id);
  if (postId) result.post_id = postId;
  const url = str(created.share_url) ?? str(created.url);
  if (url) result.post_url = url;

  const warnings: string[] = [];
  try { await onPublished(result); } catch { warnings.push('Post published, but ACA could not save its publication record.'); }
  if (content.followUpComment) {
    if (!postId) warnings.push('Post published, but its id was unavailable; add the first comment manually.');
    else {
      try {
        await client.post(accountPath(accountId, `/posts/${encodeURIComponent(postId)}/comments`), {
          body: { text: content.followUpComment, ...(organizationId ? { comment_as: organizationId } : {}) },
        });
      } catch { warnings.push('Post published, but the first comment failed; add it manually.'); }
    }
  }
  if (warnings.length) result.warning = warnings.join(' ');
  return result;
}
