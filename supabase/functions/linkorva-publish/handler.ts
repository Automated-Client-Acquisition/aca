// Linkorva -> ACA blog. The contract is "Your site's endpoint" in Linkorva's
// docs/publish-to-your-own-site.md (section B):
//
//   POST /api/linkorva (Vercel rewrite to this function), JSON body signed with
//   Ed25519 in X-Linkorva-Signature (base64url, over the raw body).
//   Events: article.schedule | article.publish | article.unschedule | article.status
//
// A post is a blog_posts row keyed by slug. Its published_at is Linkorva's
// publish_at, and every reader of blog_posts only shows rows whose
// published_at has passed, so a scheduled post goes live at its time with no
// computer or deploy involved. Pictures go to the public content-media bucket.
//
// Pure logic only: the database and storage are passed in, so this file is
// tested with in-memory fakes (handler.test.ts). index.ts wires Supabase.

/** ACA's Linkorva public key (Ed25519, JWK "x"). Not a secret. */
export const LINKORVA_PUBLIC_KEY = "R78bm6IgNJSsllkfY2SdFSUtK9QL_o7i0AEfZ7aN3XM";

/** Default public site; index.ts passes PUBLIC_SITE_URL. */
export const SITE_URL = "https://www.automatedclientacquisition.com";
export const STORAGE_BUCKET = "content-media";
const STORAGE_PREFIX = "linkorva";

const MAX_AGE_MS = 10 * 60_000;
const MAX_FUTURE_MS = 5 * 60_000;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Types the content-media bucket accepts for pictures. */
const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface BlogRow {
  slug: string;
  title: string;
  description: string | null;
  content: Record<string, unknown>;
  page_type: string | null;
  cluster: string | null;
  primary_keyword: string | null;
  hero_image_url: string | null;
  published_at: string;
}

/** The slice of blog_posts this endpoint needs. */
export interface BlogStore {
  get(slug: string): Promise<Pick<BlogRow, "slug" | "content" | "published_at"> | null>;
  upsert(row: BlogRow): Promise<void>;
  remove(slug: string): Promise<void>;
}

/** Public file storage. put returns the file's public URL. */
export interface ImageStore {
  put(path: string, bytes: Uint8Array, contentType: string): Promise<string>;
  remove(paths: string[]): Promise<void>;
}

export interface Deps {
  store: BlogStore;
  images: ImageStore;
  publicKey?: string;
  now?: () => number;
  /** The public site, e.g. https://www.automatedclientacquisition.com */
  siteUrl?: string;
}

interface LinkorvaImage {
  path: string;
  name?: string;
  type: string;
  base64: string;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-linkorva-signature",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

const b64urlToBytes = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Checks the signature and sent_at window; returns the parsed body or throws 401. */
export async function verifyLinkorva(
  raw: Uint8Array<ArrayBuffer>,
  signature: string | null,
  publicKey: string,
  now: number,
): Promise<Record<string, unknown>> {
  if (!signature) throw new HttpError(401, "Missing X-Linkorva-Signature");
  let ok = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "OKP", crv: "Ed25519", x: publicKey },
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    ok = await crypto.subtle.verify({ name: "Ed25519" }, key, b64urlToBytes(signature), raw);
  } catch {
    ok = false;
  }
  if (!ok) throw new HttpError(401, "Bad signature");

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new HttpError(400, "Body is not JSON");
  }
  if (!body || typeof body !== "object") throw new HttpError(400, "Body is not a JSON object");
  const sentAt = Date.parse(String(body.sent_at ?? ""));
  const age = now - sentAt;
  if (!Number.isFinite(sentAt) || age > MAX_AGE_MS || age < -MAX_FUTURE_MS) {
    throw new HttpError(401, "sent_at is missing, too old or too far in the future");
  }
  return body;
}

// ── Mapping Linkorva's post onto the site's BlogPost content ────────────────

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ");

const headingId = (text: string) =>
  text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "section";

/**
 * The site builds its table of contents from h2/h3 ids, so give each heading a
 * unique id and return the matching tableOfContents.
 */
