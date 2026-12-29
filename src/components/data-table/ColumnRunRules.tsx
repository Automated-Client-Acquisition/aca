import { Link } from "react-router-dom";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { CONTACT_FIELDS, type ContactMapping, type ListColumn, type RowFilter } from "@/hooks/useDataTables";
import { useWorkflows } from "@/hooks/useWorkflows";

/** "Only run if" ops: the filter bar's, minus "new". Stored as config.run_if = { filters }. */
export type RunRule = {
  key: string;
  op: "equals" | "not_equals" | "contains" | "not_contains" | "lt" | "lte" | "gt" | "gte" | "not_empty" | "empty";
  value?: string;
};
const OPS: Array<{ id: RunRule["op"]; label: string; needsValue: boolean }> = [
  { id: "equals", label: "is", needsValue: true },
  { id: "not_equals", label: "is not", needsValue: true },
  { id: "contains", label: "contains", needsValue: true },
  { id: "not_contains", label: "does not contain", needsValue: true },
  { id: "lt", label: "is less than (<)", needsValue: true },
  { id: "lte", label: "is at most (≤)", needsValue: true },
  { id: "gt", label: "is greater than (>)", needsValue: true },
  { id: "gte", label: "is at least (≥)", needsValue: true },
  { id: "not_empty", label: "is not empty", needsValue: false },
  { id: "empty", label: "is empty", needsValue: false },
];

export const rulesFromConfig = (config: unknown): RunRule[] =>
  (((config as { run_if?: { filters?: RowFilter[] } } | null)?.run_if?.filters ?? []) as RunRule[]).filter((r) => r?.key && OPS.some((o) => o.id === r.op));

/**
 * Whether a row passes a column's "Only run if" rules right now, with the server's semantics
 * (applyRowFilter in _shared/data-tables.ts): empty = no value, equals = exact, contains = case-insensitive.
 */
export function passesRunRules(rules: RunRule[], data: Record<string, unknown> | undefined): boolean {
  const d = data ?? {};
  return rules.every((r) => {
    const raw = d[r.key];
    const s = raw == null ? null : typeof raw === "object" ? JSON.stringify(raw) : String(raw);
    const v = String(r.value ?? "").trim();
    if (r.op === "empty") return s == null || s === "";
    if (r.op === "not_empty") return s != null && s !== "";
    if (r.op === "equals") return !v || s === v;
    if (r.op === "not_equals") return !v || (s ?? "") !== v;
    if (r.op === "contains") return !v || (s ?? "").toLowerCase().includes(v.toLowerCase());
    if (r.op === "not_contains") return !v || !(s ?? "").toLowerCase().includes(v.toLowerCase());
    if (r.op === "lt" || r.op === "lte" || r.op === "gt" || r.op === "gte") {
      if (!v) return true;
      const a = Number(s);
      const b = Number(v);
      if (s == null || s === "" || Number.isNaN(a) || Number.isNaN(b)) return false;
      if (r.op === "lt") return a < b;
      if (r.op === "lte") return a <= b;
      if (r.op === "gt") return a > b;
      return a >= b;
    }
    return true;
  });
}

/** Rules worth saving: a column picked, and a value where the op needs one. */
export const cleanRules = (rules: RunRule[]) =>
  rules.filter((r) => r.key && (!OPS.find((o) => o.id === r.op)?.needsValue || (r.value ?? "").trim())).map((r) => ({ ...r, value: r.value?.trim() }));

/**
 * Clay's run conditions: a column only runs on rows that pass every rule, by hand or on new rows.
 * A row that doesn't pass yet (its ICP cell is still empty) is picked up once it does.
 */
