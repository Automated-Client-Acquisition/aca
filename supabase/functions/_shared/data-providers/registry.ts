/**
 * One registry of the data providers ACA can use, and what each can do.
 *
 * Every surface that finds, enriches, verifies or signals on data (Tables, Audiences, list
 * processing, enrich-contact, the enrichment queue, workflows, MCP, CLI) reads this list instead of
 * keeping its own. Adding a provider = an adapter + one entry here.
 *
 * Capabilities list what ACA has wired for that provider, not everything its API offers.
 *
 * Mirrored for the UI in src/lib/data-providers.ts (labels, logos, capabilities). Keep them in step.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import type { EnrichmentAdapter, EnrichmentProvider } from '../enrichment/index.ts';
import { ApolloAdapter } from '../enrichment/apollo.ts';
import { HunterAdapter } from '../enrichment/hunter.ts';
import { ProspeoAdapter } from '../enrichment/prospeo.ts';
import { MoltsetsAdapter } from '../enrichment/moltsets.ts';
import { QuickenrichAdapter } from '../enrichment/quickenrich.ts';
import { BlitzapiAdapter } from '../enrichment/blitzapi.ts';
import { GetleadsAdapter } from '../enrichment/getleads.ts';

export type DataCapability =
  | 'search_people'      // find people by filters (a table source)
  | 'search_companies'   // find companies by filters (a table source)
  | 'search_places'      // find local businesses (Google Maps)
  | 'people_at_company'  // people at a given company domain / LinkedIn page
  | 'email'              // find a work email for a person
  | 'phone'              // find a phone for a person
  | 'person'             // enrich a person (title, company, location…)
  | 'company'            // enrich a company (size, industry, domain…)
  | 'verify_email'       // check an email is deliverable
  | 'signal_hiring'      // which companies are hiring for a role
  | 'signal_technology'  // which companies use a technology
  | 'signal_funding'     // funding / M&A / press news
  ;

export interface DataProviderInfo {
  id: EnrichmentProvider;
  label: string;
  domain: string;
  capabilities: DataCapability[];
  /** How a call is billed, in the provider's own words, for cost previews. */
  billing: string;
  /**
   * Whether a table may page through this provider's search in bulk. MoltSets' search quota locks
   * the account for days once spent, so it is preview-only.
   */
  bulkSearch: boolean;
  /** Free count before spending (shown as "N matches" before Build). */
  freeCount: boolean;
  enrichment?: () => EnrichmentAdapter;
}

export const DATA_PROVIDERS: Record<string, DataProviderInfo> = {
  quickenrich: {
    id: 'quickenrich', label: 'QuickEnrich', domain: 'quickenrich.io',
    capabilities: ['search_people', 'search_companies', 'people_at_company', 'email', 'phone', 'signal_hiring', 'signal_technology', 'signal_funding'],
    billing: 'People search is free; 1 credit per company found and per email or phone found.',
    bulkSearch: true, freeCount: true,
    enrichment: () => new QuickenrichAdapter(),
  },
  blitzapi: {
    id: 'blitzapi', label: 'BlitzAPI', domain: 'blitz-api.ai',
    capabilities: ['search_people', 'search_companies', 'people_at_company', 'email', 'phone', 'person', 'company', 'signal_hiring'],
    billing: '1 record per result; lookups that find nothing are free.',
    bulkSearch: true, freeCount: false,
    enrichment: () => new BlitzapiAdapter(),
  },
  getleads: {
    id: 'getleads', label: 'GetLeads', domain: 'getleads.io',
    capabilities: ['search_people', 'search_companies', 'search_places', 'people_at_company', 'email', 'phone', 'person', 'company', 'verify_email', 'signal_hiring', 'signal_technology', 'signal_funding'],
    billing: '1 credit per record returned; counts are free; email checks $0.0005 each from the wallet.',
    bulkSearch: true, freeCount: true,
    enrichment: () => new GetleadsAdapter(),
  },
  moltsets: {
    id: 'moltsets', label: 'MoltSets', domain: 'moltsets.com',
    capabilities: ['search_people', 'search_companies', 'email'],
    billing: '1 record per lookup that finds data; search has its own quota that locks for days when spent.',
    bulkSearch: false, freeCount: false,
    enrichment: () => new MoltsetsAdapter(),
  },
  apollo: {
    id: 'apollo', label: 'Apollo', domain: 'apollo.io',
    capabilities: ['email', 'phone', 'person'],
    billing: '1 credit per enrichment.',
    bulkSearch: false, freeCount: false,
    enrichment: () => new ApolloAdapter(),
  },
  prospeo: {
    id: 'prospeo', label: 'Prospeo', domain: 'prospeo.io',
    capabilities: ['email', 'verify_email'],
    billing: '1 credit per email found.',
    bulkSearch: false, freeCount: false,
    enrichment: () => new ProspeoAdapter(),
  },
  hunter: {
    id: 'hunter', label: 'Hunter', domain: 'hunter.io',
    capabilities: ['email'],
    billing: '1 credit per email found.',
    bulkSearch: false, freeCount: false,
    enrichment: () => new HunterAdapter(),
  },
};

export const DATA_PROVIDER_IDS = Object.keys(DATA_PROVIDERS) as EnrichmentProvider[];

/** Providers that can do something, in registry order. */
export function providersWith(capability: DataCapability): DataProviderInfo[] {
  return Object.values(DATA_PROVIDERS).filter((p) => p.capabilities.includes(capability));
}

/** Every provider with an enrichment adapter, as fresh instances (adapters are stateless). */
export function enrichmentAdapters(): EnrichmentAdapter[] {
  return Object.values(DATA_PROVIDERS).flatMap((p) => (p.enrichment ? [p.enrichment()] : []));
}

/** What this org can use right now: every provider, with whether a valid key is connected. */
export async function orgDataProviders(supabase: SupabaseClient, organizationId: string) {
  const { data } = await supabase.from('api_keys').select('provider, is_valid, metadata')
    .eq('organization_id', organizationId).in('provider', DATA_PROVIDER_IDS);
  const keys = new Map((data ?? []).map((k: any) => [k.provider, k]));
  return Object.values(DATA_PROVIDERS).map((p) => ({
    id: p.id, label: p.label, domain: p.domain, capabilities: p.capabilities, billing: p.billing,
    bulk_search: p.bulkSearch, free_count: p.freeCount,
    has_key: !!keys.get(p.id)?.is_valid,
    plan: (keys.get(p.id) as any)?.metadata?.plan ?? null,
  }));
}
