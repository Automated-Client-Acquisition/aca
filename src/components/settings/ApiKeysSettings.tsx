import { useState } from "react";
import { useApiKeys } from "@/hooks/useApiKeys";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Plus, Key, AlertCircle, CheckCircle2, Trash2, AlertTriangle, ExternalLink, RefreshCw } from "lucide-react";
import { AddApiKeyDialog } from "./AddApiKeyDialog";
import { UpdateApiKeyDialog } from "./UpdateApiKeyDialog";
import { useDeleteApiKey } from "@/hooks/useDeleteApiKey";
import { useRecheckApiKey } from "@/hooks/useRecheckApiKey";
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
import { cn } from "@/lib/utils";
import { DATA_PROVIDER_IDS } from "@/lib/data-providers";
import { ProviderCredits } from "@/components/data-providers/ProviderCredits";
import { useDnsProvider, useDisconnectCloudflare } from "@/hooks/useDnsProviders";
import { ConnectCloudflareDialog } from "@/components/email/infrastructure/ConnectCloudflareDialog";

// Links to API key management pages for each provider
const PROVIDER_API_KEY_URLS: Record<string, string> = {
  apify: "https://console.apify.com/account/integrations",
  openrouter: "https://openrouter.ai/keys",
  ollama: "https://ollama.com/settings/keys",
  alibaba: "https://bailian.console.alibabacloud.com/?apiKey=1",
  openai: "https://platform.openai.com/api-keys",
  replicate: "https://replicate.com/account/api-tokens",
  elevenlabs: "https://elevenlabs.io/app/settings/api-keys",
  youtube: "https://console.cloud.google.com/apis/credentials",
  zapmail: "https://app.zapmail.ai",
  heygen: "https://app.heygen.com/settings/api",
  mailtester_ninja: "https://mailtester.ninja/",
  quickenrich: "https://app.quickenrich.io/docs",
  zernio: "https://zernio.com/dashboard/api-keys",
};

const PROVIDER_LABELS: Record<string, string> = {
  // Content Generation
  openrouter: "OpenRouter (LLM)",
  ollama: "Ollama (LLM)",
  alibaba: "Alibaba Cloud (Qwen LLM)",
  openai: "OpenAI (Multiturn Image)",
  replicate: "Replicate (Video/Image)",
  elevenlabs: "ElevenLabs (Voice)",
  fal: "Fal.ai (Image)",
  // Data & Scraping
  apify: "Apify (Web Scraping)",
  youtube: "YouTube API",
  // CRM & Social
  gohighlevel: "GoHighLevel",
  unipile: "Unipile (Leads)",
  unipile_v2: "Unipile v2",
  zernio: "Zernio (Social Publishing)",
  // Contact Enrichment
  apollo: "Apollo.io (Enrichment)",
  prospeo: "Prospeo (Email Finder)",
  moltsets: "MoltSets (LinkedIn Resolution)",
  quickenrich: "QuickEnrich (Email, Phone & Domain)",
  blitzapi: "BlitzAPI (Search, Email & Phone)",
  getleads: "GetLeads (Search, Enrichment & Verification)",
  // Email Infrastructure
  zapmail: "ZapMail (Mailboxes)",
  // Email Verification
  mailtester_ninja: "Mailtester Ninja (Email Verification)",
  // UGC Video
  heygen: "HeyGen (UGC Video)",
  hunter: "Hunter (Email Finder)",
  leadconnector: "LeadConnector",
  pexels: "Pexels (Stock Video)",
  pixabay: "Pixabay (Stock Media)",
  porkbun: "Porkbun (Domains)",
};

