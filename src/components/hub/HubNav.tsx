import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { HUBS, hubPath, useHub } from "@/components/hub/hubs";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const RESEARCH_VIEWS = [
  { view: "research", label: "Market research" },
  { view: "linkedin", label: "LinkedIn findings" },
  { view: "discover", label: "SaaS ads" },
  { view: "winners", label: "Creative examples" },
];

function StrategyNavigation({ view, className }: { view: string; className?: string }) {
  const [params] = useSearchParams();
  const inResearch = RESEARCH_VIEWS.some((item) => item.view === view);
  const inResults = view === "concepts" && params.get("stage") === "results";
  const primary = [
    { href: hubPath("strategy"), label: "Concepts", active: view === "concepts" && !inResults },
    { href: hubPath("strategy", "research"), label: "Research", active: inResearch },
    { href: hubPath("strategy", "concepts", "stage=results"), label: "Results", active: inResults },
  ];
  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      <nav aria-label="Strategy" className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
        <div className="flex items-center gap-1">
          {primary.map(({ href, label, active }) => (
            <Link key={label} to={href} aria-current={active ? "page" : undefined} className={cn(
              "rounded-md px-2.5 py-2 text-sm font-medium transition-colors sm:px-3",
              active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}>{label}</Link>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="text-muted-foreground">
              More <ChevronDown className="ml-1 h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {HUBS.strategy.views.filter(({ id }) => id === "ideas" || id === "brand-kit" || id === "playbook").map(({ id, label, icon: Icon }) => (
              <DropdownMenuItem key={id} asChild>
                <Link to={hubPath("strategy", id)} aria-current={view === id ? "page" : undefined}>
                  <Icon className="mr-2 h-4 w-4" />{label}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
      {inResearch && (
        <nav aria-label="Research sources" className="flex flex-wrap gap-1">
          {RESEARCH_VIEWS.map((item) => (
            <Link key={item.view} to={hubPath("strategy", item.view)} aria-current={view === item.view ? "page" : undefined} className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors",
              view === item.view ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}>{item.label}</Link>
          ))}
        </nav>
      )}
    </div>
  );
}

/**
 * The view switcher of a content screen (Strategy, Calendar). AppLayout
 * draws it above any page shown inside a hub; Strategy draws it itself to add
 * its counts. Plain links, so every view has its own URL.
 */
export function HubNav({ badges, className }: { badges?: Partial<Record<string, number | undefined>>; className?: string }) {
  const ctx = useHub();
  if (!ctx) return null;
  if (ctx.hub === "strategy") return <StrategyNavigation view={ctx.view} className={className} />;
  const hub = HUBS[ctx.hub];
  return (
    <nav aria-label={hub.label} className={cn("flex min-w-0 items-center gap-3", className)}>
      <div className="-mx-1 flex max-w-full overflow-x-auto px-1">
        <div className="flex rounded-lg border bg-card p-0.5">
          {hub.views.map(({ id, label, icon: Icon }) => {
            const active = ctx.view === id;
            const n = badges?.[id];
            return (
              <Link
                key={id}
                to={hubPath(ctx.hub, id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-sm transition-colors",
                  active ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {!!n && <span className={cn("rounded-full px-1.5 text-[10px] tabular-nums", active ? "bg-background/20" : "bg-muted")}>{n}</span>}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

/** The strip AppLayout puts above a page shown inside a hub. */
export function HubBar() {
  const ctx = useHub();
  if (!ctx || ctx.manual) return null;
  return (
    <div className="px-4 pt-4 sm:px-6 lg:px-8">
      <HubNav />
    </div>
  );
}
