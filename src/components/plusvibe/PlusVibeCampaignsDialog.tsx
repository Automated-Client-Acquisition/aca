import { useState } from "react";
import { Archive, Loader2, Pause, Play, Plus, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { EmailToolLogo } from "@/components/icons/EmailToolLogos";
import { usePlusVibeCampaignAction, usePlusVibeCampaigns, type PlusVibeCampaign } from "@/hooks/usePlusVibe";
import type { ToolConnection } from "@/hooks/useToolConnections";
import { useToast } from "@/hooks/use-toast";
import { PlusVibeExportDialog } from "@/components/plusvibe/PlusVibeExportDialog";

const pct = (n: number | null, d: number | null) =>
  n != null && d ? `${Math.round((n / d) * 1000) / 10}%` : "–";

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: "bg-green-600 hover:bg-green-700 text-white",
  PAUSED: "bg-amber-500 hover:bg-amber-600 text-white",
  COMPLETED: "bg-slate-500 hover:bg-slate-600 text-white",
};

/** PlusVibe campaigns of one connection: stats over 30 days, launch/pause, re-sync, archive. */
export function PlusVibeCampaignsDialog({
  connection,
  open,
  onOpenChange,
}: {
  connection: ToolConnection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const { data, isLoading, error, refetch, isFetching } = usePlusVibeCampaigns(open ? connection.id : null);
  const action = usePlusVibeCampaignAction();
  const [exportOpen, setExportOpen] = useState(false);
  const [archiving, setArchiving] = useState<PlusVibeCampaign | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = async (c: PlusVibeCampaign, kind: "launch" | "pause" | "archive" | "sync_sequence") => {
    setBusyId(c.id);
    try {
      const res = await action.mutateAsync({ connectionId: connection.id, campaignId: c.id, action: kind });
      const label = { launch: "launched", pause: "paused", archive: "archived", sync_sequence: "updated from its sequence" }[kind];
      toast({
        title: `"${c.name}" ${label}`,
        description: kind === "sync_sequence" && res.warnings?.length ? res.warnings.join(" ") : undefined,
      });
    } catch (err) {
      toast({ title: "PlusVibe refused", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  const campaigns = data?.campaigns ?? [];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[1000px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <EmailToolLogo toolType="plusvibe" size="sm" />
              PlusVibe campaigns · {connection.external_workspace_name || connection.name}
            </DialogTitle>
            <DialogDescription>Stats cover the last 30 days. Replies land in the ACA inbox.</DialogDescription>
          </DialogHeader>

          <div className="flex justify-between gap-2">
            <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
              <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="cta" size="sm" onClick={() => setExportOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              New from ACA sequence
            </Button>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : error ? (
            <p className="text-sm text-destructive py-6">{(error as Error).message}</p>
          ) : campaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No campaigns in this PlusVibe workspace yet.</p>
          ) : (
            <div className="max-h-[60vh] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Campaign</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Contacted</TableHead>
                    <TableHead className="text-right">Sent</TableHead>
                    <TableHead className="text-right">Replied</TableHead>
                    <TableHead className="text-right">Positive</TableHead>
                    <TableHead className="text-right">Bounced</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {campaigns.map((c) => {
                    const s = c.stats;
                    const busy = busyId === c.id;
                    return (
                      <TableRow key={c.id}>
                        <TableCell className="max-w-[260px]">
                          <div className="font-medium truncate">{c.name}</div>
                          {c.linkedSequence && (
                            <div className="text-xs text-muted-foreground truncate">
                              From sequence: {c.linkedSequence.name ?? "deleted sequence"}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge className={STATUS_STYLE[c.status] ?? ""} variant={STATUS_STYLE[c.status] ? "default" : "secondary"}>
                            {c.status?.toLowerCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{s.contacted ?? "–"}</TableCell>
                        <TableCell className="text-right tabular-nums">{s.sent ?? "–"}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {s.replied ?? "–"} <span className="text-xs text-muted-foreground">{pct(s.replied, s.contacted)}</span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {s.positive ?? "–"} <span className="text-xs text-muted-foreground">{pct(s.positive, s.contacted)}</span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {s.bounced ?? "–"} <span className="text-xs text-muted-foreground">{pct(s.bounced, s.sent)}</span>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin inline" />
                          ) : (
                            <div className="flex justify-end gap-1">
                              {c.status === "ACTIVE" ? (
                                <IconAction label="Pause" onClick={() => run(c, "pause")}><Pause className="h-4 w-4" /></IconAction>
                              ) : c.status !== "COMPLETED" ? (
                                <IconAction label="Launch" onClick={() => run(c, "launch")}><Play className="h-4 w-4" /></IconAction>
                              ) : null}
                              {c.linkedSequence?.id && (
                                <IconAction label="Update steps from the ACA sequence" onClick={() => run(c, "sync_sequence")}>
                                  <RefreshCw className="h-4 w-4" />
                                </IconAction>
                              )}
                              <IconAction label="Archive" onClick={() => setArchiving(c)}><Archive className="h-4 w-4" /></IconAction>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <PlusVibeExportDialog open={exportOpen} onOpenChange={setExportOpen} connectionId={connection.id} />

      <AlertDialog open={!!archiving} onOpenChange={(o) => !o && setArchiving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive "{archiving?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              PlusVibe stops sending it and moves it to archived campaigns. Lead data is kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (archiving) run(archiving, "archive"); setArchiving(null); }}
            >
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
