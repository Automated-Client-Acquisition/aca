import { useMutation, useQuery } from '@tanstack/react-query';
import { CircleAlert, Clock3, Radar, Sparkles } from 'lucide-react';
import { NetworkContactSignalsCard } from './NetworkContactSignalsCard';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';

type ContactSignalsCardProps = {
  contactId: string;
  organizationId: string;
  hasEmail?: boolean;
};

type ContactSignals = {
  windowDays: number;
  sampleComplete: boolean;
  sentCount: number;
  sentLast7Days: number;
  repliedCount: number;
  replyRate: number | null;
  replySampleSize?: number;
  lastSentAt: string | null;
  lastDeliveryStatus: string | null;
  lastSenderEmail?: string | null;
  lastReplyAt: string | null;
  outOfOffice: { lastSeenAt: string | null; returnAt: string | null } | null;
  lastHardBounceAt: string | null;
  lastConfirmedDeliveryAt?: string | null;
  lastHardBounceCode: string | null;
};

type ReplyTopics = {
  topics: Array<{ label: string; evidenceCount: number }>;
  sampleSize: number;
};

const numberFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const timestampFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const plainDateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

function readableDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return (/^\d{4}-\d{2}-\d{2}$/.test(value) ? plainDateFormat : timestampFormat).format(date);
}

function deliveryLabel(status: string | null) {
  switch (status?.trim().toLowerCase().replace(/[- ]+/g, '_')) {
    case 'delivered': return 'Confirmed delivered';
    case 'accepted':
    case 'smtp_accepted': return 'Accepted by server; delivery not confirmed';
    case 'sent':
    case 'attempted': return 'Attempt recorded; delivery not confirmed';
    case 'queued':
    case 'pending': return 'Pending; delivery not confirmed';
    case 'deferred': return 'Deferred; delivery not confirmed';
    case 'hard_bounce':
    case 'hard_bounced': return 'Hard bounce';
    case 'soft_bounce':
    case 'soft_bounced': return 'Soft bounce';
    case 'bounce':
    case 'bounced': return 'Bounced';
    case 'rejected': return 'Rejected';
    case 'blocked': return 'Blocked';
    case 'failed': return 'Send failed';
    default: return 'Delivery not confirmed';
  }
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function readSignals(input: unknown): ContactSignals {
  if (!input || typeof input !== 'object') throw new Error('Invalid contact signals');
  const data = input as Partial<ContactSignals>;
  if (
    !isCount(data.windowDays) ||
    data.windowDays === 0 ||
    typeof data.sampleComplete !== 'boolean' ||
    !isCount(data.sentCount) ||
    !isCount(data.sentLast7Days) ||
    !isCount(data.repliedCount) ||
    (data.replySampleSize !== undefined && !isCount(data.replySampleSize)) ||
    (data.lastSenderEmail != null && typeof data.lastSenderEmail !== 'string') ||
    (data.replyRate !== null &&
      (typeof data.replyRate !== 'number' || !Number.isFinite(data.replyRate) ||
        data.replyRate < 0 || data.replyRate > 100))
  ) {
    throw new Error('Invalid contact signals');
  }
  return data as ContactSignals;
}

function readTopics(input: unknown): ReplyTopics {
  if (!input || typeof input !== 'object') throw new Error('Invalid reply topics');
  const candidate = input as { topics?: unknown; sampleSize?: unknown };
  if (!isCount(candidate.sampleSize) || !Array.isArray(candidate.topics)) {
    throw new Error('Invalid reply topics');
  }
  const topics = candidate.topics.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const item = entry as { label?: unknown; evidenceCount?: unknown };
    if (typeof item.label !== 'string' || !item.label.trim() ||
        !isCount(item.evidenceCount) || item.evidenceCount === 0) return [];
    return [{ label: item.label.trim(), evidenceCount: item.evidenceCount }];
  });
  return { topics, sampleSize: candidate.sampleSize };
}

function SignalStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border/70 bg-background/70 px-2.5 py-2">
      <dt className="text-[11px] leading-4 text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold leading-6 tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}

