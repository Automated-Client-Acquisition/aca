import { useState } from "react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Shield,
  Mail,
  RefreshCw,
  Trash2,
  Settings2,
  Users,

  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  Replace,

  Activity,
  Download,
  Cloud,
} from "lucide-react";
import type { EmailSendingDomain } from "@/types/email";
import { useCheckDomainStatus, useVerifyDns, useReplaceBurnedDomain } from "@/hooks/useEmailSendingDomains";
import { useDnsProvider } from "@/hooks/useDnsProviders";
import { DomainMonitoringDialog, DomainReputationBadge, DomainSendingBadge } from "./DomainMonitoringPanel";
import { DomainConfigPanel } from "./DomainConfigPanel";
import { ProvisionMailboxesDialog } from "./ProvisionMailboxesDialog";
import { CredentialExportDialog } from "./CredentialExportDialog";
import { MigrateDomainToCloudflareDialog } from "./MigrateDomainToCloudflareDialog";

interface SendingDomainCardProps {
  domain: EmailSendingDomain;
  onDelete: (id: string, name: string) => void;
}

function VMStatusBadge({ status, infraType }: { status: EmailSendingDomain["vm_status"]; infraType?: string }) {
  const isAcs = infraType === "acs";
  const config: Record<string, { variant: "secondary" | "destructive" | "outline"; label: string; className?: string }> = {
    running: { variant: "outline", label: isAcs ? "ACS Active" : "Running", className: "border-green-500/30 text-green-400 bg-green-500/10" },
    provisioning: { variant: "secondary", label: "Provisioning" },
    pending: { variant: "secondary", label: "Pending" },
    stopped: { variant: "outline", label: "Stopped" },
    error: { variant: "destructive", label: "Error" },
    deleting: { variant: "destructive", label: "Deleting..." },
  };
  const c = config[status] || { variant: "outline" as const, label: status };
  return (
    <Badge variant={c.variant} className={cn("flex items-center gap-1", c.className)}>
      {(status === "deleting" || status === "provisioning") && (
        <Loader2 className="w-3 h-3 animate-spin" />
      )}
      {c.label}
    </Badge>
  );
}

function DnsStatusBadge({ status }: { status: EmailSendingDomain["dns_status"] }) {
  if (status === "verified") {
    return <Badge variant="outline" className="border-green-500/30 text-green-400 bg-green-500/10">DNS Verified</Badge>;
  }
  const config: Record<string, { variant: "secondary" | "destructive" | "outline"; label: string }> = {
    records_generated: { variant: "secondary", label: "DNS Pending" },
    pending: { variant: "outline", label: "DNS Pending" },
    error: { variant: "destructive", label: "DNS Error" },
  };
  const c = config[status] || { variant: "outline" as const, label: status };
  return <Badge variant={c.variant}>{c.label}</Badge>;
}

function ConnectionIndicator({ metadata }: { metadata: Record<string, unknown> }) {
  const healthCheck = metadata?.last_health_check as Record<string, unknown> | undefined;
  if (!healthCheck) return null;

  const smtpOk = healthCheck.smtp_connected as boolean;
  const imapOk = healthCheck.imap_connected as boolean;

  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="flex items-center gap-1">
        {smtpOk ? (
          <CheckCircle2 className="w-3 h-3 text-green-400" />
        ) : (
          <XCircle className="w-3 h-3 text-destructive" />
        )}
        SMTP
      </span>
      <span className="flex items-center gap-1">
        {imapOk ? (
          <CheckCircle2 className="w-3 h-3 text-green-400" />
        ) : (
          <XCircle className="w-3 h-3 text-destructive" />
        )}
        IMAP
      </span>
    </div>
  );
}

function IpRotationCountdown({ ipAssignedAt }: { ipAssignedAt: string | null }) {
  if (!ipAssignedAt) return null;
  const assigned = new Date(ipAssignedAt);
  const nextRotation = new Date(assigned.getTime() + 14 * 24 * 60 * 60 * 1000);
  const daysLeft = Math.max(0, Math.round((nextRotation.getTime() - Date.now()) / (24 * 60 * 60 * 1000)));
  return (
    <span className="text-xs text-muted-foreground">
      IP rotation in {daysLeft}d
    </span>
  );
}

