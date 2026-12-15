import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Flame, Loader2, Plus, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmailToolLogo } from "@/components/icons/EmailToolLogos";
import type { ToolConnection } from "@/hooks/useToolConnections";
import {
  useAcaMailboxCandidates,
  usePlusVibeMailboxes,
  usePushMailboxesToPlusVibe,
  useSetPlusVibeWarmup,
} from "@/hooks/usePlusVibe";
import { useToast } from "@/hooks/use-toast";

const fmtPct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(Number(v) * 10) / 10}%`);

/** PlusVibe sending accounts: warmup placement + sending stats, warmup on/off, add ACA mailboxes. */
export function PlusVibeMailboxesDialog({
  connection,
  open,
  onOpenChange,
}: {
  connection: ToolConnection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const { data, isLoading, error, refetch, isFetching } = usePlusVibeMailboxes(open ? connection.id : null);
  const setWarmup = useSetPlusVibeWarmup();
  const [selected, setSelected] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => { if (!open) setSelected([]); }, [open]);

  const accounts = data?.accounts ?? [];
  const allSelected = accounts.length > 0 && selected.length === accounts.length;

  const toggleWarmup = async (enable: boolean, ids = selected) => {
    try {
      const res = await setWarmup.mutateAsync({ connectionId: connection.id, accountIds: ids, enable });
      toast({ title: `Warmup ${enable ? "on" : "off"} for ${res.updated} account${res.updated === 1 ? "" : "s"}` });
      setSelected([]);
    } catch (err) {
      toast({ title: "PlusVibe refused", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[1050px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <EmailToolLogo toolType="plusvibe" size="sm" />
              PlusVibe sending accounts · {connection.external_workspace_name || connection.name}
            </DialogTitle>
            <DialogDescription>Warmup placement and campaign stats over the last {data?.days ?? 14} days.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              {selected.length > 0 && (
                <>
                  <Button variant="outline" size="sm" disabled={setWarmup.isPending} onClick={() => toggleWarmup(true)}>
                    <Flame className="h-4 w-4 mr-2" />Warmup on ({selected.length})
                  </Button>
                  <Button variant="outline" size="sm" disabled={setWarmup.isPending} onClick={() => toggleWarmup(false)}>
                    Warmup off ({selected.length})
                  </Button>
                </>
              )}
            </div>
            <Button variant="cta" size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />Add ACA mailboxes
            </Button>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : error ? (
            <p className="text-sm text-destructive py-6">{(error as Error).message}</p>
          ) : accounts.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">No sending accounts in this PlusVibe workspace yet.</p>
          ) : (
            <div className="max-h-[60vh] overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={(c) => setSelected(c ? accounts.map((a) => a.id) : [])}
                        aria-label="Select all"
                      />
                    </TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Warmup</TableHead>
                    <TableHead className="text-right">Inbox</TableHead>
                    <TableHead className="text-right">Spam</TableHead>
                    <TableHead className="text-right">Sent</TableHead>
                    <TableHead className="text-right">Reply</TableHead>
                    <TableHead className="text-right">Bounce</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {accounts.map((a) => {
                    const spam = Number(a.warmup.spamPercent ?? 0);
                    return (
                      <TableRow key={a.id}>
                        <TableCell>
                          <Checkbox
                            checked={selected.includes(a.id)}
                            onCheckedChange={(c) => setSelected((prev) => (c ? [...prev, a.id] : prev.filter((x) => x !== a.id)))}
                            aria-label={`Select ${a.email}`}
                          />
                        </TableCell>
                        <TableCell className="max-w-[260px]">
                          <div className="truncate font-medium">{a.email}</div>
                          {a.acaMailbox && <div className="text-xs text-muted-foreground">Also an ACA mailbox</div>}
                        </TableCell>
                        <TableCell>
                          <Badge variant={a.status === "ACTIVE" ? "secondary" : "destructive"}>{(a.status ?? "unknown").toLowerCase()}</Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Switch
                            checked={a.warmupStatus === "ACTIVE"}
                            disabled={setWarmup.isPending}
                            onCheckedChange={(c) => toggleWarmup(c, [a.id])}
                            aria-label={`Warmup for ${a.email}`}
                          />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(a.warmup.inboxPercent)}</TableCell>
                        <TableCell className={`text-right tabular-nums ${spam >= 10 ? "text-destructive font-medium" : ""}`}>
                          {fmtPct(a.warmup.spamPercent)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{a.sending.sent ?? "–"}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(a.sending.replyRate)}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtPct(a.sending.bounceRate)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AddAcaMailboxesDialog connection={connection} open={addOpen} onOpenChange={setAddOpen} />
    </>
  );
}

function AddAcaMailboxesDialog({
  connection,
  open,
  onOpenChange,
}: {
  connection: ToolConnection;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const { data, isLoading, error } = useAcaMailboxCandidates(connection.id, open);
  const push = usePushMailboxesToPlusVibe();
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [enableWarmup, setEnableWarmup] = useState(true);
  const [warmupDaily, setWarmupDaily] = useState("20");

  useEffect(() => {
    if (open) { setSelected([]); setFilter(""); setEnableWarmup(true); setWarmupDaily("20"); }
  }, [open]);

  const pushable = useMemo(
    () => (data?.mailboxes ?? []).filter((m) => !m.inPlusVibe && m.hasCredentials),
    [data],
  );
  const shown = useMemo(
    () => pushable.filter((m) => !filter || m.email.toLowerCase().includes(filter.toLowerCase())),
    [pushable, filter],
  );
  const alreadyIn = (data?.mailboxes ?? []).filter((m) => m.inPlusVibe).length;
  const hasM365 = pushable.some((m) => selected.includes(m.id) && m.connectionType === "m365");

  const handlePush = async () => {
    try {
      const res = await push.mutateAsync({
        connectionId: connection.id,
        mailboxIds: selected,
        enableWarmup,
        warmupDailyLimit: Number(warmupDaily) || undefined,
      });
      toast({
        title: `${res.submitted} mailbox${res.submitted === 1 ? "" : "es"} sent to PlusVibe`,
        description: [
          "PlusVibe adds them in the background and emails your PlusVibe account the result.",
          res.skipped.length ? `${res.skipped.length} skipped: ${res.skipped.slice(0, 3).map((s) => `${s.email} (${s.reason})`).join("; ")}${res.skipped.length > 3 ? "…" : ""}` : "",
        ].filter(Boolean).join(" "),
      });
      onOpenChange(false);
    } catch (err) {
      toast({ title: "Could not send mailboxes to PlusVibe", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Add ACA mailboxes to PlusVibe</DialogTitle>
          <DialogDescription>
            {pushable.length} mailbox{pushable.length === 1 ? "" : "es"} can be added
            {alreadyIn ? ` (${alreadyIn} already in this workspace)` : ""}.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : error ? (
          <p className="text-sm text-destructive">{(error as Error).message}</p>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              <Input placeholder="Filter by address or domain" value={filter} onChange={(e) => setFilter(e.target.value)} />
              <Button
                variant="outline"
                onClick={() => setSelected((prev) => [...new Set([...prev, ...shown.map((m) => m.id)])])}
                disabled={!shown.length}
              >
                Select {shown.length}
              </Button>
            </div>
            <ScrollArea className="h-56 rounded-md border">
              <div className="p-2 space-y-1">
                {shown.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted cursor-pointer">
                    <Checkbox
                      checked={selected.includes(m.id)}
                      onCheckedChange={(c) => setSelected((prev) => (c ? [...prev, m.id] : prev.filter((x) => x !== m.id)))}
                    />
                    <span className="flex-1 truncate">{m.email}</span>
                    <span className="text-xs text-muted-foreground">{m.connectionType}</span>
                  </label>
                ))}
                {!shown.length && <p className="text-sm text-muted-foreground p-2">No mailboxes to add.</p>}
              </div>
            </ScrollArea>

            <div className="flex items-center justify-between rounded-md border p-3 gap-3">
              <div>
                <Label htmlFor="pv-warmup">Turn on PlusVibe warmup</Label>
                <p className="text-xs text-muted-foreground">With ramp-up, starting at the daily limit below.</p>
              </div>
              <div className="flex items-center gap-2">
                {enableWarmup && (
                  <Input className="w-20" type="number" min={1} value={warmupDaily} onChange={(e) => setWarmupDaily(e.target.value)} aria-label="Warmup emails per day" />
                )}
                <Switch id="pv-warmup" checked={enableWarmup} onCheckedChange={setEnableWarmup} />
              </div>
            </div>

            <div className="flex gap-2 rounded-md bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>The selected mailboxes' SMTP and IMAP passwords are sent to PlusVibe so it can send and read mail from them.</p>
                <p>If ACA also keeps sending or warming them, both apps count toward the mailbox's real daily volume.</p>
                {hasM365 && <p>Microsoft 365 mailboxes need SMTP AUTH allowed on the tenant; PlusVibe's result email will say if one is refused.</p>}
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="cta" onClick={handlePush} disabled={!selected.length || push.isPending}>
            {push.isPending ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Sending...</> : `Add ${selected.length || ""} to PlusVibe`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
