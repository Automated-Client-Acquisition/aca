import { useLocation } from "react-router-dom";
import { useSEO } from "@/hooks/useSEO";
import { getPageMeta } from "@/lib/pageMeta";
import { SiteStructuredData } from "@/components/seo/SiteStructuredData";
import { SELF_HOSTED } from "@/config/site";

function Meta({ options }: { options: Parameters<typeof useSEO>[0] }) {
  return useSEO(options);
}

/**
 * Emits head tags for static routes listed in src/lib/pageMeta.ts. Mount once
 * inside the router; renders nothing for routes that manage their own head.
 * Indexable listed routes also get the site-wide Organization/WebSite data
 * (pages with MarketingFooter get it from there; Helmet drops the duplicate).
 */
export function RouteSEO() {
  const { pathname } = useLocation();
  const options = getPageMeta(pathname);
  if (!options) return null;
  return (
    <>
      <Meta options={options} />
      {!options.noindex && !SELF_HOSTED && <SiteStructuredData />}
    </>
  );
}
