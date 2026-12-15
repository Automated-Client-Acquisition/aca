import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Check, ChevronsUpDown, Loader2, Repeat, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import {
  useAutomations, useCampaignStartPreview, useFollowSegmentWithSequence, useStartCampaignForPeople,
  type Automation, type CampaignSkipReason,
} from "@/hooks/useAutomations";
import { useEmailEnrollmentPreview } from "@/hooks/useEmailEnrollmentPreview";
import { useBulkEnrollLeads } from "@/hooks/useEmailEnrollments";
import { BACKGROUND_ENROLL_THRESHOLD, useStartEmailEnrollmentJob } from "@/hooks/useEmailEnrollmentJobs";
import { getEmailEnrollmentReasons } from "@/lib/email-enrollment-result";
import { AutomationStatusBadge, channelSummary } from "@/components/automations/automation-meta";

const nf = new Intl.NumberFormat();
/** start_campaign_for_people adds a segment inline up to this size; bigger runs in the background. */
const INLINE_SEGMENT_MAX = 25_000;

const CAMPAIGN_REASON: Record<CampaignSkipReason, string> = {
  already_here: "Already in this automation",
  in_other: "In another automation",
  no_channel: "No email, LinkedIn or phone",
  suppressed: "Unsubscribed or bounced",
  excluded: "On one of its exclusion lists",
  filtered_out: "Outside its filters",
  awaiting_pipeline: "Not approved by lead processing yet",
  not_found: "No longer in your contacts",
};

export interface StartSegment {
  id: string;
  name: string;
  lead_count?: number | null;
  is_smart?: boolean | null;
}

/**
 * The one door for starting people on an automation: from a selection (one time)
 * or a segment (everyone who joins, or just the people in it now). The counts come
 * from the same check the start runs, so "will start" is what starts.
 */
