import { useMemo, useState } from "react";
import { Filter, List, Loader2, Plus, Search, Table2, Workflow as WorkflowIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useLeadLists, isLivingLeadList } from "@/hooks/useLeadLists";
import { useDataTables } from "@/hooks/useDataTables";

export type NewSequenceChoice =
  | { kind: "blank" }
  | { kind: "list"; listId: string; listName: string; ongoing: boolean }
  | { kind: "table"; tableId: string; tableName: string }
  | { kind: "workflow" };

const nf = new Intl.NumberFormat();

/**
 * Clay's "New campaign" picker: start a sequence from a list or segment, a
 * table, or as a workflow-fed sequence with no list.
 */
export function NewSequenceDialog({ open, onOpenChange, onPick, pending }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onPick: (c: NewSequenceChoice) => void;
  pending: boolean;
}) {
  const [tab, setTab] = useState<"lists" | "tables" | "workflow">("lists");
  const [q, setQ] = useState("");
  const { leadLists, isLoading } = useLeadLists(open);
  const { data: tables, isLoading: tablesLoading } = useDataTables();
  const lists = useMemo(
    () => (leadLists ?? []).filter((l) => l.status !== "archived" && (l.source_type as string) !== "table" && (!q || l.name.toLowerCase().includes(q.toLowerCase()))),
    [leadLists, q],
  );
  const shownTables = (tables ?? []).filter((t) => !q || t.name.toLowerCase().includes(q.toLowerCase()));

  const TABS = [
    { id: "lists" as const, label: "Lists & segments", icon: List },
    { id: "tables" as const, label: "Tables", icon: Table2 },
    { id: "workflow" as const, label: "Workflow", icon: WorkflowIcon },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-3 p-0">
        <DialogHeader className="px-5 pt-5"><DialogTitle>New sequence</DialogTitle></DialogHeader>
        <div className="mx-5 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={cn("flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm", tab === t.id ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              <t.icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          ))}
        </div>

        {tab !== "workflow" && (
          <div className="px-5">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "lists" ? "Search lists and segments" : "Search tables"} className="h-9 pl-8" />
            </label>
          </div>
        )}

        <div className="max-h-[340px] min-h-[200px] overflow-auto px-3">
          {tab === "lists" && (
            <>
              {isLoading && <Loader2 className="m-4 h-4 w-4 animate-spin text-muted-foreground" />}
              {lists.map((l) => (
                <button key={l.id} type="button" disabled={pending} onClick={() => onPick({ kind: "list", listId: l.id, listName: l.name, ongoing: isLivingLeadList(l) })}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted disabled:opacity-60">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground">{l.is_smart ? <Filter className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm">{l.name}</span><span className="block text-xs text-muted-foreground">{nf.format(l.lead_count ?? 0)} people · {l.is_smart ? "segment, keeps updating" : "list"}</span></span>
                </button>
              ))}
              {!isLoading && !lists.length && <p className="p-6 text-center text-sm text-muted-foreground">No lists match.</p>}
            </>
          )}
          {tab === "tables" && (
            <>
              {tablesLoading && <Loader2 className="m-4 h-4 w-4 animate-spin text-muted-foreground" />}
              {shownTables.map((t) => (
                <button key={t.id} type="button" disabled={pending} onClick={() => onPick({ kind: "table", tableId: t.id, tableName: t.name })}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-muted disabled:opacity-60">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border bg-background text-muted-foreground"><Table2 className="h-3.5 w-3.5" /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm">{t.name}</span><span className="block text-xs text-muted-foreground">{nf.format(t.lead_count ?? 0)} rows · rows with an email enroll, new ones sync in</span></span>
                </button>
              ))}
              {!tablesLoading && !shownTables.length && <p className="p-6 text-center text-sm text-muted-foreground">No tables match.</p>}
            </>
          )}
          {tab === "workflow" && (
            <div className="space-y-3 px-2 py-3 text-sm">
              <p>A sequence with no list. A workflow's <b>Enroll in sequence</b> step adds people one at a time, for example when a lead comes in through a webhook or a buying signal fires.</p>
              <p className="text-muted-foreground">Write the emails, activate the sequence, then point the workflow step at it.</p>
              <Button variant="cta" disabled={pending} onClick={() => onPick({ kind: "workflow" })}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <WorkflowIcon className="h-4 w-4" />} Create workflow sequence
              </Button>
            </div>
          )}
        </div>

        <div className="border-t p-2">
          <Button variant="ghost" className="w-full" disabled={pending} onClick={() => onPick({ kind: "blank" })}><Plus className="h-4 w-4" /> Create blank sequence</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
