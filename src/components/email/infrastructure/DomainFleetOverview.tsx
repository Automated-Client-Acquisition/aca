import { useMemo, useState } from "react";
import {
  Activity, ArrowRight, ChevronDown, ChevronLeft, ChevronRight,
  CirclePause, Globe, Radio, Search, Server, X, CornerDownRight, Layers3, ExternalLink, Archive,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Link } from "react-router-dom";
import { useDomainInventoryMailboxes } from "@/hooks/useDomainInventoryMailboxes";
import { buildDomainInventory, isRetiredInventorySetup, sendingBlockReason, type SendingSetup } from "@/lib/domain-sending-inventory";
import { DomainMonitoringDialog, DomainReputationBadge } from "./DomainMonitoringPanel";
import { DOMAIN_SENDING_LABELS, domainReputationSignal, domainSendingState } from "@/lib/domain-observations";
import type { EmailSendingDomain } from "@/types/email";
import { cn } from "@/lib/utils";

const FILTERS = [
  ["all", "Current setups", Globe],
  ["held", "Sending holds", CirclePause],
  ["watch", "Under observation", Activity],
  ["unknown", "No observations", Radio],
  ["retired", "Retired", Archive],
] as const satisfies readonly [string, string, LucideIcon][];
type Filter = (typeof FILTERS)[number][0];

const held = (d: EmailSendingDomain) => ["paused", "unavailable"].includes(domainSendingState(d));
const watched = (d: EmailSendingDomain) => ["review", "watch", "recovering"].includes(domainReputationSignal(d));
const matches = (setup: SendingSetup, filter: Filter) => {
  const retired = isRetiredInventorySetup(setup);
  if (filter === "retired") return retired;
  if (retired) return false;
  return filter === "all" ||
    (filter === "held" && (setup.domain ? held(setup.domain) : setup.paused > 0)) ||
    (filter === "watch" && !!setup.domain && watched(setup.domain)) ||
    (filter === "unknown" && (!setup.domain || domainReputationSignal(setup.domain) === "unknown"));
};

const number = new Intl.NumberFormat();
const setupGrid = "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5";
const actionClass = "h-8 shrink-0 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground";

function SendingTag({ setup }: { setup: SendingSetup }) {
  if (isRetiredInventorySetup(setup)) return <Badge variant="outline" className="gap-1.5 bg-muted/40 text-[11px] text-muted-foreground"><Archive className="h-3 w-3" aria-hidden="true" />Retired</Badge>;
  const state = setup.domain ? domainSendingState(setup.domain) : null;
  const blocked = state === "paused" || state === "unavailable";
  const label = blocked || state === "unknown" ? DOMAIN_SENDING_LABELS[state]
    : setup.ready ? `${number.format(setup.ready)} ready` : "No ready mailboxes";
  return <Badge variant="outline" className={cn("min-h-5 w-fit gap-1.5 whitespace-normal text-[11px] leading-tight",
    blocked ? "border-destructive/25 bg-destructive/5 text-destructive" :
      setup.ready ? "border-emerald-600/25 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300" :
      "border-border bg-muted/40 text-muted-foreground")}>
    <span aria-hidden="true" className={cn("h-1.5 w-1.5 shrink-0 rounded-full bg-current", !blocked && !setup.ready && "opacity-55")} />
    {label}
  </Badge>;
}

