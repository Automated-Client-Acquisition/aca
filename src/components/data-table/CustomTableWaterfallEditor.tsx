import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { isNativeTableWriteColumn } from "@/components/data-table/NativeTableIntegrationEditor";
import { WaterfallPresetPicker } from "@/components/data-table/WaterfallPresetPicker";
import type { ListColumn } from "@/hooks/useDataTables";

export type CustomTableWaterfallDraft = {
  type: "custom_waterfall";
  name: string;
  steps: string[];
  stopOnError: boolean;
};

const candidates = (columns: ListColumn[]) => columns.filter((column) =>
  column.type === "waterfall" || (column.type === "enrichment" &&
    ((column.config.kind === "http_request" && column.config.method === "GET") ||
      (column.config.kind === "native_integration" && !isNativeTableWriteColumn(column)))));

export function readCustomTableWaterfall(column?: ListColumn): CustomTableWaterfallDraft {
  const saved = column?.config;
  return {
    type: "custom_waterfall",
    name: column?.name ?? "Custom waterfall",
    steps: Array.isArray(saved?.steps) && saved.steps.length ? saved.steps.filter((step) => typeof step === "string") : [""],
    stopOnError: saved?.stop_on_error === true,
  };
}

export const customTableWaterfallConfig = (draft: CustomTableWaterfallDraft) => ({
  kind: "custom_waterfall", steps: draft.steps, stop_on_error: draft.stopOnError,
});

export function customTableWaterfallProblem(draft: CustomTableWaterfallDraft, columns: ListColumn[]): string | null {
  const options = new Set(candidates(columns).map((column) => column.id));
  if (!draft.steps.length || draft.steps.length > 5 || draft.steps.some((id) => !options.has(id))) {
    return "Choose up to five lookup columns for the waterfall.";
  }
  return new Set(draft.steps).size === draft.steps.length ? null : "Choose each lookup column only once.";
}

export function CustomTableWaterfallEditor({ draft, columns, onChange }: {
  draft: CustomTableWaterfallDraft; columns: ListColumn[]; onChange: (draft: CustomTableWaterfallDraft) => void;
}) {
  const choices = candidates(columns);
  const [recipeLabels, setRecipeLabels] = useState<string[]>([]);
  const update = (steps: string[]) => onChange({ ...draft, steps });
  const move = (index: number, direction: -1 | 1) => {
    const next = [...draft.steps];
    const other = index + direction;
    if (other < 0 || other >= next.length) return;
    [next[index], next[other]] = [next[other], next[index]];
    if (recipeLabels.length) {
      const labels = [...recipeLabels];
      [labels[index], labels[other]] = [labels[other], labels[index]];
      setRecipeLabels(labels);
    }
    update(next);
  };
  return (
    <div className="space-y-4">
      <label className="block space-y-1">
        <span className="text-sm font-medium">Column name</span>
        <Input value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} />
      </label>
      <WaterfallPresetPicker kind="custom"
        currentSteps={draft.steps.map((id) => choices.find((column) => column.id === id)?.name ?? "")}
        stopOnError={draft.stopOnError}
        onApply={(labels, stopOnError) => {
          setRecipeLabels(labels);
          onChange({ ...draft, steps: labels.map(() => ""), stopOnError });
        }} />
      <section className="space-y-3 rounded-xl border p-3.5">
        <div>
          <h4 className="text-sm font-semibold">Lookup order</h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {recipeLabels.length ? "Map each recipe step to a lookup column in this table." : "Each row tries these steps in order and keeps the first result with a value."}
          </p>
        </div>
        {choices.length === 0 ? (
          <p className="rounded-lg bg-muted/50 p-3 text-xs">Add a read-only HTTP Request, native lookup, or email or phone waterfall to use as a step.</p>
        ) : draft.steps.map((value, index) => {
          const label = `Lookup step ${index + 1}`;
          return (
            <div key={index} className="space-y-1.5">
              <p className="break-words text-xs font-medium">{recipeLabels[index] ? `${label} · ${recipeLabels[index]}` : label}</p>
              <div className="flex items-center gap-1">
                <Select value={choices.some((column) => column.id === value) ? value : ""} onValueChange={(selected) =>
                  update(draft.steps.map((item, i) => i === index ? selected : item))}>
                  <SelectTrigger aria-label={label} className="h-8 min-w-0 flex-1 [&>span]:truncate"><SelectValue placeholder="Choose a column" /></SelectTrigger>
                  <SelectContent>
                    {choices.map((column) => <SelectItem key={column.id} value={column.id}
                      disabled={draft.steps.includes(column.id) && value !== column.id}>{column.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button type="button" className="h-7 w-7 shrink-0" variant="ghost" size="icon"
                  aria-label={`Move step ${index + 1} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                <Button type="button" className="h-7 w-7 shrink-0" variant="ghost" size="icon"
                  aria-label={`Move step ${index + 1} down`} disabled={index === draft.steps.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                <Button type="button" className="h-7 w-7 shrink-0" variant="ghost" size="icon"
                  aria-label={`Remove step ${index + 1}`} disabled={draft.steps.length === 1}
                  onClick={() => {
                    setRecipeLabels(recipeLabels.filter((_, step) => step !== index));
                    update(draft.steps.filter((_, step) => step !== index));
                  }}><X className="h-3.5 w-3.5" /></Button>
              </div>
            </div>
          );
        })}
        {choices.length > 0 && (
          <Button type="button" variant="outline" size="sm"
            disabled={draft.steps.length >= Math.min(5, choices.length) || draft.steps.includes("")}
            onClick={() => update([...draft.steps, ""])}><Plus className="h-4 w-4" /> Add lookup step</Button>
        )}
      </section>
      <div className="flex items-center justify-between gap-3 rounded-xl border p-3.5">
        <div>
          <p className="text-sm font-medium">Stop on error</p>
          <p className="text-xs text-muted-foreground">A step with no match still moves to the next lookup.</p>
        </div>
        <Switch aria-label="Stop on error" checked={draft.stopOnError} onCheckedChange={(stopOnError) => onChange({ ...draft, stopOnError })} />
      </div>
    </div>
  );
}
