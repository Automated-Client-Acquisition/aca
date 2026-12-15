import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { formatDistanceToNowStrict } from "date-fns";
import { AlertTriangle, ArrowRight, Clock3, Link2, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { SiMeta } from "react-icons/si";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { MetaOperationPanel } from "@/components/strategy/MetaOperations";
import { useMetaOperations, type MetaOperation } from "@/hooks/useMetaOperations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  useAdConnection,
  useAds,
  useCreativeBriefs,
  useDisconnectAds,
  useLinkAd,
  usePaidPerformance,
  useSetAdAccounts,
  useStartMetaOAuth,
  useSyncAds,
  type AdConnectionStatus,
} from "@/hooks/useCreativeStrategy";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "–" : `${v}%`);
const money = (v: number | null | undefined, currency?: string | null) =>
  v === null || v === undefined ? "–" : `${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}${currency && currency !== "mixed" ? ` ${currency}` : ""}`;
const ago = (iso: string | null) => (iso ? `${formatDistanceToNowStrict(new Date(iso))} ago` : "never");

/** Header pill: Meta Ads status at a glance; opens the sheet. */
export function MetaAdsPill({ onOpen }: { onOpen: () => void }) {
  const { data } = useAdConnection();
  const { data: operations } = useMetaOperations(true);
  const hasOperations = operations && Object.values(operations).some((entry) => entry.available || entry.connected);
  const c = data?.connection;
  const connected = !!data?.connected;
  const healthy = connected && c?.status === "active";
  return (
    <Button variant="outline" size="sm" className="h-9 gap-2" onClick={onOpen}>
      <span className={cn("h-2 w-2 rounded-full", !connected ? "bg-muted-foreground/40" : healthy ? "bg-[hsl(var(--status-success))]" : "bg-[hsl(var(--status-error))]")} />
      {hasOperations ? "Meta" : !connected ? "Connect Meta Ads" : healthy ? "Meta Ads" : "Meta Ads needs attention"}
    </Button>
  );
}

/** Meta reporting and campaign, lead, and Page workflows. */
export type MetaAdsTab = "reporting" | MetaOperation;

