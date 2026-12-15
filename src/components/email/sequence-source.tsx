import { Filter, List, Table2, Workflow as WorkflowIcon, CircleDashed } from "lucide-react";
import { cn } from "@/lib/utils";

type ListLike = { id: string; name: string; is_smart?: boolean | null; source_type?: string | null; lead_count?: number | null; source_config?: Record<string, unknown> | null };
type SeqLike = { lead_list_ids?: string[] | null; lead_list_id?: string | null; settings?: { lead_source?: string } | null };

export type SourceKind = "list" | "segment" | "table" | "workflow" | "none";

export const SOURCE_META: Record<SourceKind, { label: string; icon: typeof List; cls: string }> = {
  list: { label: "List", icon: List, cls: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  segment: { label: "Segment", icon: Filter, cls: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  table: { label: "Table", icon: Table2, cls: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  workflow: { label: "Workflow", icon: WorkflowIcon, cls: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  none: { label: "No source", icon: CircleDashed, cls: "bg-muted text-muted-foreground" },
};

export function listKind(l: ListLike | undefined): Exclude<SourceKind, "workflow" | "none"> {
  if (!l) return "list";
  if ((l.source_config as { kind?: string } | null)?.kind === "table_sync") return "table";
  if (l.is_smart || l.source_type === "smart") return "segment";
  return "list";
}

/** Where a sequence's leads come from (Clay labels each campaign People / Table / Workflow). */
export function sequenceSource(seq: SeqLike, lists: ListLike[]): { kind: SourceKind; lists: ListLike[]; count: number } {
  const ids = seq.lead_list_ids?.length ? seq.lead_list_ids : seq.lead_list_id ? [seq.lead_list_id] : [];
  const attached = ids.map((id) => lists.find((l) => l.id === id)).filter(Boolean) as ListLike[];
  const count = attached.reduce((s, l) => s + (l.lead_count ?? 0), 0);
  if (!attached.length) return { kind: seq.settings?.lead_source === "workflow" ? "workflow" : "none", lists: [], count: 0 };
  const kinds = new Set(attached.map(listKind));
  const kind: SourceKind = kinds.has("table") ? "table" : kinds.has("segment") ? "segment" : "list";
  return { kind, lists: attached, count };
}

export function SourceBadge({ kind, className }: { kind: SourceKind; className?: string }) {
  const m = SOURCE_META[kind];
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", m.cls, className)}>
      <m.icon className="h-3 w-3" /> {m.label}
    </span>
  );
}
