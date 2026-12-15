import deadRoutes from "@/data/deadRoutes.json";
import { MERGED_INTO_GUIDES } from "@/lib/best-guides/merged";

const MAP = deadRoutes as Record<string, string>;
const LINK = /(href=\\?["'])((?:https:\/\/www\.automatedclientacquisition\.com)?)(\/(?:solutions|product|docs|contact|customers|templates)(?:\/[a-z0-9/-]*)?)(\\?["'#?])/g;

function target(path: string): string | undefined {
  const p = path.replace(/\/+$/, "");
  if (MAP[p]) return MAP[p];
  if (p.startsWith("/solutions") || p.startsWith("/product")) return "/pricing";
  if (p.startsWith("/docs")) return "/developers";
  return undefined;
}

/**
 * Old content (notably posts stored in the blog_posts table) links to routes that
 * never had a page. vercel.json redirects them, but pointing links straight at the
 * live page saves crawlers and readers a hop. Same map as the redirects.
 */
export function fixDeadRouteLinks(html: string): string {
  const repaired = html.replace(LINK, (whole, open, host, path, close) => {
    const to = target(path);
    return to ? `${open}${host}${to}${close}` : whole;
  });
  // Older database articles use root comparison aliases and merged guide URLs.
  // Repair rendered links too, so existing content does not require a DB rewrite.
  const blogAliases: Record<string, string> = {
    "/blog/cold-email-open-rate-benchmarks": "/blog/cold-email-open-rate",
    "/blog/best-linkedin-automation-tools-compared": "/blog/best-linkedin-automation-tools-2026",
    ...MERGED_INTO_GUIDES,
    ...Object.fromEntries(["apollo", "clay", "expandi", "heyreach", "instantly", "lemlist", "smartlead", "taplio"]
      .map((slug) => [`/aca-vs-${slug}`, `/blog/aca-vs-${slug}`])),
  };
  return repaired.replace(/(href=\\?["'])((?:https:\/\/www\.automatedclientacquisition\.com)?)(\/[^"'#?\s\\]+)(\\?["'#?])/g,
    (whole, open, host, path, close) => blogAliases[path] ? `${open}${host}${blogAliases[path]}${close}` : whole);
}
