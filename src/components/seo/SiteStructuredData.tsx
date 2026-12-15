import { StructuredData } from "@/components/seo/StructuredData";

/**
 * The company and the website, on every marketing page (mounted from
 * MarketingFooter, never in the logged-in app). Same @id on every page, so
 * search and AI answer engines see one consistent ACA entity.
 */
export function SiteStructuredData() {
  return (
    <>
      <StructuredData type="Organization" />
      <StructuredData type="WebSite" />
    </>
  );
}

/** ACA the product, with its public prices. Used on the homepage and the buyer's guides. */
export const ACA_SOFTWARE_DESCRIPTION =
  "Cold email, LinkedIn outreach, buying signals, one inbox and AI content in one workspace. $67 a month hosted with unlimited seats, or $0 to self-host. Bring your own AI and provider keys; ACA adds no markup.";

export function AcaSoftwareStructuredData() {
  return (
    <StructuredData
      type="SoftwareApplication"
      name="ACA"
      description={ACA_SOFTWARE_DESCRIPTION}
      offers={[
        { name: "Operator (monthly)", price: "67", description: "$67 billed monthly, unlimited seats; provider usage extra." },
        { name: "Operator (annual)", price: "490", description: "$490 billed yearly, unlimited seats; provider usage extra." },
        { name: "Self-hosted", price: "0", description: "Run the public source code on your own servers." },
      ]}
    />
  );
}
