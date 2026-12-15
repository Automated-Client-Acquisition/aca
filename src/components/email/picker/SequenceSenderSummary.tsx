import { useMemo } from "react";
import { AlertCircle, ArrowRight, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEmailMailboxes } from "@/hooks/useEmailMailboxes";
import { useEmailFleetDemand } from "@/hooks/useEmailFleetDemand";
import { remainingSenderCapacity, senderBlockReason } from "@/lib/sequence-senders";

interface Props {
  selectedIds: string[];
  sequenceId?: string;
  dailyLimit: number | null;
  onEdit: () => void;
}

export function SequenceSenderSummary({ selectedIds, sequenceId, dailyLimit, onEdit }: Props) {
  const { data: mailboxes = [], isPending, isError } = useEmailMailboxes();
  const { data: fleet } = useEmailFleetDemand({ sequenceId });
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const senders = mailboxes.filter((mailbox) => selected.has(mailbox.id));
  const blocked = new Set(fleet?.blocked_domain_ids ?? []);
  const ready = senders.filter((mailbox) => !senderBlockReason(mailbox, blocked));
  const domains = new Set(senders.map((mailbox) => mailbox.email_address.split("@").pop()?.toLowerCase()).filter(Boolean));
  const capacity = ready.reduce((sum, mailbox) => sum + mailbox.daily_limit, 0);
  const remaining = ready.reduce((sum, mailbox) => sum + remainingSenderCapacity(mailbox), 0);
  const attention = selected.size - ready.length;
  const paused = senders.filter((mailbox) => mailbox.status === "paused").length;

  return (
    <section aria-label="Manual sender pool" className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="rounded-lg bg-muted p-2.5"><Inbox className="h-5 w-5" aria-hidden="true" /></div>
          <div>
            <h4 className="text-sm font-semibold">Manual sender pool</h4>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {!selected.size
                ? "No pool is saved. This legacy setting uses the workspace’s eligible mailboxes."
                : isPending || isError
                  ? `${selected.size.toLocaleString()} selected`
                  : `${selected.size.toLocaleString()} selected · ${domains.size.toLocaleString()} ${domains.size === 1 ? "domain" : "domains"}`}
            </p>
          </div>
        </div>
        <Button type="button" variant={selected.size ? "outline" : "cta"} size="sm" onClick={onEdit} className="gap-1.5">
          {selected.size ? "Edit senders" : "Choose senders"} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
      {selected.size > 0 && !isPending && !isError && (
        <div className="space-y-3 border-t px-4 py-4 sm:px-5">
          <dl className="grid gap-3 min-[510px]:grid-cols-3">
            {([
              ["Left today in these mailboxes", remaining.toLocaleString()],
              ["Mailbox capacity per day", capacity.toLocaleString()],
              ["Sequence limit per day", dailyLimit === null ? "No limit" : dailyLimit.toLocaleString()],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted/40 px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {attention > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              {attention.toLocaleString()} selected {attention === 1 ? "mailbox needs" : "mailboxes need"} attention; not counted in capacity.
            </p>
          )}
          {paused > 0 && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {paused.toLocaleString()} paused {paused === 1 ? "mailbox stays" : "mailboxes stay"} in the pool and won’t send until resumed.
            </p>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Mailbox limits are shared across sequences. These counts use standard mailbox limits, before sequence limits or routing rules.
          </p>
        </div>
      )}
      <p className="border-t px-4 py-3 text-xs leading-relaxed text-muted-foreground sm:px-5">
        Follow-ups wait for their original mailbox. To switch inboxes and start a new thread, open the lead’s actions in the Leads tab.
      </p>
    </section>
  );
}