export function SendingDomainCard({ domain, onDelete }: SendingDomainCardProps) {
  const [showConfig, setShowConfig] = useState(false);
  const [showMigrate, setShowMigrate] = useState(false);
  const { data: dnsProviderStatus } = useDnsProvider();
  const cloudflareConnected = !!dnsProviderStatus?.connected;
  const [showMailboxes, setShowMailboxes] = useState(false);
  const [showMonitoring, setShowMonitoring] = useState(false);
  const [showReplace, setShowReplace] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [newDomain, setNewDomain] = useState("");
  const checkStatus = useCheckDomainStatus();
  const verifyDns = useVerifyDns();
  const replaceDomain = useReplaceBurnedDomain();

  const healthCheck = domain.metadata?.last_health_check as Record<string, unknown> | undefined;
  const blacklisted = healthCheck?.blacklisted as boolean | undefined;
  const isBurned = domain.domain_health === "burned";
  const isReplaced = !!domain.replaced_by_id;
  const bouncePercent = domain.bounce_rate ? Math.round(domain.bounce_rate * 10000) / 100 : 0;
  const spamPercent = domain.spam_rate ? Math.round(domain.spam_rate * 10000) / 100 : 0;
  const dkimPending = !domain.dkim_verified && (domain.dns_records || []).some(
    (r) =>
      r.name.includes("._domainkey.") &&
      r.value.includes("will be available after")
  );
  // Surface duplicate-policy / extra-MX conflicts the verifier persists on each
  // record. These break deliverability silently even when the expected record
  // is present, so we always show a destructive badge when any exist.
  const conflictRecords = (domain.dns_records || []).filter((r) => !!r.conflict);
  const conflictCount = conflictRecords.length;

  const handleReplace = () => {
    if (!newDomain.trim()) return;
    replaceDomain.mutate(
      { burned_domain_id: domain.id, new_domain: newDomain.trim().toLowerCase() },
      {
        onSuccess: () => {
          setShowReplace(false);
          setNewDomain("");
        },
      }
    );
  };

  return (
    <>
      <div className={cn(
        "p-4 rounded-lg border bg-card space-y-3",
        domain.vm_status === "deleting" && "opacity-50 pointer-events-none",
        isBurned && "border-destructive/50",
        isBurned && isReplaced && "opacity-60",
      )}>
        {/* Header row */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-base">{domain.domain}</span>
            <VMStatusBadge status={domain.vm_status} infraType={domain.infra_type} />
            <DnsStatusBadge status={domain.dns_status} />
            <DomainSendingBadge domain={domain} />
            <DomainReputationBadge domain={domain} />
            {isReplaced && (
              <Badge variant="secondary" className="text-xs">Replaced</Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setShowMonitoring(true)}>Monitor</Button>
            {/* Replace button for burned domains */}
            {isBurned && !isReplaced && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowReplace(true)}
                title="Replace Domain"
              >
                <Replace className="w-4 h-4 mr-1" />
                Replace
              </Button>
            )}
            {domain.vm_status === "running" && !isBurned && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowMailboxes(true)}
                  title={domain.infra_type === "acs" ? "Create Sender Addresses" : "Provision Mailboxes"}
                >
                  <Users className="w-4 h-4" />
                </Button>
                {domain.infra_type === "acs" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowExport(true)}
                    title="Export SMTP Credentials"
                  >
                    <Download className="w-4 h-4" />
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowConfig(true)}
                  title="Domain Settings"
                >
                  <Settings2 className="w-4 h-4" />
                </Button>
                {cloudflareConnected && !domain.dns_managed && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowMigrate(true)}
                    title="Migrate DNS to Cloudflare"
                  >
                    <Cloud className="w-4 h-4 text-amber-500" />
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => verifyDns.mutate(domain.id)}
                  disabled={verifyDns.isPending}
                  title="Verify DNS"
                >
                  {verifyDns.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Shield className="w-4 h-4" />
                  )}
                </Button>
              </>
            )}
            {domain.vm_status === "provisioning" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => checkStatus.mutate(domain.id)}
                disabled={checkStatus.isPending}
                title="Check Status"
              >
                {checkStatus.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => onDelete(domain.id, domain.domain)}
              title="Delete Domain"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <DomainMonitoringDialog domain={domain} open={showMonitoring} onOpenChange={setShowMonitoring} />

        {/* Error details */}
        {domain.vm_status === "error" && domain.metadata?.provisioning_error && (
          <div className="text-sm text-destructive bg-destructive/10 rounded-md p-3">
            <span className="font-medium">Provisioning failed: </span>
            {String(domain.metadata.provisioning_error).includes("MissingSubscriptionRegistration")
              ? "Azure resource providers not registered. Go to your Subscription → Resource providers and register Microsoft.Communication and Microsoft.EventGrid."
              : String(domain.metadata.provisioning_error)}
          </div>
        )}

        {/* Info row */}
        <div className="flex items-center gap-4 text-sm text-muted-foreground flex-wrap">
          {domain.infra_type !== "acs" && domain.public_ip && (
            <span className="flex items-center gap-1">
              <Shield className="w-3 h-3" />
              {domain.public_ip}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Mail className="w-3 h-3" />
            {domain.mailbox_count}/{domain.max_mailboxes} {domain.infra_type === "acs" ? "senders" : "mailboxes"}
          </span>
          {domain.health_score != null && (
            <span className="flex items-center gap-1">
              <Activity className="w-3 h-3" />
              Health: {Math.round(domain.health_score * 100)}%
            </span>
          )}
          {domain.infra_type !== "acs" && <IpRotationCountdown ipAssignedAt={domain.ip_assigned_at} />}
          {domain.infra_type !== "acs" && <ConnectionIndicator metadata={domain.metadata} />}
          {domain.infra_type === "acs" && domain.acs_domain_verification_status && (
            <Badge variant={domain.acs_domain_verification_status === "verified" ? "outline" : "secondary"} className={domain.acs_domain_verification_status === "verified" ? "border-green-500/30 text-green-400" : ""}>
              ACS: {domain.acs_domain_verification_status}
            </Badge>
          )}
        </div>

        {/* Auth badges + stats */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs">
            {domain.spf_verified && <Badge variant="outline" className="text-xs">SPF</Badge>}
            {domain.dkim_verified ? (
              <Badge variant="outline" className="text-xs">DKIM</Badge>
            ) : dkimPending ? (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                DKIM key generating
              </Badge>
            ) : null}
            {domain.dmarc_verified && <Badge variant="outline" className="text-xs">DMARC</Badge>}
            {conflictCount > 0 && (
              <Badge
                variant="destructive"
                className="text-xs flex items-center gap-1"
                title={conflictRecords.map((r) => `${r.name}: ${r.conflict}`).join("\n\n")}
              >
                <AlertTriangle className="w-3 h-3" />
                {conflictCount} DNS conflict{conflictCount > 1 ? "s" : ""}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {bouncePercent > 0 && (
              <span className={bouncePercent > 5 ? "text-destructive" : bouncePercent > 2 ? "text-amber-400" : ""}>
                Bounce: {bouncePercent}%
              </span>
            )}
            {spamPercent > 0 && (
              <span className={spamPercent > 1 ? "text-destructive" : "text-amber-400"}>
                Spam: {spamPercent}%
              </span>
            )}
            {blacklisted && (
              <span className="text-destructive flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                Blacklisted
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Config Panel */}
      <DomainConfigPanel
        domain={domain}
        open={showConfig}
        onOpenChange={setShowConfig}
      />

      <MigrateDomainToCloudflareDialog
        open={showMigrate}
        onOpenChange={setShowMigrate}
        domain={domain}
      />

      {/* Mailbox Provisioning */}
      <ProvisionMailboxesDialog
        domain={domain}
        open={showMailboxes}
        onOpenChange={setShowMailboxes}
      />

      {/* Credential Export (ACS only) */}
      {domain.infra_type === "acs" && (
        <CredentialExportDialog
          domain={domain}
          open={showExport}
          onOpenChange={setShowExport}
        />
      )}

      {/* Replace Domain Dialog */}
      <Dialog open={showReplace} onOpenChange={setShowReplace}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace Domain</DialogTitle>
            <DialogDescription>
              Provision a new domain to replace <strong>{domain.domain}</strong>.
              Mailbox identities ({domain.mailbox_count}) will be migrated to the new domain.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <Label htmlFor="new-domain">New Domain</Label>
              <Input
                id="new-domain"
                placeholder="e.g. newdomain.com"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">
                A new domain will be provisioned via ACS on the same Azure subscription.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowReplace(false)}>
              Cancel
            </Button>
            <Button
              variant="cta"
              onClick={handleReplace}
              disabled={!newDomain.trim() || replaceDomain.isPending}
            >
              {replaceDomain.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin mr-1" />
              ) : (
                <Replace className="w-4 h-4 mr-1" />
              )}
              Replace Domain
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