export function StartAutomationDialog({ open, onOpenChange, contactIds, segment, onComplete }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** A hand-picked selection. Ignored when a segment is given. */
  contactIds?: string[];
  segment?: StartSegment | null;
  onComplete?: () => void;
}) {
  const { hasFeature } = useFeatureAccess();
  const { data: automations, isLoading } = useAutomations();
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mode, setMode] = useState<"follow" | "once">("follow");

  useEffect(() => { if (!open) { setPickedId(null); setMode("follow"); } }, [open]);

  const options = useMemo(() => (automations ?? []).filter((a) =>
    a.status !== "done"
    && ((a.kind === "campaign" && hasFeature("linkedin_campaigns")) || (a.kind === "sequence" && hasFeature("email_campaigns"))),
  ).sort((a, b) => (a.status === "live" ? 0 : 1) - (b.status === "live" ? 0 : 1) || a.name.localeCompare(b.name)), [automations, hasFeature]);
  const picked: Automation | null = options.find((a) => a.id === pickedId) ?? null;

  const fromSegment = !!segment;
  const people = fromSegment ? (segment!.lead_count ?? 0) : (contactIds?.length ?? 0);
  // A segment past the inline cap can only start in the background, which "everyone who joins" does.
  const tooBigForOnce = fromSegment && people > INLINE_SEGMENT_MAX;
  const follow = fromSegment && (mode === "follow" || tooBigForOnce);

  // Campaign preview: the server's own check.
  const campaignSource = fromSegment ? { listId: segment!.id } : { contactIds };
  const campaignPreview = useCampaignStartPreview(picked?.kind === "campaign" ? picked.id : null, campaignSource, open && picked?.kind === "campaign");

  // Sequence preview: enroll-leads dry run. Past the background size it can't finish in time, so it's skipped.
  const seqBackground = people > BACKGROUND_ENROLL_THRESHOLD;
  const seqAudience = useMemo(() => (fromSegment ? { listIds: [segment!.id] } : { contactIds }), [fromSegment, segment, contactIds]);
  const seqPreview = useEmailEnrollmentPreview(picked?.kind === "sequence" ? picked.id : null, seqAudience, open && picked?.kind === "sequence" && !seqBackground);

  const startCampaign = useStartCampaignForPeople();
  const followSequence = useFollowSegmentWithSequence();
  const enrollNow = useBulkEnrollLeads();
  const enrollJob = useStartEmailEnrollmentJob();
  const pending = startCampaign.isPending || followSequence.isPending || enrollNow.isPending || enrollJob.isPending;

  // What the box shows: will start, and who is skipped and why.
  const summary = useMemo(() => {
    if (!picked) return null;
    if (picked.kind === "campaign") {
      const d = campaignPreview.data;
      if (!d) return null;
      const reasons = (Object.entries(d.reasons) as Array<[CampaignSkipReason, number]>)
        .filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])
        .map(([k, n]) => ({ key: k, label: CAMPAIGN_REASON[k] ?? k, count: n }));
      return { eligible: d.eligible, about: d.estimated, reasons };
    }
    if (seqBackground) return { eligible: people, about: true, reasons: [], unchecked: true };
    const d = seqPreview.data;
    if (!d) return null;
    return { eligible: d.eligible, about: false, reasons: getEmailEnrollmentReasons(d).map((r) => ({ key: r.key, label: r.label, count: r.count })) };
  }, [picked, campaignPreview.data, seqPreview.data, seqBackground, people]);

  const previewLoading = picked?.kind === "campaign" ? campaignPreview.isFetching : picked?.kind === "sequence" && !seqBackground ? seqPreview.isFetching : false;
  const previewError = picked?.kind === "campaign" ? campaignPreview.error : picked?.kind === "sequence" ? seqPreview.error : null;
  // Following a segment is worth it even when nobody can start today: new joiners will.
  const canStart = !!picked && !pending && !previewLoading && !previewError && (follow || (summary?.eligible ?? 0) > 0);

  const start = async () => {
    if (!picked || !canStart) return;
    try {
      if (picked.kind === "campaign") {
        const r = await startCampaign.mutateAsync({ campaignId: picked.id, ...campaignSource, follow });
        if (r.queued) {
          toast.success(`${picked.name} takes everyone in ${segment?.name}`, { description: "It adds the people here in the background over the next few minutes, then everyone who joins." });
        } else {
          toast.success(`${nf.format(r.started)} ${r.started === 1 ? "person" : "people"} started on ${picked.name}`,
            r.following ? { description: `Everyone who joins ${segment?.name} starts too.` } : undefined);
        }
      } else if (fromSegment) {
        if (follow) await followSequence.mutateAsync({ sequenceId: picked.id, listId: segment!.id });
        // The people in the segment now: a background job handles any size.
        await enrollJob.mutateAsync({ sequence_id: picked.id, list_ids: [segment!.id] });
      } else if (seqBackground) {
        await enrollJob.mutateAsync({ sequence_id: picked.id, contact_ids: contactIds });
      } else {
        const r = await enrollNow.mutateAsync({ sequence_id: picked.id, lead_ids: contactIds });
        toast.success(`${nf.format(r.enrolled)} ${r.enrolled === 1 ? "person" : "people"} started on ${picked.name}`);
      }
      onComplete?.();
      onOpenChange(false);
    } catch {
      // Each mutation reports its own error; keep the dialog open to retry.
    }
  };

  const eligible = summary?.eligible ?? 0;
  const startLabel = !picked ? "Start"
    : follow && !summary ? "Start"
    : summary?.unchecked ? `Start up to ${nf.format(eligible)} people`
    : `Start ${summary?.about ? "about " : ""}${nf.format(eligible)} ${eligible === 1 ? "person" : "people"}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Start an automation</DialogTitle>
          <DialogDescription>
            {fromSegment
              ? <>{nf.format(people)} {people === 1 ? "person" : "people"} from the segment <span className="font-medium text-foreground">{segment!.name}</span></>
              : <>{nf.format(people)} selected {people === 1 ? "person" : "people"}</>}
          </DialogDescription>
        </DialogHeader>

        {/* Automation picker */}
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Automation</span>
          <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" role="combobox" aria-expanded={pickerOpen} className="h-auto min-h-10 w-full justify-between px-3 py-2 font-normal">
                {picked ? (
                  <span className="flex min-w-0 flex-col items-start text-left">
                    <span className="truncate font-medium">{picked.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{channelSummary(picked)}</span>
                  </span>
                ) : <span className="text-muted-foreground">{isLoading ? "Loading automations…" : "Pick an automation"}</span>}
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search automations" />
                <CommandList className="max-h-72">
                  <CommandEmpty>No automation matches.</CommandEmpty>
                  <CommandGroup>
                    {options.map((a) => (
                      <CommandItem key={a.id} value={`${a.name} ${a.id}`} onSelect={() => { setPickedId(a.id); setPickerOpen(false); }} className="gap-2">
                        <Check className={cn("h-4 w-4 shrink-0", a.id === pickedId ? "opacity-100" : "opacity-0")} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{a.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{channelSummary(a)}</span>
                        </span>
                        <AutomationStatusBadge status={a.status} />
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>

        {/* Once or always, for a segment */}
        {fromSegment && (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Who starts">
            {([
              { v: "follow" as const, icon: Repeat, title: "Everyone who joins", d: "Now and from now on" },
              { v: "once" as const, icon: UserCheck, title: `Just these ${nf.format(people)}`, d: tooBigForOnce ? "Too many to start at once" : "One time" },
            ]).map((o) => {
              const on = (o.v === "follow") === follow;
              const disabled = o.v === "once" && tooBigForOnce;
              return (
                <button key={o.v} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => setMode(o.v)}
                  className={cn("flex items-start gap-2.5 rounded-lg border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                    on ? "border-foreground/50 bg-muted/60 ring-1 ring-foreground/20" : "hover:border-foreground/25")}>
                  <o.icon className={cn("mt-0.5 h-4 w-4 shrink-0", on ? "text-foreground" : "text-muted-foreground")} />
                  <span className="min-w-0"><span className="block text-sm font-medium">{o.title}</span><span className="block text-xs text-muted-foreground">{o.d}</span></span>
                </button>
              );
            })}
          </div>
        )}

        {/* Who starts and who is skipped */}
        {picked && (
          <div className="space-y-2">
            {previewLoading ? (
              <div className="flex items-center gap-2 rounded-lg border px-3 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking who can start…</div>
            ) : previewError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {(previewError as Error).message}
              </div>
            ) : summary ? (
              <>
                <div className={cn("rounded-lg border px-3 py-2.5", eligible > 0 ? "border-emerald-500/30 bg-emerald-500/10" : "bg-muted/40")}>
                  <span className={cn("text-sm font-semibold", eligible > 0 ? "text-emerald-800 dark:text-emerald-300" : "text-muted-foreground")}>
                    {summary.unchecked ? `Up to ${nf.format(eligible)} will start` : `${summary.about ? "About " : ""}${nf.format(eligible)} will start`}
                  </span>
                  {summary.unchecked && <p className="mt-0.5 text-xs text-muted-foreground">Too many to check first. Anyone who can't start is skipped as they go.</p>}
                  {summary.about && !summary.unchecked && <p className="mt-0.5 text-xs text-muted-foreground">Estimated from a sample of this segment.</p>}
                </div>
                {summary.reasons.length > 0 && (
                  <ul className="divide-y rounded-lg border text-sm">
                    {summary.reasons.map((r) => (
                      <li key={r.key} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="text-muted-foreground">{r.label}</span>
                        <span className="tabular-nums">{summary.about ? "~" : ""}{nf.format(r.count)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}
            {picked.status !== "live" && (
              <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {picked.status === "paused" ? "This automation is paused. People wait until you resume it." : "This automation is a draft. People wait until you start it."}
              </p>
            )}
            {follow && <p className="text-xs text-muted-foreground">Anyone who joins {segment?.name} later starts on their own.</p>}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>Cancel</Button>
          <Button variant="cta" onClick={start} disabled={!canStart}>
            {pending && <Loader2 className="h-4 w-4 animate-spin" />} {startLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
