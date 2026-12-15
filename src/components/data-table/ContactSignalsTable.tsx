import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ArrowLeft, ArrowUpRight, CircleAlert, Loader2, RotateCw, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { ContactSignalsCard } from "@/components/inbox/ContactSignalsCard";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/contexts/AuthContext";
import type { ListRow, Selection } from "@/hooks/useDataTables";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { getTableSignalScope, matchesTableSignalFilter, tableSignalFlags, TABLE_SIGNALS_BATCH_SIZE, type TableContactSignals, type TableSignalFilter } from "@/lib/table-contact-signals";

type ReviewFilter = TableSignalFilter | "network";
const FILTERS: ReadonlyArray<{ id: ReviewFilter; label: string }> = [
  { id: "attention", label: "Needs review" },
  { id: "network", label: "ACA network" },
  { id: "bounce", label: "Hard bounce" },
  { id: "away", label: "Out of office" },
  { id: "reply", label: "Replies" },
  { id: "recent", label: "3+ sends this week" },
  { id: "all", label: "All checked" },
];

type BatchEntry = { contactId: string; signals: TableContactSignals | null };
type BatchRpc = {
  rpc(name: "contact_outreach_signals_batch", args: { p_org_id: string; p_contact_ids: string[] }): PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

async function loadBatch(organizationId: string, ids: string[]): Promise<BatchEntry[]> {
  // The SQL function enforces both membership and the unique-ID limit. This
  // cast is temporary until Supabase generated types include the RPC.
  const { data, error } = await (supabase as unknown as BatchRpc).rpc("contact_outreach_signals_batch",
    { p_org_id: organizationId, p_contact_ids: ids });
  if (error || !Array.isArray(data)) throw new Error("Could not check the contact signals.");
  const allowed = new Set(ids);
  return data.filter((entry): entry is BatchEntry =>
    entry && typeof entry.contactId === "string" && allowed.has(entry.contactId)
    && entry.signals != null && typeof entry.signals === "object"
    && typeof entry.signals.sentCount === "number" && typeof entry.signals.sampleComplete === "boolean");
}

type NetworkSummary = { contactId: string; hasSignal: boolean; caution: boolean };
async function loadNetworkBatch(organizationId: string, ids: string[], signal: AbortSignal) {
  const { data, error } = await supabase.functions.invoke<unknown>("contact-network-signals", {
    body: { organizationId, contactIds: ids }, signal,
  });
  if (error || !data || typeof data !== "object") return [];
  const payload = data as { status?: unknown; items?: unknown };
  if (payload.status !== "available" || !Array.isArray(payload.items)) return [];
  const allowed = new Set(ids);
  return payload.items.flatMap((raw): NetworkSummary[] => {
    if (!raw || typeof raw.contactId !== "string" || !allowed.has(raw.contactId)) return [];
    const reply = ["low","mixed","high"].includes(raw.replyBand);
    const delivery = ["strong","mixed","limited"].includes(raw.deliveryBand);
    const bounce = ["recent","limited"].includes(raw.bounceBand);
    const availability = raw.availabilityBand === "recently-away";
    const topics = Array.isArray(raw.topics) && raw.topics.length > 0;
    const caution = raw.bounceBand === "recent" || availability;
    return [{ contactId: raw.contactId, hasSignal: reply || delivery || bounce || availability || topics, caution }];
  });
}

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
function shortDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : "";
}

function rowLabel(row: Pick<ListRow, "id" | "data">) {
  const label = [row.data.full_name, row.data.name, row.data.company_name].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  return label?.trim().slice(0, 100) || `Row ${row.id}`;
}

