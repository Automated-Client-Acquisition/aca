import { useId, useState, type ElementType } from "react";
import { ArrowDown, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type SequenceSettingLink = { id: string; label: string; icon: ElementType; badge?: string };

const COMMON = [
  ["accounts", "Who sends"],
  ["sending_pattern", "When & how much"],
  ["stop_conditions", "When to stop"],
  ["compliance", "Opt-out & safeguards"],
] as const;

const MORE = [
  ["Delivery & tracking", ["deliverability", "tracking", "ab_testing"]],
  ["Automation", ["followup_rules", "autopilot", "ai_filtering"]],
  ["Personalization", ["product", "variable_defaults", "cc_bcc", "crm"]],
] as const;

const SEARCH_TERMS: Record<string, string> = {
  accounts: "senders sender mailbox mailboxes inbox inboxes accounts email addresses group pool tags capacity",
  sending_pattern: "schedule time timezone pacing working hours weekends weekdays delay cap daily volume limit maximum",
  stop_conditions: "reply replies stop opt out bounce out of office auto reply",
  compliance: "unsubscribe compliance opt out block privacy safety footer consent exclusion",
  deliverability: "provider esp routing matching plain text domain warmup",
  tracking: "open pixel click links tracking domain",
  ab_testing: "split test variants winner experiment a/b testing",
  followup_rules: "follow up follow-up rules auto reply responses",
  autopilot: "agent AI replies auto agent profile",
  ai_filtering: "AI lead qualification filter prompts",
  product: "offer product personalization",
  variable_defaults: "variables placeholders default values missing fields merge tags",
  cc_bcc: "cc bcc carbon copy additional recipients",
  crm: "CRM sequence campaign tags organize",
};

export function SequenceSettingsNavigation({ sections, activeId, contentId, onSelect }: {
  sections: SequenceSettingLink[];
  activeId: string;
  contentId: string;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [moreOpen, setMoreOpen] = useState(false);
  const inputId = useId();
  const extraId = useId();
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const byId = new Map(sections.map((section) => [section.id, section]));
  const commonIds = new Set<string>(COMMON.map(([id]) => id));
  const results = [...sections].sort((a, b) => Number(commonIds.has(b.id)) - Number(commonIds.has(a.id)))
    .filter((section) => words.every((word) => `${section.label} ${SEARCH_TERMS[section.id] ?? ""}`.toLowerCase().includes(word)));
  const selected = (id: string) => {
    setQuery("");
    onSelect(id);
  };
  const button = (section: SequenceSettingLink, hint?: string, displayLabel?: string) => (
    <button key={section.id} type="button" onClick={() => selected(section.id)}
      aria-current={section.id === activeId ? "true" : undefined} aria-controls={contentId}
      className={cn("flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        section.id === activeId ? "border-primary/40 bg-primary/10 text-primary" : "border-border/70 bg-background hover:bg-muted/70")}>
      <section.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 break-words">
        <span className="block font-medium leading-tight">{displayLabel ?? section.label}</span>
        {hint && <span className="mt-1 block text-xs leading-tight text-muted-foreground">{hint}</span>}
      </span>
    </button>
  );

  return (
    <nav aria-label="Sequence settings" className="min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-sm" role="search" aria-label="Find sequence settings">
          <label htmlFor={inputId} className="sr-only">Find a setting</label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input id={inputId} className="h-10 w-full pl-9 pr-10" value={query} placeholder="Find a setting…"
            onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (words.length && results[0]) selected(results[0].id);
              }
              if (event.key === "Escape" && query) { event.stopPropagation(); setQuery(""); }
            }} />
          {query && <button type="button" aria-label="Clear settings search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => { setQuery(""); document.getElementById(inputId)?.focus(); }}><X className="h-4 w-4" aria-hidden="true" /></button>}
        </div>
        <button type="button" aria-expanded={moreOpen && !words.length} aria-controls={extraId}
          className="flex min-h-10 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => { setMoreOpen(words.length > 0 || !moreOpen); setQuery(""); }}>
          More settings <ArrowDown className={cn("h-3.5 w-3.5", moreOpen && !words.length && "rotate-180")} aria-hidden="true" />
        </button>
      </div>
      {words.length ? (
        <div className="space-y-2">
          <p role="status" className="text-xs text-muted-foreground">{results.length ? `${results.length} ${results.length === 1 ? "setting" : "settings"} found` : "No settings match. Try “senders”, “timezone”, or “unsubscribe”."}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{results.map((section) => button(section))}</div>
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4">
          {COMMON.map(([id, hint]) => {
            const section = byId.get(id);
            return section ? button(section, hint, id === "compliance" ? "Unsubscribe" : undefined) : null;
          })}
        </div>
      )}
      <div id={extraId} className={cn("gap-3 border-t pt-3 sm:grid-cols-3", moreOpen && !words.length ? "grid" : "hidden")}>
        {MORE.map(([label, ids]) => {
          const links = ids.map((id) => byId.get(id)).filter((section): section is SequenceSettingLink => !!section);
          return links.length ? <div key={label} className="min-w-0 space-y-2">
            <p className="px-0.5 text-xs font-medium text-muted-foreground">{label}</p>
            {links.map((section) => button(section))}
          </div> : null;
        })}
      </div>
    </nav>
  );
}
