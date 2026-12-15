import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SignalAgentSettings } from "@/hooks/useDataTables";
import { cn } from "@/lib/utils";

export const SCHEDULES: Array<{ value: SignalAgentSettings["schedule"]; label: string }> = [
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
  { value: "biweekly", label: "Every 2 weeks" },
  { value: "monthly", label: "Every month" },
];

export const EXAMPLES = [
  "B2B SaaS companies in France or Germany, 20 to 200 people, that posted a Head of Sales or VP Sales job in the last 7 days.",
  "Marketing agencies in the UK that announced a new office, a merger or a big client win this month.",
  "Founders of US fintech startups who posted on LinkedIn this week about struggling to hire SDRs.",
];

export const DEFAULT_AGENT: SignalAgentSettings = { prompt: "", entity: "companies", schedule: "weekly", max_rows: 25 };

/**
 * What the agent looks for, whether a hit is a company or a person, how often and how many.
 * entityLocked: an existing table keeps its columns, so companies or people is fixed.
 */
export function SignalAgentFields({ value, onChange, entityLocked = false }: { value: SignalAgentSettings; onChange: (v: SignalAgentSettings) => void; entityLocked?: boolean }) {
  const set = <K extends keyof SignalAgentSettings>(k: K, v: SignalAgentSettings[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="agent-prompt">What should the agent look for?</Label>
        <Textarea id="agent-prompt" rows={5} value={value.prompt} onChange={(e) => set("prompt", e.target.value)}
          placeholder="Describe the companies or people, and the event that makes them worth contacting now." />
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" onClick={() => set("prompt", ex)}
              className="max-w-full truncate rounded-full border border-border px-2.5 py-1 text-left text-xs text-muted-foreground hover:bg-muted">
              {ex}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <Label>Each row is</Label>
        <div className="flex gap-2">
          {(["companies", "people"] as const).map((e) => (
            <button key={e} type="button" aria-pressed={value.entity === e} disabled={entityLocked} onClick={() => set("entity", e)}
              className={cn("rounded-full border px-3 py-1 text-sm transition disabled:cursor-not-allowed disabled:opacity-60",
                value.entity === e ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:bg-muted")}>
              {e === "companies" ? "A company" : "A person"}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>How often</Label>
          <Select value={value.schedule} onValueChange={(v) => set("schedule", v as SignalAgentSettings["schedule"])}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{SCHEDULES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>New rows per run, at most</Label>
          <Select value={String(value.max_rows)} onValueChange={(v) => set("max_rows", Number(v))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{[10, 25, 50, 100].map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );
}
