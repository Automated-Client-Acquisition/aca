import { useMemo, useState } from "react";
import { Check, Pencil, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export type FieldType = "text" | "number" | "email" | "url" | "phone" | "long" | "select";

export interface FieldDef {
  key: string;
  label: string;
  value: string | number | null | undefined;
  type?: FieldType;
  options?: Array<{ value: string; label: string }>;
  /** Who wrote it: a provider, an import, an automation, or a person. */
  source?: string | null;
  /** Read-only fields show but can't be clicked into. */
  readOnly?: boolean;
}

const empty = (v: FieldDef["value"]) => v == null || String(v).trim() === "";

/** Click a value to edit it, Enter or click away to save, Escape to cancel. */
export function EditableValue({ field, onSave }: { field: FieldDef; onSave: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = field.type === "select" ? field.options?.find((o) => o.value === field.value)?.label ?? field.value : field.value;
  const start = () => { if (!field.readOnly) setDraft(field.value == null ? "" : String(field.value)); };
  const commit = (save: boolean, next = draft) => {
    if (save && next != null && next !== (field.value == null ? "" : String(field.value))) onSave(next.trim());
    setDraft(null);
  };

  if (draft != null && field.type === "select") {
    return (
      <select autoFocus value={draft} aria-label={field.label} className="h-8 w-full rounded-md border bg-background px-2 text-sm"
        onChange={(e) => commit(true, e.target.value)} onBlur={() => commit(false)} onKeyDown={(e) => { if (e.key === "Escape") commit(false); }}>
        {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  if (draft != null) {
    const keys = (e: React.KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); commit(false); }
      if (e.key === "Enter" && (field.type !== "long" || e.metaKey || e.ctrlKey)) { e.preventDefault(); commit(true); }
    };
    return field.type === "long"
      ? <Textarea autoFocus value={draft} rows={4} aria-label={field.label} className="text-sm" onChange={(e) => setDraft(e.target.value)} onBlur={() => commit(true)} onKeyDown={keys} />
      : <Input autoFocus value={draft} aria-label={field.label} className="h-8 text-sm"
          type={field.type === "number" ? "number" : field.type === "email" ? "email" : "text"}
          onChange={(e) => setDraft(e.target.value)} onBlur={() => commit(true)} onKeyDown={keys} />;
  }
  return (
    <button type="button" onClick={start} disabled={field.readOnly} aria-label={field.readOnly ? field.label : `Edit ${field.label}`}
      className={cn("group flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-sm",
        !field.readOnly && "hover:bg-muted", field.type === "long" ? "items-start" : "")}>
      <span className={cn("min-w-0 flex-1", field.type === "long" ? "line-clamp-4 whitespace-pre-wrap" : "truncate", empty(shown) && "text-muted-foreground")}>
        {empty(shown) ? (field.readOnly ? "None" : "Add") : String(shown)}
      </span>
      {!field.readOnly && <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />}
    </button>
  );
}

/** Every field on a record: search, hide empty ones, edit in place, and see who wrote each value. */
export function RecordFields({ fields, onSave, saving }: { fields: FieldDef[]; onSave: (key: string, value: string) => void; saving?: boolean }) {
  const [q, setQ] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const filled = fields.filter((f) => !empty(f.value)).length;
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return fields.filter((f) => (showEmpty || term || !empty(f.value)) && (!term || f.label.toLowerCase().includes(term) || String(f.value ?? "").toLowerCase().includes(term)));
  }, [fields, q, showEmpty]);
  const hidden = fields.length - filled;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search fields" aria-label="Search fields" className="h-8 pl-8 text-sm" />
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={showEmpty} onCheckedChange={setShowEmpty} aria-label="Show empty fields" /> Show empty
        </label>
      </div>
      <div className="divide-y">
        {shown.map((f) => (
          <div key={f.key} className="grid grid-cols-[130px_1fr_auto] items-center gap-2 py-0.5">
            <span className="truncate text-sm text-muted-foreground" title={f.label}>{f.label}</span>
            <EditableValue field={f} onSave={(v) => onSave(f.key, v)} />
            <span className="max-w-[96px] truncate text-right text-[11px] text-muted-foreground" title={f.source ?? undefined}>{f.source ?? ""}</span>
          </div>
        ))}
        {!shown.length && <p className="py-3 text-sm text-muted-foreground">No field matches.</p>}
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {saving ? "Saving…" : <><Check className="h-3 w-3" /> Click any value to edit it.</>}
        {!showEmpty && !q && hidden > 0 && <span>{hidden} empty field{hidden === 1 ? " is" : "s are"} hidden.</span>}
      </p>
    </div>
  );
}

export function fieldCount(fields: FieldDef[]) {
  return `${fields.filter((f) => !empty(f.value)).length}/${fields.length}`;
}