// What each key powers, in the order the groups appear on the page.
const PROVIDER_GROUPS: { label: string; description: string; providers: string[] }[] = [
  {
    label: "AI models",
    description: "Text, image, video and voice generation",
    providers: ["openrouter", "ollama", "alibaba", "openai", "replicate", "fal", "elevenlabs", "heygen", "pexels", "pixabay"],
  },
  {
    label: "Data & enrichment",
    description: "Scraping, email finding and verification",
    providers: ["apify", "youtube", "apollo", "hunter", "prospeo", "moltsets", "quickenrich", "blitzapi", "getleads", "mailtester_ninja"],
  },
  {
    label: "Messaging & social",
    description: "Sending and publishing on your accounts",
    providers: ["unipile", "unipile_v2", "zernio", "gohighlevel", "leadconnector"],
  },
  {
    label: "Email & domains",
    description: "Mailbox provisioning, registrars and DNS",
    providers: ["zapmail", "porkbun"],
  },
];

// Calculate expiration status for API keys
function getExpirationStatus(expiresAt: string | null): {
  isExpired: boolean;
  isExpiringSoon: boolean;
  daysUntilExpiry: number | null;
  message: string | null;
} {
  if (!expiresAt) {
    return { isExpired: false, isExpiringSoon: false, daysUntilExpiry: null, message: null };
  }

  const now = new Date();
  const expiry = new Date(expiresAt);
  const diffMs = expiry.getTime() - now.getTime();
  const daysUntilExpiry = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (daysUntilExpiry <= 0) {
    return {
      isExpired: true,
      isExpiringSoon: false,
      daysUntilExpiry: 0,
      message: "This API key has expired and needs to be refreshed.",
    };
  }

  if (daysUntilExpiry <= 14) {
    return {
      isExpired: false,
      isExpiringSoon: true,
      daysUntilExpiry,
      message: `This API key expires in ${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}. Please refresh it soon.`,
    };
  }

  return {
    isExpired: false,
    isExpiringSoon: false,
    daysUntilExpiry,
    message: null,
  };
}

function getKeyHealth(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return { isBlocked: false, message: null as string | null };
  }
  const values = metadata as Record<string, unknown>;
  return {
    isBlocked: values.health_status === "blocked",
    message: typeof values.last_error === "string" ? values.last_error : null,
  };
}

type ApiKeyRow = NonNullable<ReturnType<typeof useApiKeys>["data"]>[number];

function keyStatus(key: ApiKeyRow) {
  const expiration = getExpirationStatus(key.expires_at);
  const health = getKeyHealth(key.metadata);
  const broken = health.isBlocked || !key.is_valid || expiration.isExpired;
  return { expiration, health, broken, warning: !broken && expiration.isExpiringSoon };
}

// Broken first, then expiring, then working, so problems are never buried.
const severity = (key: ApiKeyRow) => {
  const { broken, warning } = keyStatus(key);
  return broken ? 0 : warning ? 1 : 2;
};

