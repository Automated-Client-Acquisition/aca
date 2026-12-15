import { Link } from "react-router-dom";
import { ArrowRight, CalendarClock, Eye, Filter, Mail, Plus, Radar, Send, Upload, Users, Workflow, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { SegmentLink, SegmentLinkKind } from "@/hooks/useAudiences";

const ICON: Record<SegmentLinkKind, typeof Send> = {
  automation: Send, sequence: Mail, workflow: Workflow, signal: Radar, signal_rule: Radar, watcher: Eye, import: CalendarClock,
};
const TONE: Record<SegmentLinkKind, string> = {
  automation: "text-primary",
  sequence: "text-sky-600 dark:text-sky-400",
  workflow: "text-violet-600 dark:text-violet-400",
  signal: "text-amber-600 dark:text-amber-400",
  signal_rule: "text-amber-600 dark:text-amber-400",
  watcher: "text-emerald-600 dark:text-emerald-400",
  import: "text-muted-foreground",
};

const PILL = "inline-flex h-7 min-w-0 max-w-[300px] items-center gap-1.5 rounded-full border bg-card px-2.5 text-[13px] shadow-sm transition-colors";

/** One connected thing, as a pill: icon, name, whether it runs, and once vs always for what it feeds. */
function LinkPill({ link }: { link: SegmentLink }) {
  const Icon = ICON[link.kind];
  const how = link.role === "feeds" ? (link.always ? "takes everyone who joins" : "took the people here when it started") : null;
  const tip = [link.name, link.detail, how, link.on ? "running" : "not running"].filter(Boolean).join(" · ");
  const body = (
    <span className={cn(PILL, link.href && "hover:border-foreground/25 hover:bg-muted/50")} title={tip}>
      <Icon className={cn("h-3.5 w-3.5 shrink-0", TONE[link.kind])} />
      <span className="truncate font-medium">{link.name}</span>
      {link.role === "feeds" && (link.always
        ? <Zap className="h-3 w-3 shrink-0 fill-current text-amber-500" aria-label="Always on" />
        : <span className="shrink-0 text-xs text-muted-foreground">once</span>)}
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", link.on ? "bg-emerald-500" : "bg-muted-foreground/40")} aria-label={link.on ? "Running" : "Not running"} />
    </span>
  );
  return link.href ? <Link to={link.href} className="min-w-0">{body}</Link> : body;
}

/** A dashed pill that opens a menu: the way to add a source or put the people to work. */
function AddPill({ label, menuLabel, cta, children }: { label?: string; menuLabel: string; cta?: boolean; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {cta ? (
          <Button variant="cta" size="sm" className="h-7 rounded-full px-3 text-[13px]"><Zap className="h-3.5 w-3.5" /> {label}</Button>
        ) : (
          <button type="button" aria-label={label ?? menuLabel}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-dashed px-2.5 text-[13px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground">
            <Plus className="h-3.5 w-3.5" />{label}
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{menuLabel}</DropdownMenuLabel>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * A segment as a pipeline on one line: where its people come from, then what runs on them.
 * This is how segments get used (Clay's Audiences model): sources fill a segment, and automations,
 * sequences and workflows take the people who join it.
 */
export function SegmentFlow({ segmentId, live, links, onEditFilters, onStart }: {
  segmentId: string; live: boolean; links: SegmentLink[]; onEditFilters?: () => void;
  /** Opens the Start an automation dialog for this segment. */
  onStart?: () => void;
}) {
  const fedBy = links.filter((l) => l.role === "fed_by");
  const feeds = links.filter((l) => l.role === "feeds");
  const excluded = links.filter((l) => l.role === "excluded");

  const fillItems = (
    <>
      <DropdownMenuItem asChild><Link to={`/leads/import?listId=${segmentId}`}><Upload className="mr-2 h-4 w-4" /> Import people</Link></DropdownMenuItem>
      <DropdownMenuItem asChild><Link to="/tables"><Users className="mr-2 h-4 w-4" /> Send them from a table</Link></DropdownMenuItem>
      <DropdownMenuItem asChild><Link to="/signals/new"><Radar className="mr-2 h-4 w-4" /> Fill it from a signal</Link></DropdownMenuItem>
    </>
  );
  const useItems = (
    <>
      {onStart && <DropdownMenuItem onClick={onStart}><Send className="mr-2 h-4 w-4" /> Start an automation on them</DropdownMenuItem>}
      {onStart && <DropdownMenuSeparator />}
      <DropdownMenuItem asChild><Link to="/automations?new=1"><Plus className="mr-2 h-4 w-4" /> Build a new automation</Link></DropdownMenuItem>
    </>
  );

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className="text-xs font-medium text-muted-foreground">From</span>
      {live && (
        <button type="button" onClick={onEditFilters} className={cn(PILL, "hover:border-foreground/25 hover:bg-muted/50")} title="Anyone who matches the filter joins on their own. Click to edit the filter.">
          <Filter className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span className="truncate font-medium">Anyone who matches</span>
        </button>
      )}
      {fedBy.map((l) => <LinkPill key={`${l.kind}-${l.id}`} link={l} />)}
      <AddPill label={!live && !fedBy.length ? "Add people" : undefined} menuLabel="Fill this segment">{fillItems}</AddPill>

      <ArrowRight className="mx-1 h-3.5 w-3.5 shrink-0 text-muted-foreground/60" aria-hidden />

      <span className="text-xs font-medium text-muted-foreground">To</span>
      {feeds.map((l) => <LinkPill key={`${l.kind}-${l.id}`} link={l} />)}
      {feeds.length
        ? <AddPill menuLabel="Put these people to work">{useItems}</AddPill>
        : <AddPill cta label="Put them to work" menuLabel="Put these people to work">{useItems}</AddPill>}

      {excluded.length > 0 && (
        <span className="min-w-0 truncate text-xs text-muted-foreground" title={excluded.map((l) => l.name).join(", ")}>
          Skipped by {excluded.map((l) => l.name).join(", ")}
        </span>
      )}
    </div>
  );
}
