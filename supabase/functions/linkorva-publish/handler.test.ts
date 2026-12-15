import { assert, assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  addHeadingIds,
  type BlogRow,
  dropLeadingCover,
  handleLinkorva,
  LINKORVA_PUBLIC_KEY,
  rewriteImagePaths,
} from "./handler.ts";

const NOW = Date.parse("2026-12-03T10:00:00.000Z");
const SITE = "https://www.automatedclientacquisition.com";

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const keys = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
const publicKey = ((await crypto.subtle.exportKey("jwk", keys.publicKey)) as JsonWebKey).x!;

async function signed(body: Record<string, unknown>, key = keys.privateKey) {
  const raw = JSON.stringify({ v: 1, sent_at: new Date(NOW).toISOString(), ...body });
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, key, new TextEncoder().encode(raw)));
  return new Request("https://example.com/api/linkorva", {
    method: "POST",
    body: raw,
    headers: { "Content-Type": "application/json", "X-Linkorva-Signature": b64url(sig) },
  });
}

function fakes(initial: BlogRow[] = []) {
  const rows = new Map(initial.map((r) => [r.slug, r]));
  const files = new Map<string, Uint8Array>();
  const removed: string[] = [];
  const store = {
    get: async (slug: string) => rows.get(slug) ?? null,
    upsert: async (row: BlogRow) => void rows.set(row.slug, row),
    remove: async (slug: string) => void rows.delete(slug),
  };
  const images = {
    put: async (path: string, bytes: Uint8Array) => {
      files.set(path, bytes);
      return `https://cdn.test/storage/v1/object/public/content-media/${path}`;
    },
    remove: async (paths: string[]) => {
      for (const p of paths) {
        files.delete(p);
        removed.push(p);
      }
    },
  };
  return { rows, files, removed, deps: { store, images, publicKey, now: () => NOW, siteUrl: SITE } };
}

const PNG = btoa("\x89PNG fake bytes");
const article = (slug: string, publish_at: string) => ({
  event: "article.schedule",
  slug,
  title: "Cold email in 2027",
  description: "What still works.",
  keyword: "cold email",
  lang: "en",
  markdown: "![Cover](images/" + slug + "/cover.png)\n\nIntro.\n\n## Why it works\n\n![Chart](images/" + slug + "/chart.png)",
  html: `<figure><img src="images/${slug}/cover.png" alt="Cover" loading="lazy"></figure>\n<p>Intro &amp; more words here.</p>\n<h2>Why it works</h2>\n<figure><img src="images/${slug}/chart.png" alt="Chart" loading="lazy"></figure>\n<h3>Why it works</h3>`,
  cover: `images/${slug}/cover.png`,
  images: [
    { path: `images/${slug}/cover.png`, name: "cover.png", type: "image/png", base64: PNG },
    { path: `images/${slug}/chart.png`, name: "chart.png", type: "image/png", base64: PNG },
  ],
  publish_at,
});

const call = async (req: Request, deps: Parameters<typeof handleLinkorva>[1]) => {
  const res = await handleLinkorva(req, deps);
  return { status: res.status, body: await res.json() };
};

Deno.test("the hard-coded key is ACA's Linkorva public key", () => {
  assertEquals(LINKORVA_PUBLIC_KEY, "R78bm6IgNJSsllkfY2SdFSUtK9QL_o7i0AEfZ7aN3XM");
});

Deno.test("rejects a missing or wrong signature with 401 and writes nothing", async () => {
  const f = fakes();
  const good = await signed(article("a-post", "2026-12-09T09:00:00.000Z"));
  const noSig = new Request(good.url, { method: "POST", body: await good.clone().text() });
  assertEquals((await call(noSig, f.deps)).status, 401);

  const other = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  assertEquals((await call(await signed(article("a-post", "2026-12-09T09:00:00.000Z"), other.privateKey), f.deps)).status, 401);

  // A valid signature over a different body.
  const tampered = new Request(good.url, {
    method: "POST",
    body: (await good.clone().text()).replace("Cold email", "Hot email"),
    headers: { "X-Linkorva-Signature": good.headers.get("x-linkorva-signature")! },
  });
  assertEquals((await call(tampered, f.deps)).status, 401);

  // The real ACA key does not accept our test key's signatures.
  const { publicKey: _ignored, ...withAcaKey } = f.deps;
  assertEquals((await call(await signed(article("a-post", "2026-12-09T09:00:00.000Z")), withAcaKey)).status, 401);
  assertEquals(f.rows.size, 0);
  assertEquals(f.files.size, 0);
});