export function ApiKeysSettings() {
  const { data: apiKeys, isLoading, isError, refetch } = useApiKeys();
  const deleteApiKey = useDeleteApiKey();
  const recheckApiKey = useRecheckApiKey();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  // Cloudflare's token lives in dns_providers (Managed DNS), not api_keys, so it is read separately.
  const { data: dnsStatus } = useDnsProvider();
  const disconnectCloudflare = useDisconnectCloudflare();
  const [showCloudflare, setShowCloudflare] = useState(false);
  const [confirmCloudflareDisconnect, setConfirmCloudflareDisconnect] = useState(false);
  const cloudflare = dnsStatus?.connected ? dnsStatus.provider ?? null : null;

  const handleDelete = () => {
    if (deletingKey) {
      deleteApiKey.mutate(deletingKey, {
        onSuccess: () => setDeletingKey(null),
      });
    }
  };

  if (isLoading) {
    return <div className="text-center py-8 text-sm text-muted-foreground">Loading API keys...</div>;
  }

  const keys = apiKeys ?? [];
  const cloudflareBroken = !!cloudflare?.last_error;
  const totalCount = keys.length + (cloudflare ? 1 : 0);
  const brokenCount = keys.filter((k) => keyStatus(k).broken).length + (cloudflareBroken ? 1 : 0);
  const grouped = PROVIDER_GROUPS.map((group) => ({
    ...group,
    keys: keys.filter((k) => group.providers.includes(k.provider)).sort((a, b) => severity(a) - severity(b)),
  }));
  const firstBrokenId = keys.find((k) => keyStatus(k).broken)?.id ?? (cloudflareBroken ? "cloudflare" : undefined);
  const known = new Set(PROVIDER_GROUPS.flatMap((g) => g.providers));
  const other = keys.filter((k) => !known.has(k.provider));
  if (other.length) grouped.push({ label: "Other", description: "", providers: [], keys: other });

  const renderCloudflare = () =>
    cloudflare && (
      <div
        key="cloudflare"
        id={firstBrokenId === "cloudflare" ? "first-broken-key" : undefined}
        className={cn("flex flex-wrap items-center gap-3 px-4 py-3", cloudflareBroken && "bg-red-50/60 dark:bg-red-950/20")}
      >
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-sm break-words">Cloudflare (DNS)</span>
            {cloudflareBroken ? (
              <Badge variant="destructive" className="gap-1"><AlertCircle className="h-3 w-3" />Invalid</Badge>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                <CheckCircle2 className="h-3 w-3" />
                Working
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {cloudflare.account_name || cloudflare.account_id} · {cloudflare.zone_count ?? 0}{" "}
            {(cloudflare.zone_count ?? 0) === 1 ? "domain" : "domains"}
          </p>
          {cloudflareBroken && (
            <p className="text-xs mt-1 break-words text-red-600 dark:text-red-400">{cloudflare.last_error}</p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <Button variant={cloudflareBroken ? "cta" : "outline"} size="sm" onClick={() => setShowCloudflare(true)}>
            {cloudflareBroken ? "Replace token" : "Update"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmCloudflareDisconnect(true)}
            aria-label="Disconnect Cloudflare"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );

  const renderKey = (key: ApiKeyRow) => {
    const { expiration, health, broken, warning } = keyStatus(key);
    const label = PROVIDER_LABELS[key.provider] || key.provider;
    const resolveUrl = PROVIDER_API_KEY_URLS[key.provider];
    const message = health.isBlocked
      ? health.message
      : broken && !expiration.isExpired
        ? "The provider rejected this key. Replace it with a working one."
        : (broken || warning)
          ? expiration.message
          : null;

    return (
      <div
        key={key.id}
        id={key.id === firstBrokenId ? "first-broken-key" : undefined}
        className={cn(
          "flex flex-wrap items-center gap-3 px-4 py-3",
          broken && "bg-red-50/60 dark:bg-red-950/20",
          warning && "bg-amber-50/60 dark:bg-amber-950/20"
        )}
      >
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-sm break-words">{label}</span>
            {health.isBlocked ? (
              <Badge variant="destructive" className="gap-1"><AlertCircle className="h-3 w-3" />Blocked</Badge>
            ) : broken ? (
              <Badge variant="destructive" className="gap-1">
                <AlertCircle className="h-3 w-3" />
                {expiration.isExpired ? "Expired" : "Invalid"}
              </Badge>
            ) : warning ? (
              <Badge variant="outline" className="gap-1 border-amber-500 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3 w-3" />
                Expires in {expiration.daysUntilExpiry}d
              </Badge>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-green-600 dark:text-green-400">
                <CheckCircle2 className="h-3 w-3" />
                Working
              </span>
            )}
            {key.capability && <Badge variant="secondary">{key.capability}</Badge>}
          </div>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">{key.key_hint}</p>
          {!broken && (DATA_PROVIDER_IDS as readonly string[]).includes(key.provider) && (
            <ProviderCredits provider={key.provider} className="mt-1.5" />
          )}
          {message && (
            <p className={cn("text-xs mt-1 break-words", broken ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400")}>
              {message}
              {resolveUrl && (
                <a
                  href={resolveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 ml-1 underline hover:no-underline"
                >
                  Open {label.split(" (")[0]}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {health.isBlocked && key.provider === "openrouter" && (
            <Button
              variant="outline"
              size="sm"
              disabled={recheckApiKey.isPending}
              onClick={() => recheckApiKey.mutate(key.id)}
            >
              <RefreshCw className={cn("h-4 w-4 mr-2", recheckApiKey.isPending && "animate-spin")} />
              Recheck
            </Button>
          )}
          <Button variant={broken || warning ? "cta" : "outline"} size="sm" onClick={() => setEditingKey(key.id)}>
            {broken || warning ? "Replace key" : "Update"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDeletingKey(key.id)} aria-label={`Delete ${label} key`}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Key className="h-5 w-5" />
              Provider API keys
            </h2>
            <p className="text-sm text-muted-foreground mt-1">
              Your own keys for AI, data and sending providers. Each provider bills you directly at their
              price, with nothing added by us.
            </p>
            {totalCount > 0 && (
              <p className="text-sm mt-2 text-muted-foreground">
                {totalCount} key{totalCount === 1 ? "" : "s"} connected
                {brokenCount ? (
                  <>
                    ,{" "}
                    <button
                      type="button"
                      className="text-red-600 dark:text-red-400 underline underline-offset-2 hover:no-underline"
                      onClick={() =>
                        document.getElementById("first-broken-key")?.scrollIntoView({ behavior: "smooth", block: "center" })
                      }
                    >
                      {brokenCount} need{brokenCount === 1 ? "s" : ""} attention
                    </button>
                  </>
                ) : (
                  ", all working"
                )}
              </p>
            )}
          </div>
          {totalCount > 0 && <Button variant="outline" onClick={() => setShowAddDialog(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Add API key
          </Button>}
        </div>

        {totalCount === 0 ? (
          <Card>
            {isError ? (
              <EmptyState size="compact" concept="settings" title="Couldn't load API keys"
                actions={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
              />
            ) : (
              <EmptyState size="compact" concept="settings" title="Connect your first provider"
                description="Choose a provider for AI, data, or sending. An OpenRouter key can power writing, replies, and analysis."
                actions={<Button variant="outline" onClick={() => setShowAddDialog(true)}>Add API key</Button>}
              />
            )}
          </Card>
        ) : (
          grouped
            .filter((group) => group.keys.length > 0 || (cloudflare && group.label === "Email & domains"))
            .map((group) => (
              <Card key={group.label} className="overflow-hidden">
                <CardHeader className="py-3 px-4 border-b bg-muted/30">
                  <CardTitle className="text-sm font-semibold">{group.label}</CardTitle>
                  {group.description && (
                    <CardDescription className="text-xs">{group.description}</CardDescription>
                  )}
                </CardHeader>
                <CardContent className="p-0 divide-y">
                  {group.label === "Email & domains" && renderCloudflare()}
                  {group.keys.map(renderKey)}
                </CardContent>
              </Card>
            ))
        )}
      </div>

      <AddApiKeyDialog open={showAddDialog} onOpenChange={setShowAddDialog} />
      <ConnectCloudflareDialog open={showCloudflare} onOpenChange={setShowCloudflare} />

      <AlertDialog open={confirmCloudflareDisconnect} onOpenChange={setConfirmCloudflareDisconnect}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect Cloudflare?</AlertDialogTitle>
            <AlertDialogDescription>
              ACA stops publishing DNS records for new sending domains. Records already in Cloudflare stay
              in place. You can reconnect at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnectCloudflare.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async (e) => {
                e.preventDefault();
                await disconnectCloudflare.mutateAsync();
                setConfirmCloudflareDisconnect(false);
              }}
              disabled={disconnectCloudflare.isPending}
            >
              {disconnectCloudflare.isPending ? "Disconnecting..." : "Disconnect"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editingKey && (
        <UpdateApiKeyDialog
          apiKeyId={editingKey}
          open={!!editingKey}
          onOpenChange={(open) => !open && setEditingKey(null)}
        />
      )}

      <AlertDialog open={!!deletingKey} onOpenChange={(open) => !open && setDeletingKey(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete API key</AlertDialogTitle>
            <AlertDialogDescription>
              Anything that runs on this key stops until you add a new one. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
