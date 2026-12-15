import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { BlogPost } from "@/data/blogPosts/blogPosts.types";
import { fixDeadRouteLinks } from "@/lib/deadRouteLinks";
import { MERGED_INTO_GUIDES } from "@/lib/best-guides/merged";
import { sanitizeCoverImageUrl, upgradeBlogContentImages } from "@/lib/blogInlineVisuals";

/** Posts merged into a /best-* guide: they 301 there, so the blog no longer lists them. */
const isMerged = (slug: string) => Boolean(MERGED_INTO_GUIDES[`/blog/${slug}`]);

/**
 * Posts can be scheduled (published_at in the future, e.g. from Linkorva via the
 * linkorva-publish edge function). Every read shows only rows whose
 * published_at has passed; RLS enforces the same for the anon key.
 */
interface DbBlogPost {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  content: Record<string, unknown>;
  page_type: string | null;
  cluster: string | null;
  hero_image_url: string | null;
  published_at: string;
}

function cleanEmDashes(text: string): string {
  if (!text) return text;
  return text
    .replace(/&mdash;|&#8212;|&#x2014;/gi, " - ")
    .replace(/\s*—\s*/g, " - ")
    .replace(/\s{2,}/g, " ");
}

function cleanHtmlEmDashes(html: string): string {
  if (!html) return html;
  return html
    .replace(/&mdash;|&#8212;|&#x2014;/gi, " - ")
    .replace(/>([^<]*—[^<]*)</g, (_m, inner: string) =>
      `>${inner.replace(/\s*—\s*/g, " - ")}<`,
    );
}

function upgradeYearInMeta(text: string): string {
  if (!text) return text;
  return text.replace(/\b2026\b/g, "2027");
}

export function dbRowToBlogPost(row: DbBlogPost): BlogPost {
  const c = row.content as Record<string, unknown>;
  const rawToc = (c.tableOfContents as BlogPost["tableOfContents"]) ?? [];
  const rawKeywords = (c.keywords as string[]) ?? [];
  return {
    slug: row.slug,
    title: upgradeYearInMeta(cleanEmDashes(row.title)),
    description: upgradeYearInMeta(
      cleanEmDashes(row.description ?? (c.description as string) ?? ""),
    ),
    publishDate: (c.publishDate as string) ?? row.published_at.slice(0, 10),
    modifiedDate: (c.modifiedDate as string) ?? row.published_at.slice(0, 10),
    category: (c.category as string) ?? "Strategy",
    cluster: row.cluster ?? undefined,
    pageType: (row.page_type as BlogPost["pageType"]) ?? undefined,
    author: (c.author as string) ?? "Cedric Seguela",
    authorRole: (c.authorRole as string) ?? "Founder, ACA",
    wordCount: (c.wordCount as number) ?? undefined,
    readTime: (c.readTime as string) ?? "8 min read",
    keywords: rawKeywords.map(upgradeYearInMeta),
    featured: false,
    coverImage: sanitizeCoverImageUrl(row.hero_image_url),
    relatedSlugs: (c.relatedSlugs as string[]) ?? [],
    ctaText: (c.ctaText as string) ?? undefined,
    ctaHref: (c.ctaHref as string) ?? "https://www.skool.com/aca-xtreme",
    tableOfContents: rawToc.map((item) => ({
      ...item,
      title: cleanEmDashes(item.title),
    })),
    content: cleanHtmlEmDashes(
      upgradeBlogContentImages(fixDeadRouteLinks((c.content as string) ?? "")),
    ),
    previewVariant: (c.previewVariant as BlogPost["previewVariant"]) ?? undefined,
  };
}

/** Metadata-only list baked into the prerendered /blog page (no post bodies). */
function prerenderedList(): BlogPost[] | undefined {
  return (globalThis as { __ACA_DB_POSTS__?: BlogPost[] }).__ACA_DB_POSTS__;
}

export function useDbBlogPosts() {
  return useQuery({
    queryKey: ["db_blog_posts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("blog_posts")
        .select("id, slug, title, description, content, page_type, cluster, hero_image_url, published_at")
        .lte("published_at", new Date().toISOString())
        .order("published_at", { ascending: false });
      if (error) throw error;
      return (data as DbBlogPost[]).filter((row) => !isMerged(row.slug)).map(dbRowToBlogPost);
    },
    initialData: () => prerenderedList(),
    // The baked list is from the last build: refetch on load so posts whose
    // publish time has passed since then show up without a rebuild.
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * scripts/prerender.mjs bakes the post into the page (window.__ACA_DB_POST__) so
 * the client can hydrate the server-rendered article instead of blanking while
 * it fetches the same row again.
 */
function prerenderedPost(slug: string | undefined): BlogPost | undefined {
  const baked = (globalThis as { __ACA_DB_POST__?: BlogPost }).__ACA_DB_POST__;
  return slug && baked?.slug === slug ? baked : undefined;
}

export function useDbBlogPost(slug: string | undefined) {
  return useQuery({
    queryKey: ["db_blog_posts", slug],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("blog_posts")
        .select("id, slug, title, description, content, page_type, cluster, hero_image_url, published_at")
        .eq("slug", slug!)
        .lte("published_at", new Date().toISOString())
        .single();
      if (error) throw error;
      return dbRowToBlogPost(data as DbBlogPost);
    },
    enabled: !!slug,
    initialData: () => prerenderedPost(slug),
    staleTime: 5 * 60 * 1000,
  });
}
