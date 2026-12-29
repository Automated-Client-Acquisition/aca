// Signal packs read ACA's collected events, including for legacy subscriptions.
import type { PackModule } from './types.ts';
import {
  localFundingModule,
  localHiringModule,
  localLeadershipModule,
  localAcquisitionModule,
} from './local/index.ts';
import { unipileInboundModule } from './unipile-inbound/index.ts';
import {
  linkedinPostReactionsModule,
  linkedinPostCommentsModule,
  linkedinPostProfileMonitorModule,
  unipileInboundPostReactorsModule,
} from './apify-post-engagement/index.ts';
import { linkedinPostIntentModule } from './apify-post-intent/index.ts';

export type PackProvider = 'aca_engine';
export const DEFAULT_PACK_PROVIDER: PackProvider = 'aca_engine';

export interface PackDefinition {
  key: string;
  tier: 'signal' | 'trade' | 'pro_services';
  label: string;
  description: string;
  defaultCadence: 'daily' | 'weekly' | 'monthly';
  modules: PackModule[];
  /** Per-provider module sets. A pack need not offer every provider. */
  providers: Partial<Record<PackProvider, PackModule[]>>;
}

export const PACK_REGISTRY: Record<string, PackDefinition> = {
  just_funded_saas: {
    key: 'just_funded_saas',
    tier: 'signal',
    label: 'Just-Funded SaaS',
    description:
      'Companies that closed a funding round recently. Sourced from SEC Form D filings plus trade press, cross-checked against each other — a round confirmed by both a legal filing and reporting scores higher than one seen once. Each record carries amount, industry, headcount, and the executives named on the filing.',
    defaultCadence: 'daily',
    modules: [localFundingModule],
    providers: { aca_engine: [localFundingModule] },
  },
  aggressive_hiring: {
    key: 'aggressive_hiring',
    tier: 'signal',
    label: 'Aggressive Hiring',
    description:
      'Companies opening new roles, measured from their own applicant-tracking boards. Because we snapshot each board over time, this is a real delta — roles opened since we last looked — not a count of standing vacancies. Includes department and seniority.',
    defaultCadence: 'weekly',
    modules: [localHiringModule],
    providers: { aca_engine: [localHiringModule] },
  },
  new_leadership: {
    key: 'new_leadership',
    tier: 'signal',
    label: 'New Leadership',
    description:
      'C-level / VP / Head-of role changes. New decision-makers reset their tool stack, which makes the weeks after a leadership move the widest buying window a vendor gets.',
    defaultCadence: 'weekly',
    modules: [localLeadershipModule],
    providers: { aca_engine: [localLeadershipModule] },
  },
  recent_acquisitions: {
    key: 'recent_acquisitions',
    tier: 'signal',
    label: 'Recent Acquisitions',
    description:
      'M&A activity — both acquirers and targets, sourced from SEC 8-K items 1.01/2.01 plus press. Buyers consolidate vendors after a deal; targets get new leadership.',
    defaultCadence: 'weekly',
    modules: [localAcquisitionModule],
    providers: { aca_engine: [localAcquisitionModule] },
  },
  unipile_inbound: {
    key: 'unipile_inbound',
    tier: 'signal',
    label: 'LinkedIn Inbound',
    description:
      'New followers, fresh connections, and pending invites who aren\'t in your CRM yet — pulled live from your LinkedIn account, real-time via webhook, no credits used. Reactors on posts you list are scraped with Apify (about $0.002 per reactor, on your Apify key).',
    defaultCadence: 'daily',
    // Followers/connections/invites via Unipile; post reactors via Apify (async).
    modules: [unipileInboundModule, unipileInboundPostReactorsModule],
    providers: { aca_engine: [unipileInboundModule, unipileInboundPostReactorsModule] },
  },
  linkedin_post_engagement: {
    key: 'linkedin_post_engagement',
    tier: 'signal',
    label: 'Competitor & Creator Monitor',
    description:
      'List the LinkedIn profiles or company pages you want to watch — competitors, thought leaders, customers, your own. Each refresh we scan their recent posts and surface every reactor and commenter. Scraped with Apify on your Apify key (about $0.002 per post and per engager); no LinkedIn account used. Specific post URLs are also supported as a secondary mode for one-off captures.',
    defaultCadence: 'weekly',
    // All Apify (async). The Unipile profile monitor was retired on 2026-11-13:
    // Unipile is reserved for connections and messaging.
    modules: [
      // Primary — profile/company-page monitor.
      linkedinPostProfileMonitorModule,
      // Secondary — specific post URLs.
      linkedinPostReactionsModule,
      linkedinPostCommentsModule,
    ],
    providers: {
      aca_engine: [
        linkedinPostProfileMonitorModule,
        linkedinPostReactionsModule,
        linkedinPostCommentsModule,
      ],
    },
  },
  linkedin_post_intent: {
    key: 'linkedin_post_intent',
    tier: 'signal',
    label: 'LinkedIn Topic Intent',
    description:
      'Keyword search across recent LinkedIn posts. Surfaces individuals posting publicly about a topic you solve for. ~$0.005 per matched post.',
    defaultCadence: 'weekly',
    modules: [linkedinPostIntentModule],
    providers: { aca_engine: [linkedinPostIntentModule] },
  },
};

export function getPackDefinition(key: string): PackDefinition | null {
  return PACK_REGISTRY[key] ?? null;
}

export function getPackModules(pack: PackDefinition, _provider?: string | null): PackModule[] {
  return pack.providers.aca_engine ?? pack.modules;
}

export function findPackModule(pack: PackDefinition, moduleKey: string): PackModule | null {
  for (const mods of [...Object.values(pack.providers ?? {}), pack.modules ?? []]) {
    const found = mods?.find((m) => m.key === moduleKey);
    if (found) return found;
  }
  return null;
}

/** Providers actually available for a pack — drives the subscription UI. */
export function availableProviders(pack: PackDefinition): PackProvider[] {
  return Object.entries(pack.providers ?? {})
    .filter(([, mods]) => Array.isArray(mods) && mods.length > 0)
    .map(([p]) => p as PackProvider);
}

export function listPackKeys(): string[] {
  return Object.keys(PACK_REGISTRY);
}
