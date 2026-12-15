import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type Exclusions = { list_ids?: string[]; cooldown_days?: number };
const PRESETS = ["0", "30", "60", "90"];

/**
 * Clay's "Configure exclusions": lists whose members never enter this sequence,
 * a cooldown across sequences, and the always-on suppression of unsubscribed /
 * do-not-contact / bounced contacts. Enforced at enrollment (enroll-leads + MCP).
 */
export function SequenceExclusionsDialog({ open, onOpenChange, value, lists, sourceListIds, onSave }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  value: Exclusions;
  lists: Array<{ id: string; name: string; lead_count?: number | null }>;
  /** Lists feeding the sequence can't also exclude it. */
  sourceListIds: string[];
  onSave: (v: Exclusions) => void;
}) {
  const [listIds, setListIds] = useState<string[]>([]);
  const [cooldown, setCooldown] = useState("0");
  const [custom, setCustom] = useState("");
  useEffect(() => {
    if (!open) return;
    setListIds(value.list_ids ?? []);
    const d = String(value.cooldown_days ?? 0);
    if (PRESETS.includes(d)) { setCooldown(d); setCustom(""); } else { setCooldown("custom"); setCustom(d); }
  }, [open, value]);

  const available = lists.filter((l) => !sourceListIds.includes(l.id) && !listIds.includes(l.id));
  const days = cooldown === "custom" ? Math.max(0, Math.min(3650, Number(custom) || 0)) : Number(cooldown);
  const total = listIds.length + (days > 0 ? 1 : 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Configure exclusions</DialogTitle>
          <DialogDescription>Who should never get this sequence, checked every time someone is enrolled.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Exclude lists and segments</span>
            <p className="text-xs text-muted-foreground">Members of these never enter this sequence. Typical: your customers, open deals, competitors.</p>
            <div className="flex flex-wrap gap-1.5">
              {listIds.map((id) => (
                <span key={id} className="flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 text-sm">
                  {lists.find((l) => l.id === id)?.name ?? "Deleted list"}
                  <button type="button" aria-label="Remove" className="rounded-full p-0.5 hover:bg-background" onClick={() => setListIds((x) => x.filter((v) => v !== id))}><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
            <Select value="" onValueChange={(v) => setListIds((x) => [...x, v])}>
              <SelectTrigger className="h-9"><span className="flex items-center gap-1.5 text-muted-foreground"><Plus className="h-3.5 w-3.5" /> Add a list or segment</span></SelectTrigger>
              <SelectContent>
                {available.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}{l.lead_count != null ? ` · ${l.lead_count.toLocaleString()}` : ""}</SelectItem>)}
                {!available.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No other lists.</div>}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <span className="text-sm font-medium">Cooldown window</span>
            <p className="text-xs text-muted-foreground">Skip anyone enrolled in another sequence within this many days.</p>
            <div className="flex gap-2">
              <Select value={cooldown} onValueChange={setCooldown}>
                <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">None</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                  <SelectItem value="60">60 days</SelectItem>
                  <SelectItem value="90">90 days</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
              {cooldown === "custom" && <Input type="number" min={1} max={3650} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Days" className="h-9 w-24" aria-label="Custom cooldown days" />}
            </div>
          </div>

          <div className="space-y-1 rounded-md bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Always excluded</p>
            <p>Contacts marked unsubscribed, do not contact or bounced, anywhere in your workspace, and anyone already in another running sequence. Manage them in <Link to="/audiences" className="underline">Audiences</Link> (status filter).</p>
          </div>
        </div>
        <DialogFooter className="items-center">
          <span className="mr-auto text-xs text-muted-foreground">{total} {total === 1 ? "exclusion" : "exclusions"} (plus the always-on ones)</span>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="cta" onClick={() => { onSave({ list_ids: listIds, cooldown_days: days }); onOpenChange(false); }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
