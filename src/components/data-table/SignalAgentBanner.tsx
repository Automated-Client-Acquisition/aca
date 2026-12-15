import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { Loader2, Pause, Pencil, Play, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { CONCEPTS } from "@/components/glyphs/concepts";
import { DEFAULT_AGENT, SCHEDULES, SignalAgentFields } from "@/components/signals/SignalAgentFields";
import { useRunSignalAgent, useUpdateSignalAgentTable, type SignalAgentSettings } from "@/hooks/useDataTables";

function settingsOf(cfg: Record<string, unknown>): SignalAgentSettings {
  return {
    prompt: typeof cfg.prompt === "string" ? cfg.prompt : "",
    entity: cfg.entity === "people" ? "people" : "companies",
    schedule: (SCHEDULES.some((s) => s.value === cfg.schedule) ? cfg.schedule : "weekly") as SignalAgentSettings["schedule"],
    max_rows: Number(cfg.max_rows) || 25,
  };
}

const ago = (iso: unknown) => (typeof iso === "string" && iso ? `${formatDistanceToNowStrict(new Date(iso))} ago` : null);
const inTime = (iso: unknown) => {
  if (typeof iso !== "string" || !iso) return null;
  const d = new Date(iso);
  return d.getTime() <= Date.now() ? "due now" : `in ${formatDistanceToNowStrict(d)}`;
};

/** Shown on a table an AI signal agent fills: what it looks for, its schedule and last run, run now, pause, edit. */
export function SignalAgentBanner({ listId, sourceConfig }: { listId: string; sourceConfig: Record<string, unknown> }) {
  const qc = useQueryClient();
  const update = useUpdateSignalAgentTable(listId);
  const run = useRunSignalAgent(listId);
  const [editing, setEditing] = useState<SignalAgentSettings | null>(null);
  const s = settingsOf(sourceConfig);
  const paused = sourceConfig.paused === true;
  const running = sourceConfig.running === true;
  const schedule = SCHEDULES.find((x) => x.value === s.schedule)?.label.toLowerCase() ?? s.schedule;

  // While a run is going, refresh the table so rows show up as soon as it finishes.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      qc.invalidateQueries({ queryKey: ["data-table"] });
      qc.invalidateQueries({ queryKey: ["data-table-rows", listId] });
    }, 10_000);
    return () => clearInterval(t);
  }, [running, listId, qc]);

  const status = running
    ? "Searching now"
    : paused
      ? "Paused"
      : [
          sourceConfig.last_run_at ? `Last run ${ago(sourceConfig.last_run_at)}: ${Number(sourceConfig.last_added) || 0} new` : null,
          `next ${inTime(sourceConfig.next_run_at) ?? "soon"}`,
        ].filter(Boolean).join(" · ");

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2.5 border-b bg-violet-50/60 px-4 py-2 text-sm dark:bg-violet-950/20">
      <GlyphTile glyph={CONCEPTS.aiAgents.glyph} tone={CONCEPTS.aiAgents.tone} size="xs" variant="soft" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-foreground/80" title={s.prompt}>
          <span className="font-medium text-foreground">AI agent, {schedule}:</span> {s.prompt}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {running && <Loader2 className="mr-1 inline h-3 w-3 animate-spin" />}
          {status}
          {typeof sourceConfig.last_engine === "string" && !running ? ` · ran on ${sourceConfig.last_engine}` : ""}
          {typeof sourceConfig.last_error === "string" && sourceConfig.last_error ? ` · last run failed: ${sourceConfig.last_error}` : ""}
        </p>
      </div>
      <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={running || run.isPending} onClick={() => run.mutate()}>
        <RefreshCw className="mr-1 h-3.5 w-3.5" />Run now
      </Button>
      <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={update.isPending} onClick={() => update.mutate({ paused: !paused })}>
        {paused ? <Play className="mr-1 h-3.5 w-3.5" /> : <Pause className="mr-1 h-3.5 w-3.5" />}
        {paused ? "Resume" : "Pause"}
      </Button>
      <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setEditing(s)}>
        <Pencil className="mr-1 h-3.5 w-3.5" />Edit agent
      </Button>
      <Sheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader className="mb-4">
            <SheetTitle>Edit the AI agent</SheetTitle>
            <SheetDescription>Changes apply from its next run. Rows already here stay.</SheetDescription>
          </SheetHeader>
          <SignalAgentFields value={editing ?? DEFAULT_AGENT} onChange={setEditing} entityLocked />
          <SheetFooter className="mt-6">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="cta" disabled={update.isPending || !editing?.prompt.trim()}
              onClick={() => editing && update.mutate({ prompt: editing.prompt, schedule: editing.schedule, max_rows: editing.max_rows }, { onSuccess: () => setEditing(null) })}>
              Save
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