function ReplyTopicsSection({ contactId, organizationId }: ContactSignalsCardProps) {
  const request = useMutation({
    mutationKey: ['contact-reply-topics', organizationId, contactId],
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<unknown>('contact-reply-topics', {
        body: { organizationId, contactId },
      });
      if (error) {
        const status = (error as { context?: { status?: number } }).context?.status;
        if (status === 409) throw new Error('Choose a supported workspace AI model and provider in Settings first.');
        if (status === 429) throw new Error('Too many analyses. Try again in a minute.');
        throw new Error('Couldn’t summarize replies. Try again when ready.');
      }
      return readTopics(data);
    },
    retry: false,
    networkMode: 'always',
    gcTime: 0,
  });

  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="inline-flex items-center gap-1.5 text-xs font-medium"><Sparkles className="size-3.5 text-primary" aria-hidden="true" /> AI reply topics</h4>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 px-2 text-xs"
          disabled={request.isPending}
          onClick={() => request.mutate()}
        >
          {request.isPending
            ? 'Summarizing…'
            : request.isError
              ? 'Try again'
              : request.data
                ? 'Refresh topics'
                : 'Summarize replies'}
        </Button>
      </div>
      {request.isPending ? (
        <p role="status" className="text-xs text-muted-foreground">
          Summarizing recent replies…
        </p>
      ) : request.isError ? (
        <p role="alert" className="text-xs text-muted-foreground">
          {request.error?.message || 'Couldn’t summarize replies. Try again when ready.'}
        </p>
      ) : request.data ? (
        <div aria-live="polite" className="space-y-1.5">
          <p className="text-xs text-muted-foreground">
            {request.data.sampleSize > 0
              ? `Based on ${numberFormat.format(request.data.sampleSize)} recent ${request.data.sampleSize === 1 ? 'reply' : 'replies'}.`
              : 'No replies available to summarize.'}
          </p>
          {request.data.topics.length > 0 ? (
            <ul className="space-y-1.5">
              {request.data.topics.map((topic, index) => (
                <li
                  key={`${topic.label}-${index}`}
                  className="flex items-start justify-between gap-2 text-xs"
                >
                  <span className="min-w-0 break-words">{topic.label}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">
                    {numberFormat.format(topic.evidenceCount)} {topic.evidenceCount === 1 ? 'reply' : 'replies'}
                  </span>
                </li>
              ))}
            </ul>
          ) : request.data.sampleSize > 0 ? (
            <p className="text-xs text-muted-foreground">No recurring topics were identified.</p>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Analyze recent email replies using your workspace’s configured AI provider.
        </p>
      )}
    </div>
  );
}

