import { useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NewSequenceDialog, type NewSequenceChoice } from "@/components/email/NewSequenceDialog";
import { STARTS_WHEN, StepChain } from "@/components/automations/automation-meta";
import { AUTOMATION_TEMPLATES, TEMPLATE_GROUPS, type AutomationTemplate, type TemplateGroup } from "@/components/automations/automation-templates";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { useCreateEmailSequence } from "@/hooks/useEmailSequences";
import { starterGraph, useCreateWorkflow } from "@/hooks/useWorkflows";
import type { EmailSequenceStep } from "@/types/email";
import { cn } from "@/lib/utils";

/** One "New automation" door: pick a play, it opens in the builder that runs it. */
export function NewAutomationDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate();
  const { hasFeature } = useFeatureAccess();
  const canCampaign = hasFeature("linkedin_campaigns");
  const canEmail = hasFeature("email_campaigns");
  const createSequence = useCreateEmailSequence();
  const createWorkflow = useCreateWorkflow();
  const [group, setGroup] = useState<TemplateGroup | "all">("all");
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Set while the sequence audience picker is open: the template's name and steps.
  const [seqDraft, setSeqDraft] = useState<{ name: string; steps: EmailSequenceStep[] } | null>(null);

  const templates = useMemo(
    () => AUTOMATION_TEMPLATES.filter((t) =>
      t.build.engine === "campaign" ? canCampaign : t.build.engine === "sequence" ? canEmail : true),
    [canCampaign, canEmail],
  );
  const shown = group === "all" ? templates : templates.filter((t) => t.group === group);
  const busy = createWorkflow.isPending || createSequence.isPending;

  const close = () => { setPendingId(null); onOpenChange(false); };

  const startWorkflow = (id: string, name: string, graph: ReturnType<typeof starterGraph>) => {
    setPendingId(id);
    createWorkflow.mutate({ name, graph }, {
      onSuccess: (w) => { close(); navigate(`/workflows/${w.id}`); },
      onSettled: () => setPendingId(null),
    });
  };

  const use = (t: AutomationTemplate) => {
    const b = t.build;
    if (b.engine === "workflow") return startWorkflow(t.id, t.title, b.graph());
    if (b.engine === "campaign") { close(); navigate(`/campaigns/new?template=${t.id}&section=sequence`); return; }
    setSeqDraft({ name: t.title, steps: b.steps() });
  };

  // The audience picker: a segment, a table, fed by a workflow, or blank.
  const startSequence = (c: NewSequenceChoice) => {
    const steps = seqDraft?.steps ?? [];
    const fallbackName = seqDraft?.name ?? "New Sequence";
    const input =
      c.kind === "list" ? { name: c.listName, lead_list_ids: [c.listId], auto_enroll_new_members: c.ongoing, steps }
      : c.kind === "table" ? { name: c.tableName, steps }
      : c.kind === "workflow" ? { name: "Workflow sequence", settings: { lead_source: "workflow" as const }, steps }
      : { name: fallbackName, steps };
    createSequence.mutate(input, {
      onSuccess: (data) => {
        setSeqDraft(null);
        close();
        navigate(c.kind === "table" ? `/email/sequences/${data.id}?tab=audience&tableSource=${c.tableId}` : `/email/sequences/${data.id}`);
      },
    });
  };

  const counts = (g: TemplateGroup) => templates.filter((t) => t.group === g).length;

  return (
    <>
      <Dialog open={open && !seqDraft} onOpenChange={onOpenChange}>
        <DialogContent className="flex h-[min(88vh,780px)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="space-y-1.5 px-6 pb-3 pt-6">
            <DialogTitle>New automation</DialogTitle>
            <DialogDescription>Start from a play. Every step can be changed, and you pick who it runs on when you start it.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap gap-1.5 px-6 pb-3" role="tablist" aria-label="Template groups">
            {[{ key: "all" as const, label: "All", n: templates.length }, ...TEMPLATE_GROUPS.map((g) => ({ ...g, n: counts(g.key) }))]
              .filter((g) => g.n > 0)
              .map((g) => (
                <button key={g.key} type="button" role="tab" aria-selected={group === g.key} onClick={() => setGroup(g.key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition",
                    group === g.key ? "border-foreground/50 bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}>
                  {g.label} <span className="ml-0.5 tabular-nums opacity-60">{g.n}</span>
                </button>
              ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto border-t bg-muted/20 px-6 py-4">
            <div className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => startWorkflow("blank", "Untitled automation", starterGraph("blank"))}
                className="group flex flex-col overflow-hidden rounded-xl border border-dashed border-foreground/25 bg-card/60 text-left transition hover:border-primary/60 hover:bg-card hover:shadow-sm disabled:opacity-60"
              >
                <span className="flex items-center gap-2 border-b border-dashed bg-muted/20 px-3.5 py-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                    {pendingId === "blank" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-4 w-4" />}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground group-hover:text-foreground">Empty canvas</span>
                </span>
                <span className="flex flex-1 flex-col px-3.5 py-3">
                  <span className="text-sm font-medium leading-snug">Start from blank</span>
                  <span className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Build a custom workflow from scratch with your own triggers, branches, LinkedIn, and email steps.
                  </span>
                  <span className="mt-auto pt-2.5 text-[11px] text-muted-foreground/80">Blank workflow</span>
                </span>
              </button>
              {shown.map((t) => {
                const start = STARTS_WHEN[t.startsWhen];
                const loading = pendingId === t.id;
                return (
                  <button key={t.id} type="button" disabled={busy} onClick={() => use(t)}
                    className="group flex flex-col overflow-hidden rounded-xl border bg-card text-left transition hover:border-foreground/30 hover:shadow-sm disabled:opacity-60">
                    <span className="flex items-center gap-1 border-b bg-muted/30 px-3.5 py-3">
                      <span title={start.label} className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-md", start.tone)}>
                        <start.icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="h-px w-2.5 bg-border" />
                      <StepChain steps={t.preview} size="md" max={5} />
                      {loading && <Loader2 className="ml-auto h-4 w-4 animate-spin text-muted-foreground" />}
                    </span>
                    <span className="flex flex-1 flex-col px-3.5 py-3">
                      <span className="text-sm font-medium leading-snug">{t.title}</span>
                      <span className="mt-1 text-xs leading-relaxed text-muted-foreground">{t.d}</span>
                      <span className="mt-auto pt-2.5 text-[11px] text-muted-foreground/80">{start.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t px-6 py-3 text-xs text-muted-foreground">
            <span className="mr-1">Or start blank:</span>
            <BlankLink onClick={() => startWorkflow("blank", "Untitled automation", starterGraph("blank"))} disabled={busy} loading={pendingId === "blank"}>
              Workflow
            </BlankLink>
            {canCampaign && (
              <BlankLink onClick={() => { close(); navigate("/campaigns/new"); }} disabled={busy}>LinkedIn automation</BlankLink>
            )}
            {canEmail && (
              <BlankLink onClick={() => setSeqDraft({ name: "New Sequence", steps: [] })} disabled={busy}>Email sequence</BlankLink>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <NewSequenceDialog
        open={!!seqDraft}
        onOpenChange={(o) => { if (!o) setSeqDraft(null); }}
        onPick={startSequence}
        pending={createSequence.isPending}
      />
    </>
  );
}

function BlankLink({ children, onClick, disabled, loading }: { children: ReactNode; onClick: () => void; disabled?: boolean; loading?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-foreground transition hover:bg-muted disabled:opacity-60">
      {loading && <Loader2 className="h-3 w-3 animate-spin" />}
      {children}
    </button>
  );
}