export function ContactSignalsTable({
  listId, rows, selection, selectedCount, onSelectRows,
}: {
  listId: string;
  rows: ListRow[];
  selection: Selection;
  selectedCount: number;
  onSelectRows: (ids: Set<number>) => void;
}) {
  const { currentOrganization } = useAuth();
  const organizationId = currentOrganization?.id;
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<ReviewFilter>("attention");
  const [activeContact, setActiveContact] = useState<string | null>(null);
  const scope = useMemo(() => getTableSignalScope(rows, selection, selectedCount), [rows, selection, selectedCount]);
  const ids = useMemo(() => [...scope.byContact.keys()].sort(), [scope]);

  const query = useQuery({
    queryKey: ["table-contact-outreach-signals", organizationId, listId, ids],
    queryFn: () => loadBatch(organizationId!, ids),
    enabled: open && !!organizationId && ids.length > 0,
    staleTime: 30_000,
    retry: false,
  });
  const networkQuery = useQuery({
    queryKey: ["table-platform-recipient-signals", organizationId, listId, ids],
    queryFn: ({ signal }) => loadNetworkBatch(organizationId!, ids, signal),
    enabled: open && !!organizationId && ids.length > 0,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
  const result = new Map((query.isPlaceholderData ? [] : query.data ?? []).map((item) => [item.contactId, item.signals]));
  const network = new Map((networkQuery.isPlaceholderData || !open ? [] : networkQuery.data ?? []).map(item => [item.contactId,item]));
  const now = Date.now();
  const checked = [...scope.byContact.entries()].flatMap(([contactId, grouped]) => {
    const signals = result.get(contactId);
    const platform = network.get(contactId);
    return signals || platform?.hasSignal ? [{
      contactId, grouped, signals, platform,
      flags: signals ? tableSignalFlags(signals, now) : { hardBounce: false, away: false, replied: false, frequent: false },
    }] : [];
  });
  const priority = (flags: ReturnType<typeof tableSignalFlags>) => flags.hardBounce ? 3 : flags.away ? 2 : flags.replied ? 1 : flags.frequent ? 0 : -1;
  const visible = checked.filter(({ signals, platform }) => {
    if (filter === "network") return !!platform?.hasSignal;
    if (filter === "all") return true;
    if (filter === "attention" && platform?.caution) return true;
    return signals ? matchesTableSignalFilter(signals, filter, now) : false;
  }).sort((a, b) => Number(!!b.platform?.caution) - Number(!!a.platform?.caution) || priority(b.flags) - priority(a.flags));
  const filteredIds = new Set(visible.flatMap(({ grouped }) => grouped.map((row) => row.id)));
  const active = checked.find(({ contactId }) => contactId === activeContact);
  const notLoaded = selectedCount ? Math.max(0, selectedCount - scope.loadedRows) : 0;
  const unavailable = query.isSuccess && ids.length > checked.length ? ids.length - checked.length : 0;
  const changeOpen = (value: boolean) => {
    setOpen(value);
    if (!value) {
      setActiveContact(null);
      setFilter("attention");
    }
  };

  return (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 gap-1.5" disabled={!organizationId || !rows.length}>
          <Activity className="h-3.5 w-3.5" aria-hidden="true" /> Contact signals
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex h-full w-full max-w-full flex-col gap-0 p-0 sm:max-w-[520px]">
        <SheetHeader className="border-b px-5 py-5 pr-14 text-left">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border bg-muted p-2 text-muted-foreground"><Activity className="h-4 w-4" aria-hidden="true" /></div>
            <div>
              <SheetTitle>Contact signals</SheetTitle>
              <SheetDescription>Review recorded outreach before choosing your next action.</SheetDescription>
            </div>
          </div>
        </SheetHeader>
        {active && organizationId ? (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={() => setActiveContact(null)}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to signals</Button>
              <Button asChild size="sm" variant="outline">
                <Link to={`/audiences/p/${active.contactId}`}><ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Open person</Link>
              </Button>
            </div>
            <ContactSignalsCard contactId={active.contactId} organizationId={organizationId} />
          </div>
        ) : (
          <>
            <div className="space-y-3 border-b px-5 py-4">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <p className="text-sm font-medium">{selectedCount ? "Loaded selected rows" : "Loaded rows in this view"}</p>
                {ids.length > 0 && <Button type="button" variant="ghost" size="sm" className="h-8 shrink-0 gap-1.5" disabled={query.isFetching || networkQuery.isFetching} onClick={() => { void query.refetch(); void networkQuery.refetch(); }}>
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
                </Button>}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Checks up to {TABLE_SIGNALS_BATCH_SIZE} linked people at a time, not the whole table.
                {scope.unlinked > 0 && ` ${scope.unlinked} loaded rows aren't linked to People.`}
                {scope.outsideBatch > 0 && ` ${scope.outsideBatch} loaded rows are outside this batch.`}
                {notLoaded > 0 && ` ${notLoaded} selected rows aren't loaded.`}
                {unavailable > 0 && ` Signals were unavailable for ${unavailable} people.`}
              </p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter checked contacts">
                {FILTERS.map(({ id, label }) => (
                  <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}
                    className={cn("rounded-full border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", filter === id ? "border-foreground bg-foreground text-background" : "text-muted-foreground hover:bg-muted")}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-5" aria-live="polite">
              {!ids.length ? (
                <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  No linked people in these loaded rows. Add a row to People before checking its outreach history.
                </div>
              ) : query.isPending && networkQuery.isPending ? (
                <div className="flex items-center gap-2 p-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Checking linked people…</div>
              ) : query.isError && !checked.length && !networkQuery.isFetching ? (
                <div className="flex items-start gap-2 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> Could not check these contacts. Refresh to try again.
                </div>
              ) : !visible.length ? (
                <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  {checked.length ? "No checked contacts match this filter. Try All checked." : "No signal summaries were available for these contacts."}
                </div>
              ) : visible.map(({ contactId, grouped, signals, flags, platform }) => (
                <div key={contactId} className="flex items-start justify-between gap-3 rounded-xl border bg-card p-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <p className="truncate text-sm font-medium" title={rowLabel(grouped[0])}>{rowLabel(grouped[0])}</p>
                      {grouped.length > 1 && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{grouped.length} rows</span>}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {platform?.hasSignal && <span className="rounded-md bg-primary/10 px-2 py-0.5 font-medium text-primary">{platform.caution ? "Network · Review" : "Network signal"}</span>}
                      {flags.hardBounce && signals && <span className="rounded-md bg-destructive/10 px-2 py-0.5 font-medium text-destructive">Hard bounce · {shortDate(signals.lastHardBounceAt!)}</span>}
                      {flags.away && signals && <span className="rounded-md bg-amber-500/10 px-2 py-0.5 font-medium text-amber-800 dark:text-amber-300">OOO{signals.outOfOffice?.returnAt ? ` · ${shortDate(signals.outOfOffice.returnAt)}` : " · return unknown"}</span>}
                      {flags.replied && signals && <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-800 dark:text-emerald-300">Replied · {shortDate(signals.lastReplyAt!)}</span>}
                      {!platform?.hasSignal && !flags.hardBounce && !flags.away && !flags.replied && !flags.frequent && <span className="text-muted-foreground">No matching bounce, away date or reply</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">{signals && signals.sentCount > 0 ? `${signals.sentLast7Days} workspace sends in 7 days${signals.replyRate != null ? ` · ${signals.replyRate}% workspace replies` : ""}${signals.sampleComplete ? "" : " · Partial history"}` : "No recorded workspace outreach"}</p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => setActiveContact(contactId)}>View insights<span className="sr-only"> for {rowLabel(grouped[0])}</span></Button>
                </div>
              ))}
            </div>
            <div className="space-y-2 border-t px-5 py-4">
              <Button type="button" size="sm" className="gap-1.5" disabled={!filteredIds.size || query.isPlaceholderData || query.isFetching || networkQuery.isFetching} onClick={() => {
                onSelectRows(filteredIds);
                changeOpen(false);
              }}>
                <Users className="h-4 w-4" aria-hidden="true" /> Select {filteredIds.size || ""} matching {filteredIds.size === 1 ? "row" : "rows"}
              </Button>
              <p className="text-xs leading-relaxed text-muted-foreground">Replaces the current selection with checked rows shown here. Does not enroll, send, or update contacts.</p>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