function SignalsContent({ contactId, organizationId }: ContactSignalsCardProps) {
  const signals = useQuery({
    queryKey: ['contact-outreach-signals', organizationId, contactId],
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('contact_outreach_signals' as never, {
          p_org_id: organizationId,
          p_contact_id: contactId,
        } as never)
        .abortSignal(signal);
      if (error) throw error;
      return readSignals(data);
    },
    staleTime: 60_000,
    retry: false,
  });

  const data = signals.isPlaceholderData ? undefined : signals.data;
  const lastSent = readableDate(data?.lastSentAt);
  const lastReply = readableDate(data?.lastReplyAt);
  const outOfOfficeSeen = readableDate(data?.outOfOffice?.lastSeenAt);
  const outOfOfficeReturn = readableDate(data?.outOfOffice?.returnAt);
  const lastHardBounce = readableDate(data?.lastHardBounceAt);
  const lastBounceTime = Date.parse(data?.lastHardBounceAt || '');
  const deliveredTime = Date.parse(data?.lastConfirmedDeliveryAt || '');
  const reviewAddress = Number.isFinite(lastBounceTime) &&
    (!Number.isFinite(deliveredTime) || lastBounceTime > deliveredTime);
  const hasRecentActivity = Boolean(
    data && (data.sentCount > 0 || data.sentLast7Days > 0 || data.repliedCount > 0 ||
      lastSent || lastReply || data.outOfOffice || lastHardBounce),
  );

  return (
    <section aria-label="Outreach signals" className="space-y-3 rounded-xl border border-border/80 bg-gradient-to-br from-card to-muted/30 p-3 text-card-foreground shadow-sm">
      <div className="flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-primary/20 bg-primary/10 text-primary">
          <Radar className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-5">Outreach signals</h3>
          <p className="text-xs leading-4 text-muted-foreground">Email history in this workspace</p>
        </div>
      </div>
      {data && (reviewAddress || data?.outOfOffice) ? (
        <div className="flex flex-wrap gap-1.5" aria-label="Review flags">
          {reviewAddress && (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-1 text-[11px] font-medium text-destructive">
              <CircleAlert className="size-3" aria-hidden="true" /> Review address
            </span>
          )}
          {data.outOfOffice && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-1 text-[11px] font-medium">
              <Clock3 className="size-3" aria-hidden="true" /> Out of office
            </span>
          )}
        </div>
      ) : null}

      {!data ? (
        signals.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="alert" className="text-xs text-muted-foreground">Couldn’t load outreach signals.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={signals.isFetching}
              onClick={() => void signals.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <p role="status" className="text-xs text-muted-foreground">Loading outreach signals…</p>
        )
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <SignalStat label={`Recorded sends · ${data.windowDays}d`} value={numberFormat.format(data.sentCount)} />
            <SignalStat label="Recorded sends · 7d" value={numberFormat.format(data.sentLast7Days)} />
            <SignalStat label={`Replied sends · ${data.windowDays}d`} value={numberFormat.format(data.repliedCount)} />
            <SignalStat label="Reply rate" value={data.replyRate === null ? '—' : `${numberFormat.format(data.replyRate)}%`} />
          </dl>

          {data.replySampleSize !== undefined && data.replySampleSize > 0 ? (
            <p className="text-xs text-muted-foreground">
              Reply rate sample: {numberFormat.format(data.replySampleSize)} confirmed {data.replySampleSize === 1 ? 'delivery' : 'deliveries'} at least 3 days old.
            </p>
          ) : null}

          {data.replyRate === null && data.sampleComplete && data.replySampleSize !== undefined && data.replySampleSize < 5 ? (
            <p className="text-xs text-muted-foreground">
              At least 5 eligible deliveries are needed to show a reply rate.
            </p>
          ) : null}

          {!data.sampleComplete ? (
            <p className="text-xs text-muted-foreground">
              Partial sample. Counts may understate this contact’s recorded activity.
            </p>
          ) : null}

          {hasRecentActivity ? (
            <dl className="space-y-1.5 border-t pt-2 text-xs">
              {lastSent ? (
                <div>
                  <dt className="inline font-medium">Last recorded send:</dt>{' '}
                  <dd className="inline break-words text-muted-foreground">
                    {lastSent}. {deliveryLabel(data.lastDeliveryStatus)}.
                  </dd>
                </div>
              ) : null}
              {data.lastSenderEmail ? (
                <div>
                  <dt className="inline font-medium">Last recorded sender:</dt>{' '}
                  <dd className="inline break-all text-muted-foreground">{data.lastSenderEmail}</dd>
                </div>
              ) : null}
              {lastReply ? (
                <div>
                  <dt className="inline font-medium">Last reply:</dt>{' '}
                  <dd className="inline text-muted-foreground">{lastReply}.</dd>
                </div>
              ) : null}
              {data.outOfOffice ? (
                <div>
                  <dt className="inline font-medium">Out of office:</dt>{' '}
                  <dd className="inline text-muted-foreground">
                    {outOfOfficeSeen ? `Last seen ${outOfOfficeSeen}.` : null}
                    {outOfOfficeSeen && outOfOfficeReturn ? ' ' : null}
                    {outOfOfficeReturn ? `Return mentioned: ${outOfOfficeReturn}.` : ' Return date unknown.'}
                  </dd>
                </div>
              ) : null}
              {lastHardBounce ? (
                <div>
                  <dt className="inline font-medium">Last hard bounce:</dt>{' '}
                  <dd className="inline text-muted-foreground">
                    {lastHardBounce}{data.lastHardBounceCode ? ` (${data.lastHardBounceCode})` : ''}.
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <p className="text-xs text-muted-foreground">No outreach activity was observed in this sample.</p>
          )}

          <ReplyTopicsSection contactId={contactId} organizationId={organizationId} />
        </>
      )}
    </section>
  );
}

export function ContactSignalsCard(props: ContactSignalsCardProps) {
  if (!props.contactId || !props.organizationId) return null;
  return <div className="space-y-3">
    {props.hasEmail !== false && <NetworkContactSignalsCard organizationId={props.organizationId} contactId={props.contactId} />}
    <SignalsContent key={JSON.stringify([props.organizationId, props.contactId])} {...props} />
  </div>;
}

