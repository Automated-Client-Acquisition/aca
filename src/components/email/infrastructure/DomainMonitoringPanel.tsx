import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useDomainDeliveryMonitoring, useSetSendingDomainPaused } from "@/hooks/useEmailSendingDomains";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Activity, Loader2, Pause, Play, RefreshCw } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { DOMAIN_SENDING_LABELS, REPUTATION_SIGNALS, domainLastObservation, domainReputationSignal, domainSendingState } from "@/lib/domain-observations";
import type { EmailSendingDomain } from "@/types/email";

const providerNames: Record<string, string> = {
  gmail: "Google / Gmail", google: "Google", outlook: "Microsoft", microsoft: "Microsoft", yahoo: "Yahoo", other_consumer: "Other consumer", unknown: "Unknown",
};
const dateLabel = (value: string) => new Date(value).toLocaleString();
const probeOutcomeLabels: Record<string, string> = {
  delivered: "Transport delivery recorded",
  smtp_accepted: "SMTP accepted; placement unknown",
  failed_550: "Rejected by receiver",
  spam: "Filtered or quarantined",
  send_failed: "Couldn’t send",
  no_trace: "No confirmed outcome",
  pending: "Awaiting outcome",
};
const percent = (value: number | null) => value === null ? "No data" : `${(value * 100).toFixed(2)}%`;

function SendingStatusBadge({ state }: { state: keyof typeof DOMAIN_SENDING_LABELS }) {
  const held = state === "paused" || state === "unavailable";
  return <Badge variant={held ? "destructive" : "outline"} className="text-[11px] whitespace-nowrap">{DOMAIN_SENDING_LABELS[state]}</Badge>;
}

export function DomainSendingBadge({ domain }: { domain: EmailSendingDomain }) {
  return <SendingStatusBadge state={domainSendingState(domain)} />;
}