export function addHeadingIds(html: string) {
  const used = new Set<string>();
  for (const m of html.matchAll(/\bid=["']([^"']+)["']/gi)) used.add(m[1]);
  const toc: Array<{ id: string; title: string; level: 2 | 3 }> = [];
  const out = html.replace(/<h([23])\b([^>]*)>([\s\S]*?)<\/h\1>/gi, (tag, level, attrs, inner) => {
    const title = decodeEntities(inner.replace(/<[^>]+>/g, "")).trim();
    let id = attrs.match(/\bid=["']([^"']+)["']/i)?.[1];
    if (!id) {
      const base = headingId(title);
      id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      tag = `<h${level}${attrs} id="${id}">${inner}</h${level}>`;
    }
    if (title) toc.push({ id, title, level: Number(level) as 2 | 3 });
    return tag;
  });
  return { html: out, toc };
}

export function wordCountOf(html: string) {
  const text = decodeEntities(html.replace(/<[^>]+>/g, " "));
  return text.split(/\s+/).filter(Boolean).length;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces each picture path in the article with its public URL. */
export function rewriteImagePaths(html: string, urls: Map<string, string>) {
  const paths = [...urls.keys()].sort((a, b) => b.length - a.length);
  if (!paths.length) return html;
  const re = new RegExp(`(["'(])/?(${paths.map(escapeRe).join("|")})(?=["')])`, "g");
  return html.replace(re, (_m, open, path) => `${open}${urls.get(path)}`);
}

/** The site shows the cover above the article: drop it when it also opens the body. */
export function dropLeadingCover(html: string, coverPath: string | null) {
  if (!coverPath) return html;
  const first = html.match(/<img\b[^>]*\bsrc=["']\/?([^"']+)["'][^>]*>/i);
  if (!first || first[1] !== coverPath) return html;
  const figure = new RegExp(`<figure>\\s*${escapeRe(first[0])}[\\s\\S]*?</figure>\\s*`, "i");
  return figure.test(html) ? html.replace(figure, "") : html.replace(first[0], "");
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function parseImages(raw: unknown, slug: string): Array<LinkorvaImage & { bytes: Uint8Array; storagePath: string }> {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new HttpError(400, "images must be a list");
  const seen = new Set<string>();
  return raw.map((img, i) => {
    const path = str(img?.path).replace(/^\/+/, "");
    const type = str(img?.type).toLowerCase();
    if (!path) throw new HttpError(400, `images[${i}] has no path`);
    const ext = IMAGE_TYPES[type];
    if (!ext) throw new HttpError(422, `Picture ${path} is ${type || "an unknown type"}; the site takes JPEG, PNG, WebP or GIF`);
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(String(img.base64 ?? "")), (c) => c.charCodeAt(0));
    } catch {
      throw new HttpError(400, `Picture ${path} is not valid base64`);
    }
    if (!bytes.length) throw new HttpError(400, `Picture ${path} is empty`);
    if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, `Picture ${path} is over 10 MB`);
    const file = (path.split("/").pop() || `image-${i}`).toLowerCase();
    let stem = file.replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || `image-${i}`;
    while (seen.has(stem)) stem += "-x";
    seen.add(stem);
    return { ...img, path, type, bytes, storagePath: `${STORAGE_PREFIX}/${slug}/${stem}.${ext}` };
  });
}


const isLinkorvaRow = (row: { content: Record<string, unknown> } | null) =>
  !!row && (row.content as { source?: unknown })?.source === "linkorva";

const linkorvaImages = (row: { content: Record<string, unknown> } | null): string[] => {
  const paths = (row?.content as { linkorva?: { images?: unknown } })?.linkorva?.images;
  return Array.isArray(paths) ? paths.filter((p): p is string => typeof p === "string") : [];
};