Deno.test("rejects sent_at more than 10 minutes old or 5 minutes ahead", async () => {
  const f = fakes();
  const at = (ms: number) => signed({ event: "article.status", slug: "x", sent_at: new Date(NOW + ms).toISOString() });
  assertEquals((await call(await at(-11 * 60_000), f.deps)).status, 401);
  assertEquals((await call(await at(6 * 60_000), f.deps)).status, 401);
  assertEquals((await call(await signed({ event: "article.status", slug: "x", sent_at: "nope" }), f.deps)).status, 401);
  assertEquals((await call(await at(-9 * 60_000), f.deps)).status, 200);
  assertEquals((await call(await at(4 * 60_000), f.deps)).status, 200);
});

Deno.test("schedule stores a future post as scheduled, with pictures, ids and cover", async () => {
  const f = fakes();
  const { status, body } = await call(await signed(article("cold-email-2027", "2026-12-09T09:00:00.000Z")), f.deps);
  assertEquals(status, 200);
  assertEquals(body, { status: "scheduled", url: `${SITE}/blog/cold-email-2027`, publish_at: "2026-12-09T09:00:00.000Z" });

  const row = f.rows.get("cold-email-2027")!;
  assertEquals(row.published_at, "2026-12-09T09:00:00.000Z");
  assertEquals(row.primary_keyword, "cold email");
  assertEquals(row.hero_image_url, "https://cdn.test/storage/v1/object/public/content-media/linkorva/cold-email-2027/cover.png");
  const c = row.content as {
    source: string; publishDate: string; keywords: string[]; content: string;
    tableOfContents: unknown; linkorva: { images: string[] };
  };
  assertEquals(c.source, "linkorva");
  assertEquals(c.publishDate, "2026-12-09");
  assertEquals(c.keywords, ["cold email"]);
  // The cover opens the body, and the site already shows it above the article.
  assert(!c.content.includes("cover.png"));
  assert(c.content.includes('src="https://cdn.test/storage/v1/object/public/content-media/linkorva/cold-email-2027/chart.png"'));
  assert(!c.content.includes('"images/'));
  assertEquals(c.tableOfContents, [
    { id: "why-it-works", title: "Why it works", level: 2 },
    { id: "why-it-works-2", title: "Why it works", level: 3 },
  ]);
  assertMatch(c.content, /<h2 id="why-it-works">/);
  assertEquals(c.linkorva.images, ["linkorva/cold-email-2027/cover.png", "linkorva/cold-email-2027/chart.png"]);
  assertEquals([...f.files.keys()].sort(), ["linkorva/cold-email-2027/chart.png", "linkorva/cold-email-2027/cover.png"]);
});

Deno.test("schedule with a past publish_at and publish are live at once", async () => {
  const f = fakes();
  const past = await call(await signed(article("old-news", "2026-12-01T09:00:00.000Z")), f.deps);
  assertEquals(past.body.status, "live");
  const now = await call(await signed({ ...article("fresh", "2030-01-01T00:00:00.000Z"), event: "article.publish" }), f.deps);
  assertEquals(now.body, { status: "live", url: `${SITE}/blog/fresh`, publish_at: new Date(NOW).toISOString() });
  assertEquals(f.rows.get("fresh")!.published_at, new Date(NOW).toISOString());
});

Deno.test("repeating schedule replaces the post by slug and retimes it", async () => {
  const f = fakes();
  await call(await signed(article("retimed", "2026-12-09T09:00:00.000Z")), f.deps);
  const again = { ...article("retimed", "2026-12-10T14:30:00.000Z"), images: [article("retimed", "").images[0]], html: "<p>New body</p>" };
  const { body } = await call(await signed(again), f.deps);
  assertEquals(body.publish_at, "2026-12-10T14:30:00.000Z");
  assertEquals(f.rows.size, 1);
  assertEquals((f.rows.get("retimed")!.content as { content: string }).content, "<p>New body</p>");
  assertEquals(f.removed, ["linkorva/retimed/chart.png"]);
});

