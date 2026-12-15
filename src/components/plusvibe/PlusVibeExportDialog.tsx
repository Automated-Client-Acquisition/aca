import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmailToolLogo } from "@/components/icons/EmailToolLogos";
import { useToolConnections } from "@/hooks/useToolConnections";
import { useEmailSequences } from "@/hooks/useEmailSequences";
import {
  useCreatePlusVibeCampaign,
  usePlusVibeAccounts,
  usePlusVibeSequencePreview,
} from "@/hooks/usePlusVibe";
import { useToast } from "@/hooks/use-toast";

interface PlusVibeExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fixed sequence (from the sequence editor); otherwise the user picks one. */
  sequenceId?: string;
  sequenceName?: string;
  /** Fixed connection (from the campaigns dialog); otherwise the user picks one. */
  connectionId?: string;
  onCreated?: (campaignId: string) => void;
}

/** Builds a PlusVibe campaign (steps, A/B variations, schedule, senders) from an ACA email sequence. */
export function PlusVibeExportDialog({
  open,
  onOpenChange,
  sequenceId: fixedSequenceId,
  sequenceName,
  connectionId: fixedConnectionId,
  onCreated,
}: PlusVibeExportDialogProps) {
  const { toast } = useToast();
  const { data: connections } = useToolConnections("plusvibe");
  const { data: sequences } = useEmailSequences(open && !fixedSequenceId);

  const [connectionId, setConnectionId] = useState(fixedConnectionId ?? "");
  const [sequenceId, setSequenceId] = useState(fixedSequenceId ?? "");
  const [name, setName] = useState(sequenceName ?? "");
  const [accountIds, setAccountIds] = useState<string[]>([]);
  const [launch, setLaunch] = useState(false);

  // Reset the form each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setConnectionId(fixedConnectionId ?? "");
    setSequenceId(fixedSequenceId ?? "");
    setName(sequenceName ?? "");
    setAccountIds([]);
    setLaunch(false);
  }, [open, fixedConnectionId, fixedSequenceId, sequenceName]);

  // Default to the first PlusVibe connection once the list has loaded.
  useEffect(() => {
    if (open && !connectionId && connections?.[0]?.id) setConnectionId(connections[0].id);
  }, [open, connectionId, connections]);

  const { data: accountsData, isLoading: accountsLoading } = usePlusVibeAccounts(connectionId, open);
  const preview = usePlusVibeSequencePreview(open ? connectionId : null, sequenceId);
  const create = useCreatePlusVibeCampaign();

  useEffect(() => {
    if (!name && preview.data?.sequenceName) setName(preview.data.sequenceName);
  }, [preview.data?.sequenceName, name]);

  const accounts = useMemo(
    () => (accountsData?.accounts ?? []).filter((a) => a.id && a.email),
    [accountsData],
  );
  const steps = preview.data?.sequences ?? [];

  const toggleAccount = (id: string) =>
    setAccountIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handleCreate = async () => {
    if (!connectionId || !sequenceId) return;
    try {
      const res = await create.mutateAsync({
        connectionId,
        sequenceId,
        name: name.trim() || undefined,
        emailAccountIds: accountIds,
        launch: launch && accountIds.length > 0,
      });
      toast({
        title: res.launched ? "PlusVibe campaign launched" : "PlusVibe campaign created",
        description: res.launchError
          ? `"${res.name}" was created with ${res.steps} steps, but PlusVibe refused to launch it: ${res.launchError}`
          : `"${res.name}" has ${res.steps} step${res.steps === 1 ? "" : "s"}${res.launched ? " and is sending" : ". Launch it when you're ready"}.`,
        variant: res.launchError ? "destructive" : undefined,
      });
      onCreated?.(res.campaignId);
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Could not create the PlusVibe campaign",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  const noConnection = connections && connections.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <EmailToolLogo toolType="plusvibe" size="sm" />
            Create a PlusVibe campaign
          </DialogTitle>
          <DialogDescription>
            Copies this sequence's emails, A/B variations, delays and send window into a new PlusVibe campaign.
            Then push leads to it from a lead list.
          </DialogDescription>
        </DialogHeader>

        {noConnection ? (
          <p className="text-sm text-muted-foreground py-6">
            Connect PlusVibe in Settings &gt; Integrations first.
          </p>
        ) : (
          <div className="space-y-4 py-2">
            {!fixedConnectionId && (connections?.length ?? 0) > 1 && (
              <div className="space-y-2">
                <Label>PlusVibe workspace</Label>
                <Select value={connectionId} onValueChange={(v) => { setConnectionId(v); setAccountIds([]); }}>
                  <SelectTrigger><SelectValue placeholder="Choose a connection" /></SelectTrigger>
                  <SelectContent>
                    {connections?.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}{c.external_workspace_name ? ` · ${c.external_workspace_name}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {!fixedSequenceId && (
              <div className="space-y-2">
                <Label>ACA email sequence</Label>
                <Select value={sequenceId} onValueChange={(v) => { setSequenceId(v); setName(""); }}>
                  <SelectTrigger><SelectValue placeholder="Choose a sequence" /></SelectTrigger>
                  <SelectContent>
                    {sequences?.map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="pv-name">Campaign name</Label>
              <Input id="pv-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Campaign name" />
            </div>

            {sequenceId && (
              <div className="rounded-md border p-3 text-sm space-y-2">
                {preview.isLoading ? (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Reading the sequence...
                  </div>
                ) : preview.error ? (
                  <p className="text-destructive">{(preview.error as Error).message}</p>
                ) : (
                  <>
                    <p className="font-medium">
                      {steps.length} step{steps.length === 1 ? "" : "s"}:{" "}
                      <span className="font-normal text-muted-foreground">
                        {steps
                          .map((s) => `${s.variations.length > 1 ? `${s.variations.length} variations` : "1 email"}${s.wait_time ? `, wait ${s.wait_time}d` : ""}`)
                          .join(" → ")}
                      </span>
                    </p>
                    {preview.data?.warnings.map((w) => (
                      <p key={w} className="flex gap-2 text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label>Sending accounts</Label>
              {accountsLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading PlusVibe accounts...
                </div>
              ) : accounts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No sending accounts in this PlusVibe workspace.</p>
              ) : (
                <ScrollArea className="h-40 rounded-md border">
                  <div className="p-2 space-y-1">
                    {accounts.map((a) => (
                      <label key={a.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted cursor-pointer">
                        <Checkbox checked={accountIds.includes(a.id)} onCheckedChange={() => toggleAccount(a.id)} />
                        <span className="flex-1 truncate">{a.email}</span>
                        <span className="text-xs text-muted-foreground">{a.status?.toLowerCase()}</span>
                      </label>
                    ))}
                  </div>
                </ScrollArea>
              )}
              <p className="text-xs text-muted-foreground">
                {accountIds.length
                  ? `${accountIds.length} account${accountIds.length === 1 ? "" : "s"} selected.`
                  : "None selected: add senders in PlusVibe before launching."}
              </p>
            </div>

            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <Label htmlFor="pv-launch">Launch now</Label>
                <p className="text-xs text-muted-foreground">Needs at least one sending account. Off creates it paused.</p>
              </div>
              <Switch id="pv-launch" checked={launch} disabled={!accountIds.length} onCheckedChange={setLaunch} />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            variant="cta"
            onClick={handleCreate}
            disabled={noConnection || !connectionId || !sequenceId || !steps.length || create.isPending}
          >
            {create.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Creating...</> : "Create campaign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