async function schedule(body: Record<string, unknown>, slug: string, deps: Required<Deps>, publishNow: boolean) {
  const nowMs = deps.now();
  const title = str(body.title);
  const html = str(body.html);
  if (!title) throw new HttpError(422, "title is required");
  if (!html) throw new HttpError(422, "html is required (the site stores the article as HTML)");
  const publishAtMs = publishNow ? nowMs : Date.parse(str(body.publish_at));
  if (!Number.isFinite(publishAtMs)) throw new HttpError(400, "publish_at is not a date");

  const existing = await deps.store.get(slug);
  if (existing && !isLinkorvaRow(existing)) {
    throw new HttpError(409, `The site already has a post at /blog/${slug} that Linkorva did not publish. Use another slug.`);
  }

  const images = parseImages(body.images, slug);
  const coverPath = str(body.cover).replace(/^\/+/, "") || null;
  if (coverPath && !images.some((i) => i.path === coverPath)) {
    throw new HttpError(422, `cover ${coverPath} is not in images`);
  }

  const urls = new Map<string, string>();
  for (const img of images) urls.set(img.path, await deps.images.put(img.storagePath, img.bytes, img.type));

  const { html: withIds, toc } = addHeadingIds(dropLeadingCover(html, coverPath));
  const article = rewriteImagePaths(withIds, urls);
  const words = wordCountOf(article);
  const description = str(body.description) || null;
  const keyword = str(body.keyword);
  const publishAt = new Date(publishAtMs).toISOString();
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const publishDay = publishAt.slice(0, 10);

  await deps.store.upsert({
    slug,
    title,
    description,
    content: {
      content: article,
      description: description ?? "",
      publishDate: publishDay,
      modifiedDate: publishDay > today ? publishDay : today,
      keywords: keyword ? [keyword] : [],
      wordCount: words,
      readTime: `${Math.max(1, Math.round(words / 230))} min read`,
      tableOfContents: toc,
      lang: str(body.lang) || "en",
      source: "linkorva",
      linkorva: { images: images.map((i) => i.storagePath), received_at: new Date(nowMs).toISOString() },
    },
    page_type: null,
    cluster: null,
    primary_keyword: keyword || null,
    hero_image_url: coverPath ? urls.get(coverPath) ?? null : null,
    published_at: publishAt,
  });

  // Pictures the previous version used and this one no longer does.
  const kept = new Set(images.map((i) => i.storagePath));
  const stale = linkorvaImages(existing).filter((p) => !kept.has(p));
  if (stale.length) await deps.images.remove(stale).catch(() => {});

  const live = publishAtMs <= nowMs;
  return { status: live ? "live" : "scheduled", url: `${deps.siteUrl}/blog/${slug}`, publish_at: publishAt };
}

export async function handleLinkorva(req: Request, deps: Deps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  const d: Required<Deps> = {
    ...deps,
    publicKey: deps.publicKey ?? LINKORVA_PUBLIC_KEY,
    now: deps.now ?? Date.now,
    siteUrl: (deps.siteUrl ?? SITE_URL).replace(/\/+$/, ""),
  };
  const postUrl = (slug: string) => `${d.siteUrl}/blog/${slug}`;
  try {
    const raw = new Uint8Array(await req.arrayBuffer());
    const body = await verifyLinkorva(raw, req.headers.get("x-linkorva-signature"), d.publicKey, d.now());
    if (body.v !== 1) throw new HttpError(400, `Unsupported version ${String(body.v)}`);
    const slug = str(body.slug);
    if (!SLUG_RE.test(slug) || slug.length > 200) throw new HttpError(400, "slug must be lowercase letters, digits and hyphens");

    switch (body.event) {
      case "article.schedule":
        return json(await schedule(body, slug, d, false));
      case "article.publish":
        return json(await schedule(body, slug, d, true));
      case "article.unschedule": {
        const row = await d.store.get(slug);
        if (!row) return json({ status: "missing" });
        if (Date.parse(row.published_at) <= d.now()) return json({ status: "live", url: postUrl(slug) });
        if (!isLinkorvaRow(row)) throw new HttpError(409, `The post at /blog/${slug} was not published by Linkorva`);
        await d.store.remove(slug);
        const paths = linkorvaImages(row);
        if (paths.length) await d.images.remove(paths).catch(() => {});
        return json({ status: "missing" });
      }
      case "article.status": {
        const row = await d.store.get(slug);
        if (!row) return json({ status: "missing", url: null, publish_at: null });
        const live = Date.parse(row.published_at) <= d.now();
        return json({
          status: live ? "live" : "scheduled",
          url: postUrl(slug),
          publish_at: new Date(row.published_at).toISOString(),
        });
      }
      default:
        throw new HttpError(400, `Unknown event ${String(body.event)}`);
    }
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error("[linkorva-publish]", err);
    return json({ error: "The site could not save the post; Linkorva will retry" }, 500);
  }
}
