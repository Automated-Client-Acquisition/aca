/**
 * Data providers ACA can use (find, enrich, verify, signals), for the UI.
 *
 * Mirrors supabase/functions/_shared/data-providers/registry.ts. Every screen that lists providers
 * (Tables enrichment panel, Find emails, list processing, enrichment settings, workflows) reads this
 * file instead of keeping its own list. Keep the two in step.
 */

export type DataProviderId = "quickenrich" | "getleads" | "blitzapi" | "prospeo" | "moltsets" | "hunter" | "apollo";

export type DataCapability =
  | "search_people"
  | "search_companies"
  | "search_places"
  | "people_at_company"
  | "email"
  | "phone"
  | "person"
  | "company"
  | "verify_email"
  | "signal_hiring"
  | "signal_technology"
  | "signal_funding";

export interface DataProviderMeta {
  id: DataProviderId;
  label: string;
  domain: string;
  /** One-letter badge colour for grid cells. */
  badge: { letter: string; cls: string };
  capabilities: DataCapability[];
  billing: string;
  /** What a lookup needs, shown when a row is skipped. */
  needs: string;
}

export const DATA_PROVIDERS: Record<DataProviderId, DataProviderMeta> = {
  quickenrich: {
    id: "quickenrich", label: "QuickEnrich", domain: "quickenrich.io",
    badge: { letter: "Q", cls: "bg-violet-600 text-white" },
    capabilities: ["search_people", "search_companies", "people_at_company", "email", "phone", "signal_hiring", "signal_technology", "signal_funding"],
    billing: "People search is free; 1 credit per company found and per email or phone found.",
    needs: "A LinkedIn URL, or a name and a company website",
  },
  getleads: {
    id: "getleads", label: "GetLeads", domain: "getleads.io",
    badge: { letter: "G", cls: "bg-teal-600 text-white" },
    capabilities: ["search_people", "search_companies", "search_places", "people_at_company", "email", "phone", "person", "company", "verify_email", "signal_hiring", "signal_technology", "signal_funding"],
    billing: "1 credit per record returned; counts are free; email checks $0.0005 each.",
    needs: "A LinkedIn URL, an email, or a name and a company",
  },
  blitzapi: {
    id: "blitzapi", label: "BlitzAPI", domain: "blitz-api.ai",
    badge: { letter: "B", cls: "bg-fuchsia-600 text-white" },
    capabilities: ["search_people", "search_companies", "people_at_company", "email", "phone", "person", "company", "signal_hiring"],
    billing: "1 record per result; lookups that find nothing are free.",
    needs: "A LinkedIn URL, or a name and a company",
  },
  prospeo: {
    id: "prospeo", label: "Prospeo", domain: "prospeo.io",
    badge: { letter: "P", cls: "bg-sky-600 text-white" },
    capabilities: ["email", "verify_email"],
    billing: "1 credit per email found.",
    needs: "A LinkedIn URL, or a name and a company website",
  },
  moltsets: {
    id: "moltsets", label: "MoltSets", domain: "moltsets.com",
    badge: { letter: "M", cls: "bg-emerald-600 text-white" },
    capabilities: ["search_people", "search_companies", "email"],
    billing: "1 record per lookup that finds data; search has its own quota.",
    needs: "A personal LinkedIn URL",
  },
  hunter: {
    id: "hunter", label: "Hunter", domain: "hunter.io",
    badge: { letter: "H", cls: "bg-orange-500 text-white" },
    capabilities: ["email"],
    billing: "1 credit per email found.",
    needs: "A name and a company domain",
  },
  apollo: {
    id: "apollo", label: "Apollo", domain: "apollo.io",
    badge: { letter: "A", cls: "bg-amber-400 text-black" },
    capabilities: ["email", "phone", "person"],
    billing: "1 credit per enrichment.",
    needs: "A LinkedIn URL, an email, or a name and a company",
  },
};

/** Default waterfall order: cheapest and most accurate first. Providers without a key are skipped. */
export const DEFAULT_WATERFALL_ORDER: DataProviderId[] = ["quickenrich", "getleads", "blitzapi", "prospeo", "moltsets", "hunter", "apollo"];

export const DATA_PROVIDER_IDS = DEFAULT_WATERFALL_ORDER;

export function providersWith(capability: DataCapability): DataProviderId[] {
  return DEFAULT_WATERFALL_ORDER.filter((id) => DATA_PROVIDERS[id].capabilities.includes(capability));
}

export function providerLabel(id: string): string {
  return DATA_PROVIDERS[id as DataProviderId]?.label ?? id;
}

export function providerDomain(id: string): string | undefined {
  return DATA_PROVIDERS[id as DataProviderId]?.domain;
}

export const PROVIDER_LABELS: Record<string, string> = Object.fromEntries(
  Object.values(DATA_PROVIDERS).map((p) => [p.id, p.label]),
);

export const PROVIDER_DOMAINS: Record<string, string> = Object.fromEntries(
  Object.values(DATA_PROVIDERS).map((p) => [p.id, p.domain]),
);

/**
 * What a search provider does with a Signals or location filter, when it isn't the full filter.
 * Mirrors the translators in supabase/functions/_shared/data-providers/search.ts: null means the
 * provider applies it as QuickEnrich does; otherwise a short note for the filter panel. A filter a
 * provider can't apply still blocks the build, so the note says why before the user hits it.
 */
export function searchFilterNote(provider: string | null | undefined, kind: "people" | "companies", key: string): string | null {
  if (provider === "getleads") {
    if (key === "technology") return "GetLeads matches included tools only; excluding one isn't possible.";
    if (key === "hiring_for") return "GetLeads search can't filter on job posts.";
    if (key === "press") return "GetLeads search has no news filter.";
    if (key === "region_code" && kind === "companies") return "GetLeads can't filter companies by state.";
  }
  if (provider === "blitzapi") {
    if (key === "technology") return "BlitzAPI has no tech-stack filter.";
    if (key === "hiring_for") return kind === "companies"
      ? "Job posts in the last 90 days. Revenue and company name can't be combined with it on BlitzAPI."
      : "BlitzAPI finds hiring companies only. Search companies, then find people at them.";
    if (key === "press") return "BlitzAPI only knows funding: companies funded since January of last year. Funding data is sparse for many private companies, so expect fewer results.";
    if (key === "region_code" && kind === "people") return "BlitzAPI filters on the company's HQ state.";
  }
  return null;
}
