import { useId, useMemo, useRef, useState } from "react";
import { AlertCircle, Archive, ArrowRight, Inbox, SlidersHorizontal, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useEmailFleetDemand } from "@/hooks/useEmailFleetDemand";
import { useEmailMailboxes } from "@/hooks/useEmailMailboxes";
import { useRetiredSenderDomains } from "@/hooks/useRetiredSenderDomains";
import { useMailboxSets } from "@/hooks/useMailboxSets";
import { effectiveDailyLimit } from "@/lib/fleet-demand";
import { parseSenderDailyLimit, removedSenderCount, summarizeSenderPreference } from "@/lib/sequence-sender-groups";
import { DEFAULT_MAILBOX_SELECTION, type EmailSequenceSettings, type MailboxSelectionConfig } from "@/types/email";
import { SequenceSenderPicker } from "./SequenceSenderPicker";

type Props = {
  settings: EmailSequenceSettings;
  sequenceId?: string;
  onChange: (update: Partial<EmailSequenceSettings>) => void;
};

type Summary = ReturnType<typeof summarizeSenderPreference>;
const fmt = (n: number) => n.toLocaleString();
const field = "h-10 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function SenderMetrics({ summary }: { summary: Summary }) {
  return (
    <dl className="grid grid-cols-2 gap-2 min-[540px]:grid-cols-4">
      {([
        ["Ready inboxes", fmt(summary.ready)],
        ["Paused inboxes", fmt(summary.paused)],
        ["Daily ceiling", fmt(summary.ceiling)],
        ["Shared slots left", fmt(summary.sharedRemaining)],
      ] as const).map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-lg bg-muted/50 px-3 py-2.5">
          <dt className="text-xs leading-tight text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
      {summary.retired > 0 && <div className="col-span-full flex flex-wrap items-baseline gap-x-2 gap-y-1 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
        <dt className="inline-flex items-center gap-1.5"><Archive className="h-3.5 w-3.5" aria-hidden="true" /> Retired · excluded</dt>
        <dd className="font-semibold tabular-nums text-foreground">{fmt(summary.retired)}</dd>
        <dd>Kept for reference. Not part of the sending pool.</dd>
      </div>}
    </dl>
  );
}

