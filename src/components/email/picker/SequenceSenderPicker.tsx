import { useId, useMemo, useRef, useState } from "react";
import { AlertCircle, Archive, ChevronDown, ChevronRight, Inbox, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useEmailMailboxes } from "@/hooks/useEmailMailboxes";
import { useEmailFleetDemand } from "@/hooks/useEmailFleetDemand";
import { useRetiredSenderDomains } from "@/hooks/useRetiredSenderDomains";
import { isRetiredSender } from "@/lib/sequence-sender-groups";
import { useMailboxSets } from "@/hooks/useMailboxSets";
import { cn } from "@/lib/utils";
import { remainingSenderCapacity, sameSenderSelection, senderBlockReason } from "@/lib/sequence-senders";
import { SaveMailboxSetDialog } from "./SaveMailboxSetDialog";

type View = "all" | "selected" | "ready" | "attention" | "retired";
const mailboxDomain = (email: string) => email.split("@").pop()?.toLowerCase() || "Unknown domain";

interface Props {
  selectedIds: string[];
  sequenceId?: string;
  switchingMode?: boolean;
  onClose: () => void;
  opener?: HTMLElement | null;
  onApply: (ids: string[]) => void;
}

export function SequenceSenderPicker({ selectedIds, sequenceId, switchingMode, onClose, onApply, opener }: Props) {
  const { data: mailboxes = [], isPending, isError, refetch } = useEmailMailboxes();
  const { data: fleet, isError: fleetError } = useEmailFleetDemand({ sequenceId });
  const { data: presets = [] } = useMailboxSets();
  const { ids: retiredDomains, isError: retiredError, refetch: refetchRetired } = useRetiredSenderDomains();
  const [original] = useState(() => new Set(selectedIds));
  const [draft, setDraft] = useState(() => new Set(selectedIds));
  const [view, setView] = useState<View>(selectedIds.length && !switchingMode ? "selected" : "ready");
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [openDomains, setOpenDomains] = useState<Record<string, boolean>>({});
  const [rowLimits, setRowLimits] = useState<Record<string, number>>({});
  const [presetId, setPresetId] = useState("");
  const [savePreset, setSavePreset] = useState(false);
  const [presetNotice, setPresetNotice] = useState("");
  const preset = presets.find((p) => p.id === presetId);
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rows = useMemo(() => {
    const blocked = new Set(fleet?.blocked_domain_ids ?? []);
    return mailboxes.map((mailbox) => {
      const retired = !!retiredDomains && isRetiredSender(mailbox, retiredDomains);
      return {
        mailbox, retired,
        domain: mailboxDomain(mailbox.email_address),
        reason: retired ? "Retired · excluded" : senderBlockReason(mailbox, blocked),
        remaining: remainingSenderCapacity(mailbox),
      };
    });
  }, [mailboxes, fleet, retiredDomains]);
  const tags = useMemo(
    () => [...new Set(mailboxes.flatMap((m) => m.tags ?? []))].sort((a, b) => a.localeCompare(b)),
    [mailboxes],
  );
  const filter = search.trim().toLowerCase();
  const scoped = rows.filter(({ mailbox, domain }) =>
    (!tag || mailbox.tags?.includes(tag)) && (!filter ||
      [mailbox.email_address, mailbox.display_name ?? "", domain, ...(mailbox.tags ?? []),
        (mailbox.metadata as Record<string, unknown> | null)?.zapmail_workspace_name ?? ""]
        .join(" ").toLowerCase().includes(filter)),
  );
  const selected = rows.filter(({ mailbox }) => draft.has(mailbox.id));
  const readySelected = selected.filter((row) => row.reason === null);
  const missing = draft.size - selected.length;
  const retiredSelected = selected.filter((row) => row.retired).length;
  const attention = draft.size - readySelected.length - retiredSelected;
  const remaining = readySelected.reduce((sum, row) => sum + row.remaining, 0);
  const capacity = readySelected.reduce((sum, row) => sum + row.mailbox.daily_limit, 0);
  const visible = scoped.filter(({ mailbox, reason, retired }) => {
    if (view === "selected") return draft.has(mailbox.id);
    if (view === "retired") return retired;
    if (view === "ready") return !retired && reason === null;
    if (view === "attention") return !retired && reason !== null;
    return !retired;
  });
  const groups = new Map<string, typeof visible>();
  for (const row of visible) {
    const group = groups.get(row.domain);
    if (group) group.push(row);
    else groups.set(row.domain, [row]);
  }
  const domains = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  const bulkIds = visible.filter(({ mailbox, reason }) =>
    view === "selected" ? draft.has(mailbox.id) : reason === null && !draft.has(mailbox.id),
  ).map(({ mailbox }) => mailbox.id);
  const added = [...draft].filter((senderId) => !original.has(senderId)).length;
  const removed = [...original].filter((senderId) => !draft.has(senderId)).length;

  function change(ids: readonly string[], include: boolean) {
    setDraft((current) => {
      const next = new Set(current);
      for (const senderId of ids) {
        if (include) next.add(senderId);
        else next.delete(senderId);
      }
      return next;
    });
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right"
        onOpenAutoFocus={(event) => {
          if (headingRef.current) { event.preventDefault(); headingRef.current.focus({ preventScroll: true }); }
        }}
        onCloseAutoFocus={(event) => {
          if (opener?.isConnected) { event.preventDefault(); opener.focus({ preventScroll: true }); }
        }}
        className="flex h-[100dvh] w-full flex-col gap-0 overflow-hidden p-0 [&>button:last-child]:z-20 [&>button:last-child]:bg-background sm:max-w-3xl">
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain" role="region" aria-label="Sender picker content" tabIndex={0}>
          <SheetHeader className="shrink-0 border-b px-4 pb-4 pt-5 pr-12 text-left sm:px-7 sm:pr-12">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Sequence settings / Senders</div>
            <SheetTitle ref={headingRef} tabIndex={-1} className="text-xl outline-none sm:text-2xl">Choose sender mailboxes</SheetTitle>
            <SheetDescription>
              Select domains in bulk or choose individual mailboxes. Nothing changes until you apply.
            </SheetDescription>
            {switchingMode && (
              <p className="text-xs text-muted-foreground">Automatic selection stays on until you apply a fixed list. Follow-ups on excluded inboxes will wait.</p>
            )}
          </SheetHeader>

          <div className="shrink-0 space-y-3 border-b bg-muted/20 px-4 py-3 sm:px-7">
            <div className="flex flex-col gap-2 min-[450px]:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input aria-label="Search mailboxes" value={search}
                  onChange={(event) => setSearch(event.target.value)} placeholder="Search email, domain, tag…"
                  className="h-10 bg-background pl-9 pr-9" />
                {search && <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => setSearch("")} aria-label="Clear search"><X className="h-4 w-4" /></button>}
              </div>
              {tags.length > 0 && (
                <select aria-label="Filter by mailbox tag" value={tag} onChange={(e) => setTag(e.target.value)}
                  className="h-10 min-w-0 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:max-w-[12rem]">
                  <option value="">All tags</option>
                  {tags.map((name) => <option key={name}>{name}</option>)}
                </select>
              )}
            </div>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Mailbox view">
              {([
                ["all", "Current mailboxes", scoped.filter((row) => !row.retired).length],
                ["ready", "Ready", scoped.filter((row) => row.reason === null).length],
                ["selected", "Selected", scoped.filter(({ mailbox }) => draft.has(mailbox.id)).length + (!filter && !tag ? missing : 0)],
                ["attention", "Needs attention", scoped.filter((row) => !row.retired && row.reason !== null).length],
                ["retired", "Retired", scoped.filter((row) => row.retired).length],
              ] as const).filter(([key, , count]) => key !== "retired" || count > 0 || view === "retired").map(([key, label, count]) => (
                <Button type="button" key={key} variant={view === key ? "secondary" : "ghost"} size="sm"
                  aria-pressed={view === key} className={cn("h-8 gap-1.5 px-2 text-xs", view === key && "ring-1 ring-border")}
                  onClick={() => setView(key)}>
                  {label}<span className="tabular-nums text-muted-foreground">{count.toLocaleString()}</span>
                </Button>
              ))}
            </div>
          </div>

          <div className="px-4 pt-3 sm:px-7">
            <details className="rounded-md border bg-muted/20 px-2.5 py-1 text-xs">
              <summary className="cursor-pointer rounded py-1 font-medium focus-visible:ring-2 focus-visible:ring-ring">Saved pools</summary>
              <div className="mt-1 flex flex-wrap items-center gap-2 pb-1">
                {presets.length > 0 && <>
                  <select aria-label="Choose a saved pool" value={presetId} onChange={(event) => setPresetId(event.target.value)}
                    className="h-8 min-w-0 max-w-48 rounded border border-input bg-background px-2">
                    <option value="">Choose a pool…</option>
                    {presets.map((pool) => <option key={pool.id} value={pool.id}>{pool.name}</option>)}
                  </select>
                  <Button type="button" variant="outline" size="sm" className="h-8" disabled={!preset || isPending || isError}
                    onClick={() => {
                      if (!preset) return;
                      const saved = new Set(preset.mailbox_ids);
                      const next = new Set(rows.filter(({ mailbox, reason }) =>
                        saved.has(mailbox.id) && (reason === null || draft.has(mailbox.id)),
                      ).map(({ mailbox }) => mailbox.id));
                      const skipped = saved.size - next.size;
                      setDraft(next);
                      setPresetNotice(skipped ? `${skipped.toLocaleString()} unavailable mailboxes weren’t added.` : "Saved pool loaded into the draft.");
                      setSearch(""); setTag(""); setView("selected");
                      bodyRef.current?.scrollTo({ top: 0, behavior: "instant" });
                    }}>Replace draft</Button>
                </>}
                <Button type="button" variant="ghost" size="sm" className="h-8"
                  disabled={readySelected.length === 0} onClick={() => setSavePreset(true)}>Save ready selection as preset</Button>
              </div>
              {presetNotice && <p role="status" className="pb-1 text-muted-foreground">{presetNotice}</p>}
            </details>
          </div>
          <div className="px-4 sm:px-7">
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 border-b py-1.5">
              <p className="text-xs text-muted-foreground">{visible.length.toLocaleString()} mailboxes · {domains.length.toLocaleString()} domains</p>
              {bulkIds.length > 0 && (
                <Button type="button" variant="ghost" size="sm" className="h-8 px-2 text-xs"
                  onClick={() => change(bulkIds, view !== "selected")}>
                  {view === "selected" ? "Remove" : "Add"} {bulkIds.length.toLocaleString()} {view === "selected" ? "shown" : "ready"}
                </Button>
              )}
            </div>
            {(isPending || (!retiredDomains && !retiredError)) ? <p role="status" className="py-6 text-sm text-muted-foreground">Loading mailboxes…</p> :
              (isError || retiredError) ? <div role="alert" className="space-y-2 py-6 text-sm">
                <p>Couldn’t load your mailboxes.</p>
                <Button type="button" variant="outline" size="sm" onClick={() => { void refetch(); void refetchRetired(); }}>Try again</Button>
              </div> : (
                <div className="space-y-2 py-3">
                  {view === "retired" && <p className="text-xs text-muted-foreground">These inboxes are kept for reference and can’t be added to sending rotation.</p>}
                  {view === "selected" && missing > 0 && !filter && !tag && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                      <span>{missing.toLocaleString()} selected mailboxes are no longer in this workspace.</span>
                      <Button type="button" variant="outline" size="sm" onClick={() => change(
                        [...draft].filter((senderId) => !selected.some(({ mailbox }) => mailbox.id === senderId)), false,
                      )}>Remove missing</Button>
                    </div>
                  )}
                  {!domains.length && !(view === "selected" && missing && !filter && !tag) && (
                    <div className="flex flex-col items-center rounded-xl border border-dashed px-4 py-8 text-center">
                      <Inbox className="mb-2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
                      <p className="text-sm font-medium">{view === "selected" && !filter && !tag ? "No mailboxes selected" : "No matching mailboxes"}</p>
                      <p className="mt-1 text-xs text-muted-foreground">Change the search or switch views to find senders.</p>
                    </div>
                  )}
                  {domains.map(([domain, group]) => {
                    const open = openDomains[domain] ?? (filter.length > 0 && group.length <= 10);
                    const picked = group.filter(({ mailbox }) => draft.has(mailbox.id));
                    const groupBulk = group.filter(({ mailbox, reason }) =>
                      view === "selected" ? draft.has(mailbox.id) : reason === null && !draft.has(mailbox.id),
                    );
                    const count = rowLimits[domain] ?? 30;
                    const expandedId = `${id}-${domain}`;
                    return (
                      <div key={domain} className="rounded-lg border bg-card">
                        <div className="flex min-h-14 items-center justify-between gap-1">
                          <button type="button" aria-expanded={open} aria-controls={open ? expandedId : undefined}
                            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 py-2.5 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                            onClick={() => setOpenDomains((previous) => ({ ...previous, [domain]: !open }))}>
                            {open ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />}
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium" title={domain}>{domain}</span>
                              <span className="block text-xs tabular-nums text-muted-foreground">{picked.length.toLocaleString()} / {group.length.toLocaleString()} shown selected</span>
                            </span>
                          </button>
                          {groupBulk.length > 0 && (
                            <Button type="button" variant="outline" size="sm" className="mr-2 h-8 shrink-0 px-2 text-xs"
                              aria-label={`${view === "selected" ? "Remove" : "Add"} ${groupBulk.length} for ${domain}`}
                              onClick={() => change(groupBulk.map(({ mailbox }) => mailbox.id), view !== "selected")}>
                              {view === "selected" ? "Remove" : "Add"} {groupBulk.length}
                            </Button>
                          )}
                        </div>
                        {open && (
                          <div id={expandedId} className="divide-y border-t">
                            {group.slice(0, count).map(({ mailbox, reason, retired, remaining: left }) => {
                              const checked = draft.has(mailbox.id);
                              return (
                                <label key={mailbox.id} className={cn("flex min-h-12 items-center gap-2 px-2.5 py-2 sm:gap-3 sm:px-4", checked && "bg-muted/40", reason && !checked ? "cursor-not-allowed" : "cursor-pointer hover:bg-muted/50")}>
                                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-primary"
                                    checked={checked} disabled={!!reason && !checked}
                                    aria-label={mailbox.email_address} onChange={() => change([mailbox.id], !checked)} />
                                  <span className="min-w-0 flex-1 break-all text-sm" title={mailbox.email_address}>{mailbox.email_address}</span>
                                  <span className={cn("max-w-[35%] shrink-0 text-right text-xs", reason && !retired ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
                                    {reason ?? (left > 0 ? `${left.toLocaleString()} left today` : "At daily limit")}
                                  </span>
                                </label>
                              );
                            })}
                            {count < group.length && (
                              <Button type="button" variant="ghost" size="sm" className="m-2 text-xs"
                                onClick={() => setRowLimits((prev) => ({ ...prev, [domain]: count + 30 }))}>
                                Show {Math.min(30, group.length - count)} more
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
          </div>
        </div>

        <footer className="shrink-0 space-y-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-7">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div aria-live="polite" className="min-w-0 space-y-0.5">
              <p className="text-sm font-semibold tabular-nums">{draft.size.toLocaleString()} selected
                {(added > 0 || removed > 0) && <span className="pl-2 text-xs font-normal text-muted-foreground">+{added.toLocaleString()} / −{removed.toLocaleString()}</span>}
              </p>
              <p className="text-xs text-muted-foreground">
                {remaining.toLocaleString()} left today · {capacity.toLocaleString()} configured / day
              </p>
              {attention > 0 && !isPending && !isError && (
                <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" /> {attention.toLocaleString()} selected unavailable for sending
                </p>
              )}
              {retiredSelected > 0 && retiredDomains && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Archive className="h-3 w-3" aria-hidden="true" /> {retiredSelected.toLocaleString()} selected but retired</p>}
              {removed > 0 && !switchingMode && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Follow-ups on removed inboxes will wait, not switch senders.
                </p>
              )}
              {draft.size === 0 && !isPending && !isError && <p className="text-xs text-muted-foreground">Choose at least one ready mailbox.</p>}
            </div>
            <div className="ml-auto flex shrink-0 gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
              <Button type="button" variant="cta" size="sm"
                disabled={isPending || isError || !retiredDomains || readySelected.length === 0 || (!switchingMode && sameSenderSelection(original, draft))}
                onClick={() => onApply([...draft])}>Apply selection</Button>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground [@media(max-height:30rem)]:sr-only">
            {fleetError ? "Domain holds couldn’t be checked here. Sending still checks them." : "Mailbox counts are shared across sequences and don’t override this sequence’s sending limit."}
          </p>
        </footer>
        {savePreset && <SaveMailboxSetDialog open onOpenChange={setSavePreset} mailboxIds={readySelected.map(({ mailbox }) => mailbox.id)} existingSetId={null} />}
      </SheetContent>
    </Sheet>
  );
}
