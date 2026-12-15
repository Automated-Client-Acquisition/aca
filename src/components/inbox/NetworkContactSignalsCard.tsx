import { useEffect, useId, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

type NetworkContactSignalsCardProps = {
  organizationId: string;
  contactId: string;
};

const TOPICS = [
  'implementation timeline',
  'pricing and budget',
  'technical integration',
  'security review',
  'vendor evaluation',
  'workflow automation',
  'reporting and analytics',
  'renewal and contract',
  'training and support',
  'product demonstration',
  'procurement and approval',
  'service availability',
] as const;

type Topic = (typeof TOPICS)[number];

const REPLY = { low: 'Low', mixed: 'Mixed', high: 'High' } as const;
const DELIVERY = { strong: 'Strong', mixed: 'Mixed', limited: 'Limited' } as const;
const BOUNCE = { recent: 'Recently observed', limited: 'Limited evidence' } as const;
const AVAILABILITY = { 'recently-away': 'Recently out of office' } as const;

type Band = {
  label: string;
  value: string;
};

type View =
  | { status: 'loading' | 'disabled' | 'unavailable' }
  | { status: 'available'; bands: Band[]; topics: Topic[] };

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function readBand(value: unknown, labels: Record<string, string>, label: string): Band[] {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(labels, value)
    ? [{ label, value: labels[value] }]
    : [];
}

function readNetworkSignals(value: unknown, contactId: string): View {
  const response = object(value);
  if (response?.status === 'disabled') return { status: 'disabled' };
  if (response?.status !== 'available' || !Array.isArray(response.items)) return { status: 'unavailable' };

  const matching = response.items.map(object).filter(item => item?.contactId === contactId);
  if (matching.length !== 1) return { status: 'unavailable' };
  const entry = matching[0];
  if (!entry) return { status: 'unavailable' };

  // Let only the contract’s bands and approved topic labels reach the UI.
  // Never render returned IDs, count/date fields, free text, or the raw period label.
  const bands = [
    ...readBand(entry.replyBand, REPLY, 'Reply evidence'),
    ...readBand(entry.deliveryBand, DELIVERY, 'Delivery evidence'),
    ...readBand(entry.bounceBand, BOUNCE, 'Bounce signal'),
    ...readBand(entry.availabilityBand, AVAILABILITY, 'Availability signal'),
  ];
  const providedTopics = Array.isArray(entry.topics) ? entry.topics : [];
  const topics = TOPICS.filter(topic => providedTopics.includes(topic));
  if (!bands.length && !topics.length) return { status: 'unavailable' };
  return { status: 'available', bands, topics };
}

function NetworkSignalsContent({ organizationId, contactId }: NetworkContactSignalsCardProps) {
  const titleId = useId();
  const [view, setView] = useState<View>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      try {
        const { data, error } = await supabase.functions.invoke<unknown>('contact-network-signals', {
          body: { organizationId, contactIds: [contactId] },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setView(error ? { status: 'unavailable' } : readNetworkSignals(data, contactId));
        }
      } catch {
        if (!controller.signal.aborted) setView({ status: 'unavailable' });
      }
    }
    void read();
    return () => controller.abort();
  }, [organizationId, contactId]);

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={view.status === 'loading'}
      className="space-y-2.5 rounded-lg border bg-card p-3 text-card-foreground"
    >
      <div className="space-y-0.5">
        <h3 id={titleId} className="text-sm font-semibold">ACA network signals</h3>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Recent aggregate signals from opted-in ACA activity, not your workspace history or this contact’s full inbox.
        </p>
      </div>

      {view.status === 'available' ? (
        <div className="space-y-2.5">
          {view.bands.length ? (
            <dl className="grid grid-cols-2 gap-1.5">
              {view.bands.map(band => (
                <div key={band.label} className="min-w-0 rounded-md bg-muted/50 px-2 py-1.5">
                  <dt className="text-[11px] leading-snug text-muted-foreground">{band.label}</dt>
                  <dd className="mt-0.5 text-xs font-medium leading-snug">{band.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {view.topics.length ? (
            <div className="space-y-1.5">
              <h4 className="text-xs font-medium">Network reply topics</h4>
              <ul className="flex flex-wrap gap-1">
                {view.topics.map(topic => (
                  <li
                    key={topic}
                    className="rounded-full border px-2 py-0.5 text-[11px] leading-snug text-muted-foreground"
                  >
                    {topic.charAt(0).toUpperCase() + topic.slice(1)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <p role="status" className="text-xs text-muted-foreground">
          {view.status === 'loading'
            ? 'Checking for network signals…'
            : view.status === 'disabled'
              ? 'Network signals aren’t enabled in this workspace.'
              : 'No network signal available for this contact.'}
        </p>
      )}
    </section>
  );
}

export function NetworkContactSignalsCard(props: NetworkContactSignalsCardProps) {
  if (!props.organizationId || !props.contactId) return null;
  // Callers mount only for an existing, authorized contact with an email.
  // The Edge Function must authorize the requested workspace and resolve that
  // contact’s email server-side. Never supply or accept a raw lookup address.
  // Scope local state to this exact selection; no app-wide query persistence.
  return <NetworkSignalsContent key={JSON.stringify([props.organizationId, props.contactId])} {...props} />;
}