Deno.test("status answers missing, scheduled and live", async () => {
  const f = fakes();
  const status = async (slug: string) => (await call(await signed({ event: "article.status", slug }), f.deps)).body;
  assertEquals(await status("nothing-here"), { status: "missing", url: null, publish_at: null });
  await call(await signed(article("later", "2026-12-09T09:00:00.000Z")), f.deps);
  assertEquals(await status("later"), { status: "scheduled", url: `${SITE}/blog/later`, publish_at: "2026-12-09T09:00:00.000Z" });
  await call(await signed(article("earlier", "2026-12-02T09:00:00.000Z")), f.deps);
  assertEquals((await status("earlier")).status, "live");
});

Deno.test("unschedule deletes a scheduled post and its pictures, keeps a live one", async () => {
  const f = fakes();
  await call(await signed(article("later", "2026-12-09T09:00:00.000Z")), f.deps);
  await call(await signed(article("earlier", "2026-12-02T09:00:00.000Z")), f.deps);

  const later = await call(await signed({ event: "article.unschedule", slug: "later" }), f.deps);
  assertEquals(later.body, { status: "missing" });
  assert(!f.rows.has("later"));
  assert(![...f.files.keys()].some((p) => p.startsWith("linkorva/later/")));

  const earlier = await call(await signed({ event: "article.unschedule", slug: "earlier" }), f.deps);
  assertEquals(earlier.body.status, "live");
  assert(f.rows.has("earlier"));

  const none = await call(await signed({ event: "article.unschedule", slug: "never-was" }), f.deps);
  assertEquals(none.body, { status: "missing" });
});

Deno.test("never overwrites a post Linkorva did not publish", async () => {
  const own: BlogRow = {
    slug: "autoblog-post", title: "Autoblog", description: null, content: { content: "<p>x</p>" },
    page_type: "Spoke", cluster: null, primary_keyword: null, hero_image_url: null,
    published_at: "2026-11-01T00:00:00.000Z",
  };
  const f = fakes([own]);
  const res = await call(await signed(article("autoblog-post", "2026-12-09T09:00:00.000Z")), f.deps);
  assertEquals(res.status, 409);
  assert(res.body.error);
  assertEquals(f.rows.get("autoblog-post"), own);
  assertEquals(f.files.size, 0);
});

Deno.test("bad input is a 4xx with a message", async () => {
  const f = fakes();
  assertEquals((await call(await signed({ event: "article.status", slug: "../etc" }), f.deps)).status, 400);
  assertEquals((await call(await signed({ event: "article.delete", slug: "x" }), f.deps)).status, 400);
  assertEquals((await call(await signed({ event: "article.status", slug: "x", v: 2 }), f.deps)).status, 400);
  const tiff = article("tiff", "2026-12-09T09:00:00.000Z");
  tiff.images[1] = { ...tiff.images[1], type: "image/tiff" };
  const r = await call(await signed(tiff), f.deps);
  assertEquals(r.status, 422);
  assertMatch(r.body.error, /tiff/);
  assertEquals(f.rows.size, 0);
  assertEquals((await handleLinkorva(new Request("https://x/api/linkorva"), f.deps)).status, 405);
});

Deno.test("a database failure is a 5xx so Linkorva retries", async () => {
  const f = fakes();
  const deps = { ...f.deps, store: { ...f.deps.store, upsert: () => Promise.reject(new Error("db down")) } };
  assertEquals((await call(await signed(article("x", "2026-12-09T09:00:00.000Z")), deps)).status, 500);
});

Deno.test("html helpers", () => {
  assertEquals(addHeadingIds('<h2 id="faq">FAQ</h2><h2>FAQ</h2>').toc.map((t) => t.id), ["faq", "faq-2"]);
  assertEquals(
    rewriteImagePaths('<img src="images/s/a.png"><img src="/images/s/a.png">', new Map([["images/s/a.png", "https://c/a.png"]])),
    '<img src="https://c/a.png"><img src="https://c/a.png">',
  );
  assertEquals(dropLeadingCover('<p>x</p><figure><img src="images/s/c.png"></figure>', "images/s/c.png"), "<p>x</p>");
  assertEquals(dropLeadingCover('<figure><img src="images/s/a.png"></figure>', "images/s/c.png"), '<figure><img src="images/s/a.png"></figure>');
});
