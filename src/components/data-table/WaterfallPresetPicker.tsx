import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Pencil, Plus, Trash2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { invokeHttpAction } from "@/hooks/useTableHttpRequests";

type PresetFields = { id: string; name: string };
type ProviderPreset = PresetFields & { kind: "email" | "phone"; providers: string[] };
type CustomPreset = PresetFields & { kind: "custom"; steps: string[]; stop_on_error: boolean };
type Preset = ProviderPreset | CustomPreset;
type Props =
  | { kind: "email" | "phone"; currentProviders: string[]; onApply: (providers: string[]) => void }
  | { kind: "custom"; currentSteps: string[]; stopOnError: boolean; onApply: (steps: string[], stopOnError: boolean) => void };

export function WaterfallPresetPicker(props: Props) {
  const { kind } = props;
  const custom = props.kind === "custom";
  const canSave = custom ? props.currentSteps.length > 0 && props.currentSteps.every((step) => step.trim()) : props.currentProviders.length > 0;
  const queryClient = useQueryClient();
  const { currentOrganization } = useAuth();
  const orgId = currentOrganization?.id;
  const queryKey = ["table-waterfall-presets", orgId, kind];
  const [picked, setPicked] = useState("");
  const [mode, setMode] = useState<"new" | "edit" | null>(null);
  const [name, setName] = useState("");
  const query = useQuery({
    queryKey,
    enabled: !!orgId,
    queryFn: () => invokeHttpAction<{ presets: Preset[] }>(orgId, { action: "waterfall_presets", kind }),
  });
  const chosen = query.data?.presets.find((preset) => preset.id === picked);
  const save = useMutation({
    mutationFn: () => invokeHttpAction<{ preset: Preset }>(orgId, {
      action: "waterfall_save_preset", kind, name: name.trim(),
      ...(custom ? { steps: props.currentSteps, stop_on_error: props.stopOnError } : { providers: props.currentProviders }),
      ...(mode === "edit" && chosen ? { id: chosen.id } : {}),
    }),
    onSuccess: ({ preset }) => {
      queryClient.setQueryData<{ presets: Preset[] }>(queryKey, (snapshot) => ({
        presets: [...(snapshot?.presets ?? []).filter(({ id }) => id !== preset.id), preset].sort((a, b) => a.name.localeCompare(b.name)),
      }));
      setPicked(preset.id);
      setMode(null);
      setName("");
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => invokeHttpAction(orgId, { action: "waterfall_delete_preset", kind, id }),
    onSuccess: (_, id) => {
      queryClient.setQueryData<{ presets: Preset[] }>(queryKey, (snapshot) => ({
        presets: (snapshot?.presets ?? []).filter((item) => item.id !== id),
      }));
      setPicked("");
      setMode(null);
    },
  });

  return (
    <div className="space-y-2.5 rounded-lg border p-3">
      <div className="flex items-center gap-2 text-sm font-medium"><Bookmark className="h-4 w-4" /> Waterfall presets</div>
      <Select value={chosen?.id ?? ""} onValueChange={(id) => {
        const preset = query.data?.presets.find((item) => item.id === id);
        if (!preset) return;
        setPicked(id);
        setMode(null);
        save.reset();
        if (props.kind === "custom" && preset.kind === "custom") props.onApply(preset.steps, preset.stop_on_error);
        else if (props.kind !== "custom" && preset.kind !== "custom") props.onApply(preset.providers);
      }}>
        <SelectTrigger className="h-8" aria-label="Apply a waterfall preset"><SelectValue placeholder={query.isPending ? "Loading presets…" : "Apply a saved preset"} /></SelectTrigger>
        <SelectContent>
          {query.data?.presets.length ? query.data.presets.map((preset) => (
            <SelectItem key={preset.id} value={preset.id}>{preset.name}</SelectItem>
          )) : <SelectItem disabled value="__empty">No saved presets</SelectItem>}
        </SelectContent>
      </Select>
      {!mode ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!canSave}
            onClick={() => { save.reset(); setMode("new"); setName(""); }}><Plus className="h-3.5 w-3.5" /> {custom ? "Save lookup recipe" : "Save current order"}</Button>
          {chosen && (
            <>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Update selected preset" disabled={!canSave}
                onClick={() => { save.reset(); setMode("edit"); setName(chosen.name); }}><Pencil className="h-4 w-4" /></Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Delete selected preset"
                    disabled={remove.isPending}><Trash2 className="h-4 w-4" /></Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="w-[calc(100%-2rem)] rounded-xl">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {chosen.name}?</AlertDialogTitle>
                    <AlertDialogDescription>{custom ? "Existing columns keep their lookup steps." : "Existing columns keep their provider order."}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => remove.mutate(chosen.id)}>Delete preset</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}
        </div>
      ) : (
        <>
          <label className="block space-y-1">
            <span className="text-xs font-medium">Preset name</span>
            <Input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={100} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="outline" disabled={save.isPending} onClick={() => { setMode(null); save.reset(); }}>Cancel</Button>
            <Button type="button" size="sm" variant="cta" disabled={save.isPending || !name.trim() || !canSave}
              onClick={() => save.mutate()}>{mode === "edit" ? "Update preset" : "Save preset"}</Button>
          </div>
        </>
      )}
      {(query.error || save.error || remove.error) && <p role="alert" className="text-xs text-destructive">
        {(query.error || save.error || remove.error)?.message}
      </p>}
    </div>
  );
}
