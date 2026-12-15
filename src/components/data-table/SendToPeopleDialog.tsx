import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Linkedin, Loader2, Mail } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useActiveEmailSequenceOptions } from "@/hooks/useEmailSequences";
import { useAutomationOptions } from "@/hooks/useWorkflows";
import {
  CONTACT_FIELDS, guessContactMapping, usePromotePreview, useStartPromote,
  type ContactMapping, type ListColumn, type PromoteSelection,
} from "@/hooks/useDataTables";

export type SendMode = "sequence" | "campaign";
const nf = new Intl.NumberFormat();

const COPY: Record<SendMode, { title: string; icon: typeof Mail; cta: string; d: string }> = {
  sequence: { title: "Enroll in email sequence", icon: Mail, cta: "Enroll rows", d: "Adds the chosen rows to People and queues them for this sequence. This is a one-time action; later rows won’t be picked up." },
  campaign: { title: "Send to LinkedIn automation", icon: Linkedin, cta: "Send to automation", d: "Adds the rows to People and to the automation's list. If it's running, they're enrolled right away with its usual rules." },
};

/**
 * The bridge out of a table (Clay's "Create or update record" + "Export to sequence"):
 * rows become contacts, optionally join a list, optionally enroll in an email sequence.
 */
export function SendToPeopleDialog({ open, onOpenChange, mode, listId, tableName, columns, selection, selectedCount, onStarted }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  mode: SendMode;
  listId: string | undefined;
  tableName: string;
  columns: ListColumn[];
  selection: PromoteSelection | null;
  selectedCount: number;
  onStarted: () => void;
}) {
  const [mapping, setMapping] = useState<ContactMapping>(() => guessContactMapping(columns));
  const [showMapping, setShowMapping] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [sequenceId, setSequenceId] = useState<string>("");
  const [campaignId, setCampaignId] = useState<string>("");
  const { data: automations, isLoading: autoLoading } = useAutomationOptions(open && mode === "campaign");
  const { data: sequences, isLoading: seqLoading } = useActiveEmailSequenceOptions(open && mode === "sequence");
  const preview = usePromotePreview(listId, selection, mapping, open);
  const start = useStartPromote(listId);

  useEffect(() => {
    if (!open) return;
    setMapping(guessContactMapping(columns));
    setNewListName(`${tableName} · ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`);
    setSequenceId("");
    setCampaignId("");
  }, [open, columns, tableName]);

  const colName = (k?: string) => columns.find((c) => c.key === k)?.name;
  const p = preview.data;
  const needEmail = mode === "sequence";
  const needLinkedin = mode === "campaign";
  const ready = p ? (needEmail ? p.with_email : p.with_linkedin) : null;
  const noIdentity = !mapping.primary_email && !mapping.primary_linkedin_url;
  const blocked = noIdentity || (needEmail && (!mapping.primary_email || !sequenceId)) || (needLinkedin && (!mapping.primary_linkedin_url || !campaignId));
  const pct = p && p.selected ? Math.round(((ready ?? 0) / p.selected) * 100) : null;
  const Icon = COPY[mode].icon;

  const submit = () => {
    if (!selection || blocked) return;
    start.mutate({
      selection, mapping,
      targetListId: null,
      newListName: mode === "sequence" ? newListName.trim() || null : null,
      sequenceId: mode === "sequence" ? sequenceId : null,
      campaignId: mode === "campaign" ? campaignId : null,
    }, { onSuccess: () => { onOpenChange(false); onStarted(); } });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Icon className="h-4 w-4 text-muted-foreground" /> {COPY[mode].title}</DialogTitle>
          <DialogDescription>{COPY[mode].d}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {mode === "sequence" && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Sequence</span>
              <Select value={sequenceId} onValueChange={setSequenceId}>
                <SelectTrigger className="h-9"><SelectValue placeholder={seqLoading ? "Loading…" : "Pick an active email sequence"} /></SelectTrigger>
                <SelectContent>
                  {(sequences ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  {!seqLoading && !sequences?.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No active email sequences.</div>}
                </SelectContent>
              </Select>
            </label>
          )}

          {mode === "campaign" && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">LinkedIn automation</span>
              <Select value={campaignId} onValueChange={setCampaignId}>
                <SelectTrigger className="h-9"><SelectValue placeholder={autoLoading ? "Loading…" : "Pick an automation"} /></SelectTrigger>
                <SelectContent>
                  {(automations ?? []).map((a) => <SelectItem key={a.id} value={a.id}>{a.name} <span className="text-muted-foreground">· {a.status}</span></SelectItem>)}
                  {!autoLoading && !automations?.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No LinkedIn automations yet.</div>}
                </SelectContent>
              </Select>
            </label>
          )}

          {mode === "sequence" && (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Name of the list they join</span>
              <Input value={newListName} onChange={(e) => setNewListName(e.target.value)} className="h-9" />
            </label>
          )}

          {/* Readiness, like Clay's pre-flight */}
          <div className="rounded-lg border">
            <div className="flex items-center justify-between border-b px-3 py-2 text-sm">
              <span className="font-medium">Ready to {mode === "sequence" ? "enroll" : "add"}</span>
              {preview.isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
              {pct != null && !preview.isFetching && <span className={cn("text-xs tabular-nums", pct < 70 ? "text-amber-600 dark:text-amber-500" : "text-muted-foreground")}>{pct}% of the selection</span>}
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 px-3 py-2.5 text-sm">
              <dt className="text-muted-foreground">Selected rows</dt><dd className="text-right tabular-nums">{p ? nf.format(p.selected) : nf.format(selectedCount)}</dd>
              <dt className="text-muted-foreground">With an email{mapping.primary_email ? ` (${colName(mapping.primary_email)})` : ""}</dt><dd className="text-right tabular-nums">{p ? nf.format(p.with_email) : "…"}</dd>
              {!needEmail && <><dt className="text-muted-foreground">With a LinkedIn URL{mapping.primary_linkedin_url ? ` (${colName(mapping.primary_linkedin_url)})` : ""}</dt><dd className="text-right tabular-nums">{p ? nf.format(p.with_linkedin) : "…"}</dd></>}
              <dt className="text-muted-foreground">Already in People</dt><dd className="text-right tabular-nums">{p ? nf.format(p.already_in_people) : "…"}</dd>
            </dl>
            {pct != null && pct < 70 && mapping.primary_email && columns.find((c) => c.key === mapping.primary_email)?.type === "waterfall" && (
              <p className="border-t px-3 py-2 text-xs text-amber-600 dark:text-amber-500">
                {nf.format((p?.selected ?? 0) - (p?.with_email ?? 0))} selected rows don’t have {colName(mapping.primary_email)} yet. Enrich them first if you want to include them.
              </p>
            )}
            <p className="border-t px-3 py-2 text-xs text-muted-foreground">
              {needLinkedin
                ? "Rows without a LinkedIn URL are skipped. The automation also skips anyone already in another running automation or already contacted by its senders."
                : needEmail
                ? "Rows without an email are skipped. The sequence also skips anyone unsubscribed, bounced or already in another sequence."
                : "Rows with neither an email nor a LinkedIn URL are skipped. Existing contacts are matched, never duplicated."}
            </p>
          </div>

          <div>
            <button type="button" onClick={() => setShowMapping((v) => !v)} className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
              {showMapping ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} Field mapping
              <span className="font-normal">· {Object.keys(mapping).length} of {CONTACT_FIELDS.length} mapped</span>
            </button>
            {showMapping && (
              <div className="mt-2 max-h-64 space-y-1.5 overflow-auto pr-1">
                {CONTACT_FIELDS.map((f) => (
                  <div key={f.key} className="grid grid-cols-[130px_1fr] items-center gap-2">
                    <span className="text-sm text-muted-foreground">{f.label}</span>
                    <Select value={mapping[f.key] ?? "__none"} onValueChange={(v) => setMapping((m) => { const n = { ...m }; if (v === "__none") delete n[f.key]; else n[f.key] = v; return n; })}>
                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">Not mapped</SelectItem>
                        {columns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            )}
          </div>
          {noIdentity && <p className="text-sm text-destructive">Map an email or LinkedIn URL column so people can be matched.</p>}
          {needEmail && !noIdentity && !mapping.primary_email && <p className="text-sm text-destructive">Map the email column to send to an email sequence.</p>}
          {needLinkedin && !mapping.primary_linkedin_url && <p className="text-sm text-destructive">Map the LinkedIn URL column to send to a LinkedIn automation.</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="cta" onClick={submit} disabled={blocked || start.isPending || (p != null && (ready ?? 0) === 0)}>
            {start.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {COPY[mode].cta}{ready != null ? ` (${nf.format(ready)})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
