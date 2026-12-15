import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, RefreshCw, Table2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  CONTACT_FIELDS, guessContactMapping, useDataTable, useDataTables, usePromoteJob, usePromotePreview, useStartPromote,
  type ContactMapping, type PromoteSelection,
} from "@/hooks/useDataTables";

const nf = new Intl.NumberFormat();

type SyncList = { id: string; name: string; source_config?: { kind?: string; table_id?: string } | null };

/**
 * "Use a table" as a sequence's lead source (Clay's table-based campaigns).
 * Rows with an email go into People and onto a list linked to the table; the
 * sequence pulls that list with ongoing enrollment on. When a column run on
 * the table finishes (e.g. the email waterfall), rows that just got an email
 * sync into the same list on their own.
 */
export function TableSourceDialog({ open, onOpenChange, attachedLists, onAttach, initialTableId }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Lists already attached to the sequence (to find an existing sync list for the picked table). */
  attachedLists: SyncList[];
  onAttach: (listId: string) => void;
  /** Preselect a table (e.g. picked in the New sequence dialog). */
  initialTableId?: string | null;
}) {
  const { data: tables, isLoading: tablesLoading } = useDataTables();
  const [tableId, setTableId] = useState("");
  const { data: table } = useDataTable(tableId || undefined);
  const columns = useMemo(() => table?.columns ?? [], [table?.columns]);
  const [mapping, setMapping] = useState<ContactMapping>({});
  useEffect(() => { setMapping(guessContactMapping(columns)); }, [columns]);
  useEffect(() => { if (open) setTableId(initialTableId ?? ""); }, [open, initialTableId]);

  const existing = attachedLists.find((l) => l.source_config?.kind === "table_sync" && l.source_config?.table_id === tableId);
  const selection: PromoteSelection | null = tableId && mapping.primary_email
    ? { filter: { search: "", filters: [{ key: mapping.primary_email, op: "not_empty" }] }, except_ids: [], row_limit: null }
    : null;
  const preview = usePromotePreview(tableId || undefined, selection, mapping, open && !!selection);
  const start = useStartPromote(tableId || undefined);
  const { data: job } = usePromoteJob(tableId || undefined);
  const running = job && ["queued", "running"].includes(job.status);

  const go = () => {
    if (!selection || !table?.list) return;
    start.mutate({
      selection, mapping, requireEmail: true, onlyUnlinked: !!existing,
      ...(existing ? { targetListId: existing.id } : { newListName: `Table · ${table.list.name}`, tableSync: true }),
    }, {
      onSuccess: (r: { target_list_id?: string | null }) => {
        if (!existing && r?.target_list_id) onAttach(r.target_list_id);
        onOpenChange(false);
      },
    });
  };

  const p = preview.data;
  const toAdd = p ? Math.max(0, p.with_email - (existing ? p.already_in_people : 0)) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Table2 className="h-4 w-4 text-muted-foreground" /> Use a table</DialogTitle>
          <DialogDescription>
            Rows with an email join People and a list linked to this sequence. When a column on the table finishes running, like the email waterfall, rows that now have an email join on their own.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Table</span>
            <Select value={tableId} onValueChange={setTableId}>
              <SelectTrigger className="h-9"><SelectValue placeholder={tablesLoading ? "Loading…" : "Pick a table"} /></SelectTrigger>
              <SelectContent>
                {(tables ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name} <span className="text-muted-foreground">· {nf.format(t.lead_count ?? 0)} rows</span></SelectItem>)}
                {!tablesLoading && !tables?.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No tables yet. <Link to="/tables" className="underline">Build one</Link>.</div>}
              </SelectContent>
            </Select>
          </label>

          {tableId && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Email column</span>
              <Select value={mapping.primary_email ?? ""} onValueChange={(v) => setMapping((m) => ({ ...m, primary_email: v }))}>
                <SelectTrigger className="h-9"><SelectValue placeholder="Pick the email column" /></SelectTrigger>
                <SelectContent>{columns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
              <span className="block text-xs text-muted-foreground">
                Other fields map automatically: {CONTACT_FIELDS.filter((f) => f.key !== "primary_email" && mapping[f.key]).map((f) => f.label).join(", ") || "none"}.
              </span>
            </label>
          )}

          {tableId && mapping.primary_email && (
            <div className="rounded-lg border">
              <div className="flex items-center justify-between border-b px-3 py-2 text-sm">
                <span className="font-medium">{existing ? "Sync new rows" : "Ready to enroll"}</span>
                {preview.isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
              </div>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-3 py-2.5 text-sm">
                <dt className="text-muted-foreground">Rows with an email</dt><dd className="text-right tabular-nums">{p ? nf.format(p.with_email) : "…"}</dd>
                <dt className="text-muted-foreground">Already in People</dt><dd className="text-right tabular-nums">{p ? nf.format(p.already_in_people) : "…"}</dd>
                <dt className="text-muted-foreground">Table rows without an email yet</dt><dd className="text-right tabular-nums">{p && table?.list ? nf.format(Math.max(0, (table.list.lead_count ?? 0) - p.with_email)) : "…"}</dd>
              </dl>
              <p className="border-t px-3 py-2 text-xs text-muted-foreground">
                {existing ? `Already linked as "${existing.name}". This adds rows that got an email since the last sync.` : "The sequence still skips anyone unsubscribed, bounced or already in another sequence."}
              </p>
            </div>
          )}
          {running && <p className={cn("flex items-center gap-2 text-sm text-muted-foreground")}><Loader2 className="h-3.5 w-3.5 animate-spin" /> This table is already syncing ({nf.format(job.processed)} rows so far).</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="cta" onClick={go} disabled={!selection || start.isPending || !!running || (p != null && p.with_email === 0)}>
            {start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : existing ? <RefreshCw className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
            {existing ? "Sync now" : `Use this table${toAdd != null ? ` (${nf.format(toAdd)})` : ""}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
