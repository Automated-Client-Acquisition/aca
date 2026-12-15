import { Link } from "react-router-dom";
import { ChevronRight, ShieldOff, Users, Workflow as WorkflowIcon } from "lucide-react";
import { SOURCE_META, SourceBadge, listKind, type SourceKind } from "@/components/email/sequence-source";

type ListLike = { id: string; name: string; is_smart?: boolean | null; source_type?: string | null; lead_count?: number | null; source_config?: Record<string, unknown> | null };

/**
 * Clay's "Lead setup" card, at the top of the sequence's left rail: where leads
 * come from (with counts), how they enter, and the exclusions summary.
 */
export function LeadSetupCard({ kind, lists, ongoing, exclusions, onChangeSource, onConfigureExclusions }: {
  kind: SourceKind;
  lists: ListLike[];
  ongoing: boolean;
  exclusions: { list_ids?: string[]; cooldown_days?: number };
  onChangeSource: () => void;
  onConfigureExclusions: () => void;
}) {
  const exParts = [
    (exclusions.list_ids?.length ?? 0) > 0 ? `${exclusions.list_ids!.length} ${exclusions.list_ids!.length === 1 ? "list" : "lists"}` : null,
    (exclusions.cooldown_days ?? 0) > 0 ? `${exclusions.cooldown_days}-day cooldown` : null,
    "suppressed",
  ].filter(Boolean);
  return (
    <div className="mb-4 rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Lead setup</span>
        <SourceBadge kind={kind} />
      </div>
      <button type="button" onClick={onChangeSource} className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-muted/40">
        {kind === "workflow" ? <WorkflowIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /> : <Users className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1">
          {kind === "none" && <span className="block text-sm text-amber-600 dark:text-amber-500">No lead source yet</span>}
          {kind === "workflow" && (
            <>
              <span className="block text-sm font-medium">Fed by workflows</span>
              <span className="block text-xs text-muted-foreground">An "Enroll in sequence" step adds people. <Link to="/workflows" onClick={(e) => e.stopPropagation()} className="underline">Workflows</Link></span>
            </>
          )}
          {lists.map((l) => {
            const m = SOURCE_META[listKind(l)];
            return (
              <span key={l.id} className="flex items-center gap-1.5 text-sm">
                <m.icon className="h-3 w-3 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{(l.lead_count ?? 0).toLocaleString()}</span>
              </span>
            );
          })}
          {lists.length > 0 && <span className="mt-0.5 block text-xs text-muted-foreground">{ongoing ? "New members enroll automatically" : "One-time enrollment"}</span>}
        </span>
        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      <button type="button" onClick={onConfigureExclusions} className="flex w-full items-center gap-2.5 border-t px-3 py-2.5 text-left hover:bg-muted/40">
        <ShieldOff className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Exclusions</span>
          <span className="block truncate text-xs text-muted-foreground">{exParts.join(" · ")}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
    </div>
  );
}
