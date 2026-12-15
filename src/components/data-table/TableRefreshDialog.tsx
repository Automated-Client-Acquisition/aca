import { useState } from "react";
import { Loader2, RotateCw } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { invokeHttpAction } from "@/hooks/useTableHttpRequests";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { TABLE_REFRESH_SCHEDULES, type TableRefreshSchedule as Schedule } from "@/lib/table-refresh";

type RefreshSettings = {
  supported: boolean;
  source: "http_api" | "finder" | null;
  schedule: Schedule;
  mode: "append" | "upsert";
  identity_field: string | null;
  identity_fields: Array<{ value: string; label: string }>;
  max_rows: number;
  next_refresh_at: string | null;
};
type Draft = Pick<RefreshSettings, "schedule" | "mode" | "identity_field"> & { max_rows: string };
const textDate = (date: string) => new Date(date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function TableRefreshDialog({ listId, running, onClose }: {
  listId: string; running: boolean; onClose: () => void;
}) {
  const { currentOrganization } = useAuth();
  const organizationId = currentOrganization?.id;
  const queryClient = useQueryClient();
  const queryKey = ["table-source-refresh", organizationId, listId];
  const settings = useQuery({
    queryKey,
    enabled: !!organizationId,
    queryFn: () => invokeHttpAction<RefreshSettings>(organizationId, { action: "get_table_refresh", list_id: listId }),
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const current = draft ?? (settings.data ? {
    schedule: settings.data.schedule,
    mode: settings.data.mode,
    identity_field: settings.data.identity_field ?? settings.data.identity_fields.find((item) => item.value.toLowerCase() === "id")?.value ?? null,
    max_rows: String(settings.data.max_rows),
  } : null);
  const limit = Number(current?.max_rows);
  const valid = !!current && Number.isInteger(limit) && limit >= 1 && limit <= 50_000;
  const save = useMutation({
    mutationFn: (next: Draft) => invokeHttpAction<RefreshSettings>(organizationId, {
      action: "set_table_refresh", list_id: listId, ...next, max_rows: Number(next.max_rows),
    }),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      setDraft(null);
    },
  });
  const run = useMutation({
    mutationFn: () => invokeHttpAction<{ already_running: boolean }>(organizationId, { action: "refresh_table_now", list_id: listId }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["data-table-import", listId] });
      toast.success(result.already_running ? "A refresh is already running" : "Source refresh queued");
      onClose();
    },
  });
  const busy = save.isPending || run.isPending;
  const requireIdentity = settings.data?.source === "http_api";
  const identityAvailable = !!current?.identity_field || !requireIdentity;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 pb-4 pt-5 text-left">
          <DialogTitle>Refresh source</DialogTitle>
          <DialogDescription>Fetch records again using this table’s saved source.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {settings.isPending && <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading source settings</div>}
          {settings.error && <p role="alert" className="text-sm text-destructive">{settings.error.message}</p>}
          {settings.data && !settings.data.supported && <p className="text-sm text-muted-foreground">This table doesn’t have a source that can be refreshed.</p>}
          {settings.data?.supported && current && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block min-w-0 space-y-1.5">
                  <span className="text-sm font-medium">Refresh schedule</span>
                  <Select value={current.schedule} onValueChange={(schedule: Schedule) => setDraft({ ...current, schedule })} disabled={busy}>
                    <SelectTrigger aria-label="Refresh schedule"><SelectValue /></SelectTrigger>
                    <SelectContent>{TABLE_REFRESH_SCHEDULES.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}</SelectContent>
                  </Select>
                </label>
                <label className="block min-w-0 space-y-1.5">
                  <span className="text-sm font-medium">Maximum rows per refresh</span>
                  <Input type="number" min={1} max={50_000} value={current.max_rows} onChange={(event) => setDraft({ ...current, max_rows: event.target.value })} disabled={busy} />
                </label>
              </div>
              {requireIdentity && (
                <div className="space-y-1.5">
                  <span className="text-sm font-medium">Record identity</span>
                  <Select value={current.identity_field ?? ""} onValueChange={(identity_field) => setDraft({ ...current, identity_field })} disabled={busy}>
                    <SelectTrigger aria-label="Record identity"><SelectValue placeholder="Choose a unique source field" /></SelectTrigger>
                    <SelectContent>{settings.data.identity_fields.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">Choose a field that stays the same across refreshes, such as a contact ID.</p>
                </div>
              )}
              {settings.data.source === "http_api" && <div className="space-y-1.5">
                <span className="text-sm font-medium">When a record already exists</span>
                <Select value={current.mode} onValueChange={(mode: Draft["mode"]) => setDraft({ ...current, mode })} disabled={busy}>
                  <SelectTrigger aria-label="When a record already exists"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="append">Keep existing data</SelectItem>
                    <SelectItem value="upsert">Update imported fields</SelectItem>
                  </SelectContent>
                </Select>
              </div>}
              {settings.data.source === "finder" && <p className="text-sm text-muted-foreground">The refresh adds new matches from the saved Finder search.</p>}
              {settings.data.next_refresh_at && (
                <p className="text-sm text-muted-foreground">Next refresh {textDate(settings.data.next_refresh_at)}</p>
              )}
              {(save.error || run.error) && <p role="alert" className="text-sm text-destructive">{(save.error ?? run.error)?.message}</p>}
            </>
          )}
        </div>
        <DialogFooter className="flex-wrap gap-2 border-t px-5 py-3">
          <Button type="button" variant="outline" disabled={!valid || !identityAvailable || busy || running || !settings.data?.supported}
            onClick={() => current && save.mutate(current, { onSuccess: () => run.mutate() })}>
            <RotateCw className="h-4 w-4" /> Refresh now
          </Button>
          <Button type="button" variant="cta" disabled={!valid || (current?.schedule !== "off" && !identityAvailable) || busy || !settings.data?.supported}
            onClick={() => current && save.mutate(current, { onSuccess: () => { toast.success("Source refresh settings saved"); onClose(); } })}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