export function MetaAdsSheet({ open, onOpenChange, tab = "reporting", onTabChange }: {
  open: boolean; onOpenChange: (o: boolean) => void; tab?: MetaAdsTab; onTabChange?: (tab: MetaAdsTab) => void;
}) {
  const { data, isLoading, error } = useAdConnection();
  const operations = useMetaOperations(open);
  const status = operations.data;
  const showOperations = status && Object.values(status).some((entry) => entry.available || entry.connected);
  const reporting = isLoading ? <Skeleton className="h-64 w-full" /> : error ? (
    <p className="text-sm text-destructive">Could not load: {(error as Error).message}</p>
  ) : !data?.connected ? <ConnectCard status={data} /> : (
    <div className="space-y-6"><ConnectionCard status={data} /><ResultsCard /><AdsCard /></div>
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className={cn(
        "w-full overflow-y-auto p-5 sm:p-8",
        data?.connected || showOperations ? "sm:max-w-4xl" : "sm:max-w-[29rem]",
      )}>
        <SheetHeader className="border-b border-border pb-5 pr-8 text-left">
          <SheetTitle className="text-xl tracking-tight">{showOperations ? "Meta" : "Meta Ads"}</SheetTitle>
          <SheetDescription className="leading-relaxed">
            {showOperations ? "Manage Facebook campaigns, leads, and Page activity in ACA." : data?.connected
              ? "View ad results and track performance by brief, angle, or hook."
              : "Bring your Facebook ad performance into ACA."}
          </SheetDescription>
          {showOperations && (
            <div className="pt-2">
              <Button variant="outline" size="sm" asChild><Link to="/calendar?compose=1">Create a social post</Link></Button>
            </div>
          )}
        </SheetHeader>
        <div className="mt-6">
          {showOperations ? (
            <Tabs value={tab} onValueChange={(value) => onTabChange?.(value as MetaAdsTab)}>
              <TabsList aria-label="Meta features" className="grid h-auto w-full grid-cols-2 gap-1 sm:flex sm:justify-start">
                <TabsTrigger value="reporting">Reporting</TabsTrigger>
                <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
                <TabsTrigger value="leads">Lead imports</TabsTrigger>
                <TabsTrigger value="comments">Page comments</TabsTrigger>
              </TabsList>
              <TabsContent value="reporting" className="mt-4">{reporting}</TabsContent>
              {(["campaigns", "leads", "comments"] as const).map((operation) => (
                <TabsContent key={operation} value={operation} className="mt-4">
                  <MetaOperationPanel operation={operation} status={status[operation]} accounts={data?.accounts ?? []} />
                </TabsContent>
              ))}
            </Tabs>
          ) : reporting}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Connect
// ---------------------------------------------------------------------------

function FacebookConnectButton({ reconnect = false }: { reconnect?: boolean }) {
  const startOAuth = useStartMetaOAuth();
  return (
    <Button
      variant="cta"
      size={reconnect ? "default" : "lg"}
      className={cn(!reconnect && "relative w-full px-10")}
      disabled={startOAuth.isPending}
      aria-busy={startOAuth.isPending}
      onClick={() => startOAuth.mutate(undefined, {
        onSuccess: ({ url }) => { window.location.assign(url); },
        onError: (error) => toast.error(error.message),
      })}
    >
      {startOAuth.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
      {reconnect ? "Reconnect with Facebook" : "Continue with Facebook"}
      {!reconnect && !startOAuth.isPending && <ArrowRight className="absolute right-4" aria-hidden="true" />}
    </Button>
  );
}

function ConnectCard({ status }: { status?: AdConnectionStatus }) {
  return (
    <Card className="overflow-hidden rounded-xl">
      <CardHeader className="gap-3 px-5 pb-4 pt-6 sm:px-6">
        <span className="inline-flex size-11 items-center justify-center rounded-xl bg-[#0866FF]/10 text-[#0866FF] dark:text-[#6DA5FF]">
          <SiMeta className="size-6" aria-hidden="true" focusable="false" />
        </span>
        <div className="space-y-2">
          <CardTitle className="text-lg leading-tight sm:text-xl">Connect your ad accounts</CardTitle>
          <CardDescription className="leading-relaxed">
            Sign in with Facebook and choose the ad accounts you want to sync.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="px-5 pb-6 sm:px-6">
        {status?.managed_oauth_available ? <FacebookConnectButton /> : (
          <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground" role="status">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Facebook sign-in is currently unavailable. Try again later.
          </p>
        )}
      </CardContent>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border bg-muted/40 px-5 py-3.5 text-xs text-muted-foreground sm:px-6">
        <li className="flex items-center gap-2">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          Reporting access
        </li>
        <li className="flex items-center gap-2">
          <Clock3 className="size-4 shrink-0" aria-hidden="true" />
          Reports refresh every 6 hours
        </li>
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Connected: status and ad accounts
// ---------------------------------------------------------------------------

function ConnectionCard({ status }: { status: AdConnectionStatus }) {
  const c = status.connection!;
  const sync = useSyncAds();
  const disconnect = useDisconnectAds();
  const setAccounts = useSetAdAccounts();
  const expiresSoon = c.token_expires_at && new Date(c.token_expires_at).getTime() - Date.now() < 7 * 86400_000;
  const enabled = status.accounts.filter((a) => a.enabled).length;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start gap-3 space-y-0">
        <div className="min-w-0 flex-1 space-y-1">
          <CardTitle className="flex items-center gap-2 text-base">
            Meta Ads
            <Badge variant="outline" className={cn("border-0 capitalize", c.status === "active" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-rose-500/10 text-rose-700 dark:text-rose-300")}>{c.status}</Badge>
          </CardTitle>
          <CardDescription>
            {c.auth_method === "token" ? "System User token" : "Facebook login"}{c.user ? ` · ${c.user}` : ""} · last sync {ago(c.last_synced_at)} · {status.ads_seen} ads seen
          </CardDescription>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={sync.isPending || !enabled}
            onClick={() => sync.mutate(undefined, {
              onSuccess: (d) => {
                const errs = d.synced.filter((s) => s.error);
                if (errs.length) toast.error(errs.map((s) => `${s.account}: ${s.error}`).join("\n"));
                else toast.success(d.note ?? `Synced ${d.synced.reduce((n, s) => n + (s.ads ?? 0), 0)} ads`);
              },
              onError: (e) => toast.error(e.message),
            })}
          >
            {sync.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Sync now
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="outline" size="sm">Disconnect</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Disconnect Meta Ads?</AlertDialogTitle>
                <AlertDialogDescription>
                  ACA forgets the token, the ad accounts and the synced ad results. Briefs, angles and learnings stay. Reconnecting syncs the last 90 days again.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  onClick={() => disconnect.mutate(undefined, { onSuccess: () => toast.success("Meta Ads disconnected"), onError: (e) => toast.error(e.message) })}
                >
                  Disconnect
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {(c.status !== "active" || expiresSoon) && (
          <p className="flex items-start gap-2 rounded-md bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {c.last_error ?? (c.token_expires_at ? `The Facebook login expires ${formatDistanceToNowStrict(new Date(c.token_expires_at), { addSuffix: true })}.` : "The connection needs attention.")}
          </p>
        )}
        {(c.status !== "active" || expiresSoon) && status.managed_oauth_available && <FacebookConnectButton reconnect />}
        <div className="flex items-center justify-between">
          <div className="text-sm font-medium">Ad accounts</div>
          <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={setAccounts.isPending} onClick={() => setAccounts.mutate({ refresh: true }, { onError: (e) => toast.error(e.message) })}>
            Refresh list
          </Button>
        </div>
        <div className="divide-y rounded-md border">
          {status.accounts.map((a) => (
            <div key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{a.name ?? a.external_id}</div>
                <div className="truncate text-xs text-muted-foreground">
                  <span className="font-mono">{a.external_id}</span> · {a.currency ?? "?"} · {a.enabled ? `synced ${ago(a.last_synced_at)}` : "not synced"}
                  {a.sync_error && <span className="text-destructive"> · {a.sync_error}</span>}
                </div>
              </div>
              <Switch
                checked={a.enabled}
                disabled={setAccounts.isPending}
                aria-label={`Sync ${a.name ?? a.external_id}`}
                onCheckedChange={(on) => setAccounts.mutate(on ? { enabled: [a.external_id] } : { disabled: [a.external_id] }, { onError: (e) => toast.error(e.message) })}
              />
            </div>
          ))}
        </div>
        {!enabled && <p className="text-xs text-muted-foreground">Turn on the ad accounts to sync. The first sync reads the last 90 days.</p>}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Results by angle / hook / format / brief
// ---------------------------------------------------------------------------

const GROUPS = [
  { id: "angle", label: "Angle" },
  { id: "hook", label: "Hook" },
  { id: "format", label: "Format" },
  { id: "brief", label: "Brief" },
];

function ResultsCard() {
  const [groupBy, setGroupBy] = useState("angle");
  const [days, setDays] = useState(30);
  const { data, isLoading } = usePaidPerformance(groupBy, days);
  const rows = data?.rows ?? [];
  const event = rows[0]?.event;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-3 space-y-0">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base">Results</CardTitle>
          <CardDescription>Hook rate = 3-second views / impressions · hold rate = ThruPlays / 3-second views · CPA on {event ? event.replace(/_/g, " ") : "conversions"}</CardDescription>
        </div>
        <Select value={groupBy} onValueChange={setGroupBy}>
          <SelectTrigger className="h-8 w-[120px]"><SelectValue /></SelectTrigger>
          <SelectContent>{GROUPS.map((g) => <SelectItem key={g.id} value={g.id}>By {g.label.toLowerCase()}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <SelectTrigger className="h-8 w-[110px]"><SelectValue /></SelectTrigger>
          <SelectContent>{[7, 30, 90].map((d) => <SelectItem key={d} value={String(d)}>Last {d} days</SelectItem>)}</SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {isLoading ? <Skeleton className="h-32 w-full" /> : !rows.length ? (
          <p className="text-sm text-muted-foreground">{data?.note ?? "No linked ads with results yet."}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{GROUPS.find((g) => g.id === groupBy)?.label}</TableHead>
                  <TableHead className="text-right">Ads</TableHead>
                  <TableHead className="text-right">Spend</TableHead>
                  <TableHead className="text-right">Hook</TableHead>
                  <TableHead className="text-right">Hold</TableHead>
                  <TableHead className="text-right">CTR</TableHead>
                  <TableHead className="text-right">Conv.</TableHead>
                  <TableHead className="text-right">CPA</TableHead>
                  <TableHead className="text-right">ROAS</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.group_key} className={cn(!r.confident && "text-muted-foreground")}>
                    <TableCell className="max-w-[280px]">
                      <div className="font-mono text-xs">{r.group_key}</div>
                      {r.label && <div className="truncate text-xs text-muted-foreground">{r.label}</div>}
                      {!r.confident && <div className="text-[11px]">Not enough impressions yet</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.ads}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.spend, r.currency)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(r.hook_rate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(r.hold_rate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{pct(r.ctr)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.conversions}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.cpa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.roas ?? "–"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Ads, with manual linking for the ones without a code
// ---------------------------------------------------------------------------

function AdsCard() {
  const [unlinkedOnly, setUnlinkedOnly] = useState(true);
  const { data, isLoading } = useAds(unlinkedOnly);
  const { data: briefs } = useCreativeBriefs();
  const paidBriefs = useMemo(() => (briefs?.briefs ?? []).filter((b) => b.channel === "paid" && b.status !== "killed"), [briefs]);
  const link = useLinkAd();
  const [choice, setChoice] = useState<Record<string, string>>({});

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center gap-3 space-y-0">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base">Ads</CardTitle>
          <CardDescription>Ads that spent in the last 30 days. Ads named with a brief code link on their own; link the rest here.</CardDescription>
        </div>
        <div className="flex items-center gap-2 text-sm">
          <Switch id="unlinked-only" checked={unlinkedOnly} onCheckedChange={setUnlinkedOnly} />
          <Label htmlFor="unlinked-only">Unlinked only</Label>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? <Skeleton className="h-32 w-full" /> : !data?.ads.length ? (
          <p className="text-sm text-muted-foreground">{unlinkedOnly ? "Every ad with spend is linked to a brief." : "No ads with spend in the last 30 days."}</p>
        ) : (
          <div className="divide-y rounded-md border">
            {data.ads.map((a) => (
              <div key={a.ad_id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                {a.thumbnail_url ? <img src={a.thumbnail_url} alt="" className="h-10 w-10 shrink-0 rounded object-cover" /> : <div className="h-10 w-10 shrink-0 rounded bg-muted" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{a.name ?? a.ad_id}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[a.campaign, a.status?.toLowerCase()].filter(Boolean).join(" · ")} · {a.impressions.toLocaleString()} impr. · {money(a.spend)} · hook {pct(a.hook_rate)} · CTR {pct(a.ctr)}
                  </div>
                </div>
                {a.brief ? (
                  <Badge variant="outline" className="font-mono">{a.brief}</Badge>
                ) : (
                  <div className="flex items-center gap-2">
                    <Select value={choice[a.ad_id] ?? ""} onValueChange={(v) => setChoice((c) => ({ ...c, [a.ad_id]: v }))}>
                      <SelectTrigger className="h-8 w-[150px]"><SelectValue placeholder={paidBriefs.length ? "Choose brief" : "No paid briefs"} /></SelectTrigger>
                      <SelectContent>
                        {paidBriefs.map((b) => <SelectItem key={b.id} value={b.code}>{b.code} · {b.format}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!choice[a.ad_id] || link.isPending}
                      onClick={() => link.mutate({ adId: a.ad_id, brief: choice[a.ad_id] }, {
                        onSuccess: () => toast.success(`Linked to ${choice[a.ad_id]}`),
                        onError: (e) => toast.error(e.message),
                      })}
                    >
                      <Link2 className="mr-1 h-3.5 w-3.5" />Link
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