export function SequenceSenderGroups({ settings, sequenceId, onChange }: Props) {
  const { data: mailboxes, isError: mailboxesError, refetch: refetchMailboxes } = useEmailMailboxes();
  const { data: fleet, isError: fleetError, refetch: refetchFleet } = useEmailFleetDemand({ sequenceId });
  const { ids: retiredDomains, isError: retiredError, refetch: refetchRetired } = useRetiredSenderDomains();
  const [dialog, setDialog] = useState<"group" | "custom" | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const rule = settings.mailbox_selection ?? DEFAULT_MAILBOX_SELECTION;
  const isAuto = rule.mode === "auto";
  const legacy = !isAuto && !settings.mailbox_ids.length;
  const dailyLimit = effectiveDailyLimit(settings);
  const blocked = useMemo(() => new Set(fleet?.blocked_domain_ids ?? []), [fleet]);
  const summary = useMemo(() => mailboxes && fleet && retiredDomains
    ? summarizeSenderPreference(mailboxes, blocked, settings, dailyLimit, retiredDomains)
    : null, [mailboxes, fleet, blocked, settings, dailyLimit, retiredDomains]);
  const title = isAuto
    ? (rule.tags?.length ? rule.tags.join(rule.tag_match === "all" ? " + " : " or ") : "All eligible inboxes")
    : legacy ? "Workspace inboxes" : rule.saved_group?.name || "Custom inboxes";

  const open = (next: "group" | "custom", button: HTMLElement) => {
    opener.current = button;
    setDialog(next);
  };
  return (
    <>
      <section aria-label="Current sender group" className="min-w-0 rounded-xl border bg-card">
        <div className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <div className="shrink-0 rounded-lg bg-primary/10 p-2.5 text-primary">
                {isAuto ? <Tags className="h-5 w-5" aria-hidden="true" /> : <Inbox className="h-5 w-5" aria-hidden="true" />}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Current sender group</p>
                <h4 className="mt-0.5 break-words text-lg font-semibold leading-tight">{title}</h4>
                <p className="mt-1 text-sm text-muted-foreground">
                  {legacy ? "Workspace default" : isAuto ? "Live rule · membership updates automatically"
                    : `Fixed list · ${fmt(new Set(settings.mailbox_ids).size)} ${settings.mailbox_ids.length === 1 ? "inbox" : "inboxes"}`}
                </p>
              </div>
            </div>
            <Button type="button" onClick={(event) => open("group", event.currentTarget)} className="gap-2">
              {legacy ? "Choose group" : "Change group"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {summary && !legacy ? <SenderMetrics summary={summary} /> : null}
          {legacy ? <p className="text-sm text-muted-foreground">This sequence doesn’t have a dedicated list yet. Choose a group to control which inboxes it can use.</p>
            : !summary ? <p role="status" className="text-sm text-muted-foreground">
              {mailboxesError || fleetError || retiredError ? "Sender availability couldn’t load." : "Checking sender availability…"}
              {(mailboxesError || fleetError || retiredError) && <Button type="button" variant="link" size="sm" onClick={() => { void refetchMailboxes(); void refetchFleet(); void refetchRetired(); }}>Retry</Button>}
            </p>
            : <div className="space-y-1 text-xs leading-relaxed text-muted-foreground">
              {!summary.ready && <p className="font-medium text-amber-700 dark:text-amber-400">No eligible inboxes. New sends will wait.</p>}
              {summary.otherUnavailable > 0 && <p>{fmt(summary.otherUnavailable)} other {summary.otherUnavailable === 1 ? "inbox needs" : "inboxes need"} attention.</p>}
              {summary.allocated < summary.ready && <p>{fmt(summary.allocated)} ready inboxes are sized for new sends; existing threads keep their original sender.</p>}
              <p>Shared slots aren’t reserved for this sequence. Schedule and routing rules can reduce actual volume.</p>
            </div>}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-3 sm:px-5">
          <p className="text-xs text-muted-foreground">Existing follow-ups wait for their original inbox.</p>
          <Button type="button" variant="ghost" size="sm" className="h-auto gap-1.5 px-2 py-1.5"
            onClick={(event) => open("custom", event.currentTarget)}>
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" /> Customize inboxes
          </Button>
        </div>
      </section>
      {dialog === "group" && (
        <ChangeSenderGroup settings={settings} mailboxes={mailboxes} blocked={fleet ? blocked : null} retiredDomains={retiredDomains}
          opener={opener.current} onClose={() => setDialog(null)}
          onApply={(update) => { onChange(update); setDialog(null); }} />
      )}
      {dialog === "custom" && (
        <SequenceSenderPicker
          selectedIds={isAuto ? [] : settings.mailbox_ids}
          sequenceId={sequenceId} switchingMode={isAuto} opener={opener.current} onClose={() => setDialog(null)}
          onApply={(ids) => {
            if (!ids.length) return;
            onChange({ mailbox_ids: ids, mailbox_selection: { ...rule, mode: "manual", saved_group: null } });
            setDialog(null);
          }} />
      )}
    </>
  );
}

function ChangeSenderGroup({ settings, mailboxes, blocked, retiredDomains, opener, onClose, onApply }: {
  settings: EmailSequenceSettings;
  mailboxes?: ReturnType<typeof useEmailMailboxes>["data"];
  blocked: ReadonlySet<string> | null;
  retiredDomains: ReadonlySet<string> | null;
  opener: HTMLElement | null;
  onClose: () => void;
  onApply: Props["onChange"];
}) {
  const saved = settings.mailbox_selection ?? DEFAULT_MAILBOX_SELECTION;
  const { data: groups = [], isPending, isError, refetch } = useMailboxSets();
  const [mode, setMode] = useState<"fixed" | "auto">(saved.mode === "auto" ? "auto" : "fixed");
  const hasFixedList = saved.mode !== "auto" && settings.mailbox_ids.length > 0;
  const [groupId, setGroupId] = useState(hasFixedList ? "current" : "");
  const keepFixedList = groupId === "current" && hasFixedList;
  const [tags, setTags] = useState(saved.mode === "auto" ? (saved.tags ?? []) : []);
  const [tagMatch, setTagMatch] = useState(saved.tag_match);
  const [allowAll, setAllowAll] = useState(saved.mode === "auto" && !saved.tags?.length);
  const [limit, setLimit] = useState(() => String(effectiveDailyLimit(settings) ?? ""));
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const availableTags = useMemo(() => [...new Set([...(mailboxes ?? []).flatMap((mailbox) => mailbox.tags ?? []), ...tags])]
    .sort((a, b) => a.localeCompare(b)), [mailboxes, tags]);
  const group = groups.find((candidate) => candidate.id === groupId);
  const knownIds = useMemo(() => new Set((mailboxes ?? []).map((mailbox) => mailbox.id)), [mailboxes]);
  const fixedIds = keepFixedList ? [...settings.mailbox_ids]
    : [...new Set(group?.mailbox_ids ?? [])].filter((senderId) => knownIds.has(senderId));
  const missing = new Set(group?.mailbox_ids ?? []).size - fixedIds.length;
  const parsedLimit = limit === "" ? null : parseSenderDailyLimit(limit);
  const config: MailboxSelectionConfig = mode === "auto"
    ? { mode: "auto", daily_target: parsedLimit ?? null, tags, tag_match: tagMatch, saved_group: null }
    : { ...saved, mode: "manual", daily_target: null, saved_group: keepFixedList ? saved.saved_group : group ? { id: group.id, name: group.name } : null };
  const proposal = { mailbox_ids: mode === "auto" ? settings.mailbox_ids : fixedIds, mailbox_selection: config };
  const canPreview = !!(mailboxes && blocked && retiredDomains && parsedLimit !== undefined &&
    (mode === "auto" ? tags.length || allowAll : fixedIds.length));
  const preview = canPreview && mailboxes && blocked && retiredDomains
    ? summarizeSenderPreference(mailboxes, blocked, proposal, parsedLimit ?? null, retiredDomains) : null;
  const removed = preview && mailboxes ? removedSenderCount(mailboxes, settings, proposal) : 0;
  // A mode/rule change can affect old thread anchors even if a deleted inbox is
  // absent from the current workspace list; don't promise an exact lead count.
  const warnThreads = !!preview && (removed > 0 ||
    (saved.mode !== config.mode) ||
    (config.mode === "auto" && (config.tag_match !== saved.tag_match ||
      [...config.tags].sort().join("\0") !== [...(saved.tags ?? [])].sort().join("\0"))));

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right"
        onOpenAutoFocus={(event) => { if (heading.current) { event.preventDefault(); heading.current.focus({ preventScroll: true }); } }}
        onCloseAutoFocus={(event) => { if (opener?.isConnected) { event.preventDefault(); opener.focus({ preventScroll: true }); } }}
        className="flex h-[100dvh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
          <SheetHeader className="border-b px-4 pb-4 pt-5 pr-12 text-left sm:px-6 sm:pr-12">
            <SheetTitle ref={heading} tabIndex={-1} className="text-xl outline-none">Change sender group</SheetTitle>
            <SheetDescription>Choose who can send from this sequence. Changes are saved together when you apply.</SheetDescription>
          </SheetHeader>
          <div className="space-y-5 px-4 py-5 sm:px-6">
            <fieldset className="grid grid-cols-1 gap-2 min-[450px]:grid-cols-2">
              <legend className="mb-2 text-sm font-medium">Group type</legend>
              {([
                ["fixed", "Use a saved group", "Copy a fixed list into this sequence."],
                ["auto", "Use matching tags", "Update the pool as matching inboxes change."],
              ] as const).map(([value, name, hint]) => (
                <label key={value} className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                  <input type="radio" name={id} value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1 shrink-0 accent-primary" />
                  <span><span className="block text-sm font-medium">{name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span></span>
                </label>
              ))}
            </fieldset>
            {mode === "fixed" ? (
              <div className="space-y-2">
                <label htmlFor={id + "-group"} className="block text-sm font-medium">Saved group</label>
                {isPending ? <p role="status" className="text-sm text-muted-foreground">Loading saved groups…</p>
                  : isError ? <p role="alert" className="text-sm">Couldn’t load groups. <Button type="button" variant="link" size="sm" onClick={() => void refetch()}>Retry</Button></p>
                  : groups.length === 0 && !hasFixedList ? <p className="text-sm text-muted-foreground">No saved groups yet. You can save one under Customize inboxes, or use matching tags now.</p>
                  : <select id={id + "-group"} className={field} value={groupId} onChange={(event) => setGroupId(event.target.value)}>
                    <option value="">Choose a group…</option>
                    {hasFixedList && <option value="current">Keep current fixed list</option>}
                    {groups.map((item) => <option key={item.id} value={item.id}>{item.name} · {fmt(item.mailbox_ids.length)} inboxes</option>)}
                  </select>}
                {group?.description && <p className="break-words text-xs text-muted-foreground">{group.description}</p>}
                {group && mailboxes && missing > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{fmt(missing)} no longer in the workspace; {fixedIds.length ? "they won’t be added." : "choose a different group."}</p>}
              </div>
            ) : (
              <div className="space-y-2">
                <label htmlFor={id + "-tag"} className="block text-sm font-medium">Mailbox tags</label>
                <select id={id + "-tag"} className={field} value="" onChange={(event) => {
                  const value = event.target.value;
                  if (value) { setTags((current) => [...current, value]); setAllowAll(false); }
                }}>
                  <option value="">Add a tag…</option>
                  {availableTags.filter((tag) => !tags.includes(tag)).map((tag) => <option key={tag}>{tag}</option>)}
                </select>
                {tags.length ? (
                  <ul aria-label="Selected tags" className="flex flex-wrap gap-2">
                    {tags.map((tag) => <li key={tag} className="max-w-full">
                      <Button type="button" variant="outline" size="sm" className="h-auto max-w-full whitespace-normal break-all text-left"
                        aria-label={`Remove tag ${tag}`} onClick={() => setTags((current) => current.filter((value) => value !== tag))}>{tag} ×</Button>
                    </li>)}
                  </ul>
                ) : <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1 accent-primary" checked={allowAll} onChange={(event) => setAllowAll(event.target.checked)} />
                  Use all eligible inboxes instead
                </label>}
                {tags.length > 1 && <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor={id + "-match"} className="text-sm">Match</label>
                  <select id={id + "-match"} className={field} value={tagMatch} onChange={(event) => setTagMatch(event.target.value === "all" ? "all" : "any")}>
                    <option value="any">Any selected tag</option>
                    <option value="all">All selected tags</option>
                  </select>
                </div>}
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor={id + "-limit"} className="block text-sm font-medium">Sequence daily limit</label>
              <Input id={id + "-limit"} className="max-w-52" inputMode="numeric" maxLength={10} placeholder="No sequence limit"
                value={limit} onChange={(event) => setLimit(event.target.value)} aria-invalid={parsedLimit === undefined} aria-describedby={id + "-limit-hint"} />
              <p id={id + "-limit-hint"} className="text-xs text-muted-foreground">
                {parsedLimit === undefined ? "Enter a positive whole number, or leave blank for no sequence limit."
                  : "Leave blank to use only mailbox limits. This number is a ceiling, not a reservation."}
              </p>
            </div>
            {preview && <section aria-label="Preview before applying" aria-live="polite" className="space-y-3 rounded-xl border p-3 sm:p-4">
              <h4 className="text-sm font-semibold">After applying</h4>
              <SenderMetrics summary={preview} />
              {!preview.ready && <p className="text-sm font-medium text-amber-700 dark:text-amber-400">No eligible inboxes. New sends will wait until an inbox is ready.</p>}
              {preview.otherUnavailable > 0 && <p className="text-xs text-muted-foreground">{fmt(preview.otherUnavailable)} other {preview.otherUnavailable === 1 ? "inbox needs" : "inboxes need"} attention.</p>}
              {warnThreads && <div className="flex gap-2 rounded-md bg-amber-500/10 p-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{removed > 0 && <strong>{fmt(removed)} {removed === 1 ? "inbox" : "inboxes"} no longer in the pool. </strong>}
                  Follow-ups on excluded inboxes will wait. Existing threads won’t switch senders automatically.</p>
              </div>}
            </section>}
            {(!mailboxes || !blocked || !retiredDomains) && <p role="status" className="text-xs text-muted-foreground">Sender availability must load before you can apply a group.</p>}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 sm:px-6">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={!preview} onClick={() => {
            if (preview && parsedLimit !== undefined) onApply({ ...proposal, daily_limit: parsedLimit });
          }}>Apply sender group</Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