export function RunRulesCard({ rules, onChange, columns, autoRun, onAutoRun }: {
  rules: RunRule[];
  onChange: (rules: RunRule[]) => void;
  columns: ListColumn[];
  /** Shown when the column type has no auto-run switch of its own. */
  autoRun?: boolean;
  onAutoRun?: (on: boolean) => void;
}) {
  const set = (i: number, patch: Partial<RunRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2.5 rounded-xl border p-3 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Only run if</span>
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => onChange([...rules, { key: "", op: "equals", value: "" }])}>
          <Plus className="h-3.5 w-3.5" /> Add rule
        </Button>
      </div>
      {!rules.length && <p className="-mt-1 text-xs text-muted-foreground">Runs on every row. Add a rule to run only where, say, ICP fit is "Fit" or the work email is not empty.</p>}
      {rules.map((r, i) => {
        const op = OPS.find((o) => o.id === r.op) ?? OPS[0];
        return (
          <div key={i} className="flex items-center gap-1.5">
            <Select value={r.key || "__none"} onValueChange={(key) => set(i, { key: key === "__none" ? "" : key })}>
              <SelectTrigger className="h-8 min-w-0 flex-1"><SelectValue placeholder="Column" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">Pick a column</SelectItem>
                {columns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={r.op} onValueChange={(v) => set(i, { op: v as RunRule["op"] })}>
              <SelectTrigger className="h-8 w-[116px] shrink-0"><SelectValue /></SelectTrigger>
              <SelectContent>{OPS.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
            {op.needsValue && <Input value={r.value ?? ""} onChange={(e) => set(i, { value: e.target.value })} placeholder="Value" className="h-8 w-24 shrink-0" />}
            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Remove rule" onClick={() => onChange(rules.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></Button>
          </div>
        );
      })}
      {onAutoRun && (
        <label className="flex items-center justify-between gap-3 border-t pt-2.5 text-sm">
          <span><span className="font-medium">Run on new rows</span><span className="block text-xs text-muted-foreground">Fills rows added later, and rows that start passing the rules, within 5 minutes.</span></span>
          <Switch checked={!!autoRun} onCheckedChange={onAutoRun} aria-label="Run on new rows" />
        </label>
      )}
    </div>
  );
}

export type AutomationDraft = { type: "automation"; name: string; workflowId: string; mapping: ContactMapping };

/** Editor of the "Send to automation" column: which automation, and how a row becomes a contact. */
export function AutomationColumnEditor({ draft, onChange, columns }: {
  draft: AutomationDraft;
  onChange: (d: AutomationDraft) => void;
  columns: ListColumn[];
}) {
  const { data: allWorkflows } = useWorkflows();
  const workflows = allWorkflows?.filter((item) => item.description !== "Managed by Table outreach routing.");
  const picked = workflows?.find((w) => w.id === draft.workflowId);
  const setMap = (key: string, v: string) => {
    const m = { ...draft.mapping } as Record<string, string>;
    if (v === "__none") delete m[key]; else m[key] = v;
    onChange({ ...draft, mapping: m as ContactMapping });
  };
  return (
    <>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Column name</span>
        <Input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} className="h-9" />
      </label>
      <div className="space-y-2.5 rounded-xl border p-3 shadow-sm">
        <span className="text-sm font-medium">Workflow</span>
        <Select value={draft.workflowId || "__none"} onValueChange={(v) => onChange({ ...draft, workflowId: v === "__none" ? "" : v, name: draft.name === "Send to automation" || !draft.name ? (workflows?.find((w) => w.id === v)?.name ?? draft.name) : draft.name })}>
          <SelectTrigger className="h-8"><SelectValue placeholder="Pick a workflow" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Pick a workflow</SelectItem>
            {(workflows ?? []).map((w) => <SelectItem key={w.id} value={w.id}>{w.name} <span className="text-muted-foreground">· {w.status}</span></SelectItem>)}
          </SelectContent>
        </Select>
        {picked && picked.status !== "live" && <p className="text-xs text-amber-600 dark:text-amber-500">"{picked.name}" isn't live. Publish it before this column runs.</p>}
        <p className="text-xs text-muted-foreground">
          Each row becomes a contact and starts one run. The workflow decides what happens: an outreach campaign (LinkedIn, email, WhatsApp, Instagram),
          an email sequence, or both. Its steps can read this row as {"{{trigger.row.<column>}}"}. <Link to="/automations" className="underline">Open Automations</Link>
        </p>
      </div>
      <div className="space-y-2 rounded-xl border p-3 shadow-sm">
        <span className="text-sm font-medium">Contact mapping</span>
        <p className="-mt-1 text-xs text-muted-foreground">Which columns make the contact. An email or a LinkedIn URL is required.</p>
        {CONTACT_FIELDS.filter((f) => ["primary_email", "primary_linkedin_url", "full_name", "job_title", "company", "company_website", "primary_phone", "instagram_url"].includes(f.key)).map((f) => (
          <div key={f.key} className="grid grid-cols-[120px_1fr] items-center gap-2">
            <span className="text-sm text-muted-foreground">{f.label}</span>
            <Select value={(draft.mapping as Record<string, string | undefined>)[f.key] ?? "__none"} onValueChange={(v) => setMap(f.key, v)}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">Not mapped</SelectItem>
                {columns.map((c) => <SelectItem key={c.key} value={c.key}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </>
  );
}