export function DomainMonitoringPanel({ domain }: { domain: EmailSendingDomain }) {
  const { userRole, isSuperAdmin } = useAuth();
  const [reason, setReason] = useState("");
  const [confirmPaused, setConfirmPaused] = useState<boolean | null>(null);
  const monitoring = useDomainDeliveryMonitoring(domain.id, true);
  const setPaused = useSetSendingDomainPaused();
  const data = monitoring.data;
  const pausedAt = data ? data.sending_paused_at : domain.sending_paused_at;
  const pauseReason = data ? data.sending_pause_reason : domain.sending_pause_reason;
  const sending = domainSendingState(domain, { pausedAt, technicallyUnusable: data?.technically_unusable });
  const unusable = sending === "unavailable";
  const canManage = isSuperAdmin || userRole === "owner" || userRole === "admin";
  const paused = sending === "paused";
  const canChange = canManage && !unusable && sending !== "unknown" && !monitoring.isLoading && !monitoring.isError && !setPaused.isPending;
  const signal = REPUTATION_SIGNALS[domainReputationSignal(domain)];
  const last = domainLastObservation(domain);
  const probeStatus = data?.probe_status;
  const hasSplit = data?.probes.some((row) => row.smtp_accepted !== undefined);
  const skipLabel = probeStatus?.last_skip_reason === "no_probe_sender" ? "No mailbox eligible for a seed test"
    : probeStatus?.last_skip_reason === "no_probe_seed" ? "No test inbox configured" : null;

  return (
    <div className="space-y-5 pb-2 pt-1">
      <section aria-label="Reputation observations" className="space-y-2 rounded-xl border bg-muted/25 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="flex items-center gap-2 text-sm font-semibold"><Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />Reputation</h4>
          <Button variant="ghost" size="sm" onClick={() => monitoring.refetch()} disabled={monitoring.isFetching} aria-label="Refresh evidence">
            <RefreshCw className={cn("mr-1.5 w-3.5 h-3.5", monitoring.isFetching && "animate-spin")} />Refresh
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2"><DomainReputationBadge domain={domain} />{last && <span className="text-xs text-muted-foreground">Last observation {dateLabel(last.toISOString())}</span>}</div>
        <p className="text-sm text-muted-foreground">{signal.description}</p>
        <p className="text-xs text-muted-foreground">Monitoring doesn’t change your domain’s sending status.</p>
        {domain.last_550_reason && <details className="text-xs text-muted-foreground"><summary className="cursor-pointer">Last receiver response</summary><p className="mt-2 break-all rounded border bg-background p-2 font-mono">{domain.last_550_reason}</p></details>}
      </section>
      <section aria-label="Sending controls" className="flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-semibold">Sending controls</h4><SendingStatusBadge state={sending} /></div>
          <p className="text-xs text-muted-foreground">{unusable ? "This domain is replaced or has an infrastructure issue. Repair it before trying to resume." : "This controls sequence sending from the domain’s mailboxes. Seed tests have their own schedule."}</p>
          {pausedAt && <p className="break-words text-xs text-muted-foreground">Paused {dateLabel(pausedAt)}{pauseReason === "Previously paused automatically; review and resume" ? " · Previous automatic hold, kept in place for review" : pauseReason ? ` · ${pauseReason}` : ""}</p>}
          {!canManage && <p className="text-xs text-muted-foreground">Only owners and admins can change sending status.</p>}
        </div>
        {!unusable && <Button variant={paused ? "default" : "outline"} size="sm" disabled={!canChange} onClick={() => {setReason(""); setConfirmPaused(!paused);}}>
          {setPaused.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : paused ? <Play className="mr-1.5 h-3.5 w-3.5" /> : <Pause className="mr-1.5 h-3.5 w-3.5" />}
          {paused ? "Resume sending…" : "Pause sending…"}
        </Button>}
      </section>
      <AlertDialog open={confirmPaused !== null} onOpenChange={(open) => {if (!open) setConfirmPaused(null);}}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmPaused ? "Pause domain sending?" : "Resume domain sending?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmPaused ? `Sequences won’t send from mailboxes on ${domain.domain} while this domain is paused.`
                : `This lifts the domain hold on ${domain.domain}. Active sequences may use its eligible mailboxes again. Other mailbox and sequence holds stay in place.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirmPaused && <div className="space-y-1">
            <Label htmlFor={`domain-pause-reason-${domain.id}`}>Pause reason <span className="text-muted-foreground">(optional)</span></Label>
            <Input id={`domain-pause-reason-${domain.id}`} maxLength={240} value={reason} onChange={(event) => setReason(event.target.value)} />
          </div>}
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={!canChange || confirmPaused === paused} onClick={() => {
              if (canChange && confirmPaused !== null && confirmPaused !== paused) {
                setPaused.mutate({ domainId: domain.id, paused: confirmPaused, reason: confirmPaused ? reason.trim() : "" });
              }
              setConfirmPaused(null);
            }}>{confirmPaused ? "Pause domain" : "Resume domain"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {monitoring.isLoading && <p className="text-xs text-muted-foreground">Loading delivery evidence…</p>}
      {monitoring.isError && <p className="text-xs text-destructive">{
        /function.*(schema cache|does not exist)|could not find.*function/i.test(monitoring.error.message)
          ? "Domain monitoring is not available yet. The monitoring database update must be applied before these controls can be used."
          : `Could not load monitoring: ${monitoring.error.message}`
      }</p>}
      {data && <Tabs defaultValue="recipients" className="min-w-0 space-y-3">
        <TabsList aria-label="Delivery evidence sources" className="h-auto w-full justify-start gap-1 overflow-x-auto">
          <TabsTrigger value="recipients">Recipient delivery</TabsTrigger>
          <TabsTrigger value="probes">Seed tests</TabsTrigger>
          <TabsTrigger value="google">Google Postmaster</TabsTrigger>
        </TabsList>
        <TabsContent value="recipients" className="min-w-0 space-y-2">
          <h5 className="text-xs font-medium">Recipient delivery · last {data.days} days</h5>
          {data.recipient_providers.length ? <Table className="min-w-[850px]">
            <TableHeader><TableRow>
              <TableHead>Recipient provider</TableHead><TableHead>Attempted</TableHead><TableHead>Delivered confirmed</TableHead><TableHead>Reputation rejected</TableHead><TableHead>Recipient bounces</TableHead><TableHead>Other failures</TableHead><TableHead>Pending / unconfirmed</TableHead>
            </TableRow></TableHeader>
            <TableBody>{data.recipient_providers.map((row) => {
              const confirmed = row.delivered + row.reputation_rejected + row.recipient_bounced;
              return <TableRow key={row.provider}>
                <TableCell>{providerNames[row.provider] || row.provider}</TableCell><TableCell>{row.attempted}</TableCell><TableCell>{row.delivered}</TableCell>
                <TableCell>{row.reputation_rejected} / {confirmed}{confirmed > 0 ? ` (${(row.reputation_rejected / confirmed * 100).toFixed(1)}%)` : " · No evidence"}</TableCell>
                <TableCell>{row.recipient_bounced}</TableCell><TableCell>{row.send_failed ?? 0}</TableCell><TableCell>{row.unconfirmed}</TableCell>
              </TableRow>;
            })}</TableBody>
          </Table> : <p className="text-xs text-muted-foreground">No recipient delivery evidence in this window.</p>}
          <p className="text-xs text-muted-foreground">Attempts include failed sends. Reputation rejection rates use confirmed receiver outcomes (delivered + reputation rejected + recipient bounces); pending handoffs and other failures are excluded. Google / Gmail covers Gmail addresses and custom domains with verified Google MX. Custom recipient domains remain Unknown until their mail provider is verified.</p>
        </TabsContent>
        <TabsContent value="probes" className="min-w-0 space-y-2">
          <h5 className="text-xs font-medium">Seed mailbox tests · last {data.days} days</h5>
          <dl className="grid gap-3 rounded-lg border p-3 text-xs sm:grid-cols-3">
            <div><dt className="text-muted-foreground">Last outcome recorded</dt><dd className="mt-1 font-medium">{domain.last_probe_at ? dateLabel(domain.last_probe_at) : "Not recorded"}</dd></div>
            <div><dt className="text-muted-foreground">Recorded outcome</dt><dd className="mt-1 font-medium">{domain.last_probe_result ? probeOutcomeLabels[domain.last_probe_result] ?? "Outcome recorded" : "No outcome yet"}</dd></div>
            <div><dt className="text-muted-foreground">Next check due</dt><dd className="mt-1 font-medium">{domain.next_probe_at ? dateLabel(domain.next_probe_at) : "No date recorded"}</dd></div>
          </dl>
          {probeStatus && (!probeStatus.has_candidate_sender || !probeStatus.has_seed || skipLabel) && <div className="rounded-lg border bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground" role="status">
            {!probeStatus.has_candidate_sender ? "No ready or paused mailbox is available to run this check."
              : !probeStatus.has_seed ? "There’s no active test inbox for this workspace."
              : skipLabel ? `Last skipped: ${skipLabel}.` : ""}
            {probeStatus.last_skip_at && <span> · {dateLabel(probeStatus.last_skip_at)}</span>}
          </div>}
          {data.probes.length ? <Table className="min-w-[700px]">
            <TableHeader><TableRow><TableHead>Seed provider</TableHead><TableHead>Attempts</TableHead><TableHead>{hasSplit ? "Trace delivery" : "Accepted or delivered"}</TableHead>{hasSplit && <TableHead>SMTP accepted</TableHead>}<TableHead>Reputation rejected</TableHead><TableHead>Spam</TableHead><TableHead>Send failed</TableHead><TableHead>Unconfirmed</TableHead></TableRow></TableHeader>
            <TableBody>{data.probes.map((row) => <TableRow key={row.seed_provider}><TableCell>{providerNames[row.seed_provider] || row.seed_provider}</TableCell><TableCell>{row.attempted}</TableCell><TableCell>{row.delivered}</TableCell>{hasSplit && <TableCell>{row.smtp_accepted ?? "—"}</TableCell>}<TableCell>{row.reputation_rejected}</TableCell><TableCell>{row.spam}</TableCell><TableCell>{row.send_failed}</TableCell><TableCell>{row.unconfirmed}</TableCell></TableRow>)}</TableBody>
          </Table> : <p className="text-xs text-muted-foreground">No probe evidence in this window.</p>}
          <p className="text-xs text-muted-foreground">Seed tests cover configured test addresses only. Trace delivery is reported by the provider; SMTP acceptance is just a handoff. Neither establishes inbox placement.</p>
        </TabsContent>
        <TabsContent value="google" className="min-w-0 space-y-1 text-xs">
          <h5 className="font-medium">Google Postmaster · Gmail-only aggregate</h5>
          {data.gmail_postmaster ? <>
            <p className="text-muted-foreground">Recorded for {dateLabel(data.gmail_postmaster.recorded_for)} · Domain reputation: {data.gmail_postmaster.domain_reputation || "No data"} · IP reputation: {data.gmail_postmaster.ip_reputation || "No data"} · Spam rate: {percent(data.gmail_postmaster.spam_rate)}</p>
            <p className="text-muted-foreground">Authentication success · DKIM {percent(data.gmail_postmaster.dkim_success_ratio)} · SPF {percent(data.gmail_postmaster.spf_success_ratio)} · DMARC {percent(data.gmail_postmaster.dmarc_success_ratio)}</p>
          </> : <p className="text-muted-foreground">No Google Postmaster data available.</p>}
          <p className="text-muted-foreground">Postmaster covers Gmail traffic and may require sufficient volume. It does not represent Microsoft, Yahoo, or every mailbox.</p>
        </TabsContent>
      </Tabs>}
    </div>
  );
}


export function DomainMonitoringDialog({ domain, open, onOpenChange }: {
  domain: EmailSendingDomain;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] sm:max-w-6xl max-h-[90dvh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="break-all pr-5">{domain.domain}</DialogTitle>
          <DialogDescription>Domain monitoring and sending controls.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto pr-1">
          {open && <DomainMonitoringPanel domain={domain} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DomainReputationBadge({ domain }: { domain: EmailSendingDomain }) {
  const signal = domainReputationSignal(domain);
  const attention = signal === "review" || signal === "watch";
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap text-xs", attention ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
    <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-full", attention ? "bg-amber-500" : signal === "recovering" ? "bg-sky-500" : "bg-muted-foreground/50")} />
    {REPUTATION_SIGNALS[signal].label}
  </span>;
}