export function DomainFleetOverview({ domains, isLoading, isError, onRetry, onSetup }: {
  domains: EmailSendingDomain[]; isLoading: boolean; isError: boolean; onRetry: () => void; onSetup: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [provider, setProvider] = useState("");
  const [page, setPage] = useState(1);
  const [monitorId, setMonitorId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const mailboxes = useDomainInventoryMailboxes();
  const viewDomain = domains.find((domain) => domain.id === monitorId);
  const domainById = new Map(domains.map((domain) => [domain.id, domain]));
  const inventory = useMemo(() => buildDomainInventory(domains, mailboxes.data ?? []), [domains, mailboxes.data]);
  const providers = [...new Set(inventory.flatMap((host) => host.setups.map((setup) => setup.provider)))].sort();
  const term = query.trim().toLowerCase();
  const base = inventory.filter((item) => !term || item.host.includes(term)).map((item) => ({
    ...item, setups: item.setups.filter((setup) => !provider || setup.provider === provider),
  })).filter((item) => item.setups.length > 0);
  const filteredHosts = base.map((item) => ({
    ...item, setups: item.setups.filter((setup) => matches(setup, filter)),
  })).filter((item) => item.setups.length > 0);
  const byHost = new Map(inventory.map((item) => [item.host, item]));
  const filteredMap = new Map(filteredHosts.map((item) => [item.host, item]));
  const groups = new Map<string, typeof filteredHosts>();
  for (const item of filteredHosts) {
    let root = item;
    while (root.parent && byHost.has(root.parent)) root = byHost.get(root.parent)!;
    const list = groups.get(root.host) ?? [];
    if (item.host !== root.host) list.push(item);
    groups.set(root.host, list);
  }
  const filtered = [...groups].map(([host, children]) => ({
    host, children: children.sort((a, b) => a.host.localeCompare(b.host)), root: filteredMap.get(host),
  })).sort((a, b) => {
    const hasHold = (g: typeof a) => Number([...(g.root?.setups ?? []), ...g.children.flatMap((d) => d.setups)].some((setup) => matches(setup, "held")));
    return hasHold(b) - hasHold(a) || a.host.localeCompare(b.host);
  });
  const openFilteredGroups = !!term || !!provider || filter !== "all";
  const size = 25;
  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const currentPage = Math.min(page, pages);
  const display = filtered.slice((currentPage - 1) * size, currentPage * size);
  const clear = () => { setQuery(""); setFilter("all"); setProvider(""); setPage(1); };

  if (isLoading || mailboxes.isPending) return <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground" role="status">Loading domains…</p>;
  if (isError || mailboxes.isError) return <div className="space-y-2 rounded-2xl border bg-card p-6 text-sm">
    <p>Couldn’t load your domains.</p><Button variant="outline" size="sm" onClick={() => { onRetry(); void mailboxes.refetch(); }}>Try again</Button>
  </div>;
  if (!inventory.length) return <div className="rounded-2xl border border-dashed bg-card px-6 py-10 text-center">
    <span className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-xl border bg-muted/40 text-muted-foreground"><Globe className="h-5 w-5" aria-hidden="true" /></span>
    <h3 className="font-semibold">No sending domains yet</h3>
    <p className="mb-4 mt-1 text-sm text-muted-foreground">Connect a provider to add your first domain.</p>
    <Button variant="outline" onClick={onSetup}>Set up Microsoft 365 <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" /></Button>
  </div>;

  return <section aria-label="Sending domains" className="space-y-4">
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="space-y-3 border-b px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border bg-muted/40 text-muted-foreground"><Layers3 className="h-4 w-4" aria-hidden="true" /></span>
            <div><h3 className="not-italic text-sm font-semibold leading-tight">Domain inventory</h3><p className="mt-0.5 text-xs text-muted-foreground">Sending setups and their current status</p></div>
          </div>
          <p aria-live="polite" className="text-xs tabular-nums text-muted-foreground">{number.format(filteredHosts.length)} {filteredHosts.length === 1 ? "domain shown" : "domains shown"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-44 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Search domains" placeholder="Search domains" className="h-9 bg-background pl-9 pr-9" value={query} onChange={(e) => {setQuery(e.target.value); setPage(1);}} />
            {query && <button type="button" aria-label="Clear domain search" className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => {setQuery(""); setPage(1);}}><X className="h-3.5 w-3.5" aria-hidden="true" /></button>}
          </div>
          {providers.length > 1 && <div className="relative">
            <Server className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <select aria-label="Filter by infrastructure provider" className="h-9 max-w-full appearance-none rounded-md border border-input bg-background pl-9 pr-8 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={provider} onChange={(e) => {setProvider(e.target.value); setPage(1);}}>
              <option value="">All providers</option>{providers.map((p) => <option key={p}>{p}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-3 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          </div>}
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 border-b bg-muted/20 px-4 py-2.5 sm:px-5" role="group" aria-label="Domain views">
        {FILTERS.map(([key, label, Icon]) => {
          const count = base.filter((item) => item.setups.some((setup) => matches(setup, key))).length;
          const selected = key === filter;
          return <button key={key} type="button" aria-pressed={selected} onClick={() => {setFilter(key); setPage(1);}}
            className={cn("inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "border-border bg-background text-foreground shadow-sm" : "border-transparent text-muted-foreground hover:bg-muted/70 hover:text-foreground")}>
            <Icon className={cn("h-3.5 w-3.5 shrink-0", key === "held" && count > 0 && "text-destructive")} aria-hidden="true" />
            {label}<span className="tabular-nums text-muted-foreground">{number.format(count)}</span>
          </button>;
        })}
      </div>

      {filter === "retired" && <p className="border-b px-4 py-2.5 text-xs text-muted-foreground sm:px-5">Retired setups are kept for reference. Hiding them does not delete mailboxes or change any sending controls.</p>}
      {display.length ? <ul className="divide-y">
        {display.map((group) => {
          const showChildren = group.children.length > 0 && (expanded.has(group.host) || openFilteredGroups);
          const rootSetups = group.root?.setups.length ?? 0;
          const rootMailboxCount = group.root?.setups.reduce((sum, setup) => sum + setup.total, 0) ?? 0;
          const renderSetup = (setup: SendingSetup) => {
            const domain = setup.domain;
            const replacement = domain?.replaced_by_id ? domainById.get(domain.replaced_by_id)?.domain : null;
            const block = replacement ? `Marked as replaced by ${replacement}` : domain ? sendingBlockReason(domain) : null;
            const caption = block ?? (setup.paused ? `${number.format(setup.paused)} paused` : setup.archived ? `${number.format(setup.archived)} archived` : null);
            return <div key={setup.key} className={cn(setupGrid, "px-2.5 py-2.5")}>
              <div className="min-w-0">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-xs font-semibold">{setup.provider}</span>
                  <SendingTag setup={setup} />
                  {!!domain && <DomainReputationBadge domain={domain} />}
                </div>
                {(caption || (domain && setup.host !== domain.domain.toLowerCase())) && <p className="mt-1 break-words text-[11px] leading-relaxed text-muted-foreground">
                  {caption}
                  {domain && setup.host !== domain.domain.toLowerCase() && <>{caption && " · "}Managed by <span className="break-all">{domain.domain}</span></>}
                  {block && !!setup.paused && <> · {number.format(setup.paused)} paused</>}
                  {block && !!setup.archived && <> · {number.format(setup.archived)} archived</>}
                </p>}
              </div>
              {domain ? <Button className={actionClass} size="sm" variant="ghost" onClick={() => setMonitorId(domain.id)} aria-label={`View ${setup.provider} monitoring for ${setup.host}`}>
                <span>Monitor</span><ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button> : <Button asChild size="sm" variant="ghost" className={actionClass}>
                <Link to={`/settings?tab=mailboxes&mailbox=${encodeURIComponent("@"+setup.host)}&provider=${encodeURIComponent(setup.connectionType ?? "")}`} aria-label={`View ${setup.provider} mailboxes for ${setup.host}`}><span>Mailboxes</span><ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></Link>
              </Button>}
            </div>;
          };

          return <li key={group.host}>
            <div className="flex flex-wrap items-start gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5">
              <div className="flex min-w-0 flex-1 basis-52 items-start gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border bg-muted/40 text-muted-foreground">
                  <Globe className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h4 className="break-all not-italic text-sm font-semibold leading-tight tracking-tight">{group.host}</h4>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                    {rootSetups ? <>{number.format(rootMailboxCount)} {rootMailboxCount === 1 ? "mailbox" : "mailboxes"}{rootSetups > 1 ? ` · ${rootSetups} setups` : ""}</> : "Parent domain"}
                  </p>
                  {group.children.length > 0 && (openFilteredGroups
                    ? <p className="mt-1 text-xs text-muted-foreground">{group.children.length} matching {group.children.length === 1 ? "subdomain" : "subdomains"}</p>
                    : <button type="button" className="mt-1 inline-flex items-center gap-1.5 rounded py-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-expanded={showChildren} aria-label={`${showChildren ? "Hide" : "Show"} subdomains of ${group.host}`} onClick={() => {
                      setExpanded((previous) => {
                        const next = new Set(previous);
                        if (next.has(group.host)) next.delete(group.host); else next.add(group.host);
                        return next;
                      });
                    }}>
                      <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showChildren && "rotate-180")} aria-hidden="true" />
                      {group.children.length} {group.children.length === 1 ? "subdomain" : "subdomains"}
                    </button>)}
                </div>
              </div>
              {group.root?.setups.length ? <div className="min-w-0 flex-[2_1_18rem] divide-y rounded-xl border bg-muted/20">{group.root.setups.map(renderSetup)}</div> : null}
            </div>
            {showChildren && <ul aria-label={`Subdomains of ${group.host}`} className="ml-8 space-y-0 border-l border-border/80 pb-2 sm:ml-9">
              {group.children.map((item) => <li key={item.host} className="flex flex-wrap items-start gap-x-4 gap-y-2 py-2 pl-3 pr-4 sm:pr-5">
                <div className="flex min-w-0 flex-1 basis-44 items-center gap-2 py-2 text-muted-foreground">
                  <CornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <h5 className="break-all not-italic text-xs font-medium text-foreground">{item.host}</h5>
                </div>
                <div className="min-w-0 flex-[2_1_18rem] divide-y rounded-xl border bg-muted/10">{item.setups.map(renderSetup)}</div>
              </li>)}
            </ul>}
          </li>;
        })}
      </ul> : <div className="px-5 py-9 text-center">
        <Search className="mx-auto mb-3 h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium">{filter === "retired" ? "No retired setups match these filters" : "No domains match these filters"}</p>
        <Button variant="link" size="sm" onClick={clear}>Clear filters</Button>
      </div>}
      {pages > 1 && <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 sm:px-5">
        <p className="text-xs tabular-nums text-muted-foreground">{number.format((currentPage - 1) * size + 1)}–{number.format(Math.min(currentPage * size, filtered.length))} of {number.format(filtered.length)} domain groups</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Previous</Button>
          <Button variant="outline" size="sm" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next<ChevronRight className="ml-1 h-3.5 w-3.5" aria-hidden="true" /></Button>
        </div>
      </div>}
    </div>

    <div className="flex items-start gap-2 px-1 text-xs leading-relaxed text-muted-foreground">
      <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <p>Sending status applies to each setup. A subdomain does not inherit a parent’s hold unless the mailbox is linked to that same setup.</p>
    </div>
    {viewDomain && <DomainMonitoringDialog domain={viewDomain} open onOpenChange={(open) => {if (!open) setMonitorId(null);}} />}
  </section>;
}
