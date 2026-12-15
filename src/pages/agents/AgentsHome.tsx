import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { formatDistanceToNowStrict } from "date-fns";
import type { ComponentType } from "react";
import { ArrowUp, Building2, ExternalLink, MoreHorizontal, Plus, Search, Trash2, X } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { SectionHeader, SurfaceCard } from "@/components/surfaces";
import { GlyphTile, type GlyphTone } from "@/components/glyphs/GlyphTile";
import {
  AppWindowGlyph, BriefcaseGlyph, BuildingGlyph, CoinsGlyph, GrowthGlyph, TargetGlyph, type GlyphProps,
} from "@/components/glyphs/glyphs";
import { AGENT_KIND } from "@/pages/agents/agentKinds";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { useAgentUsage, useAiAgents, useArchiveAgent, type AiAgent } from "@/hooks/useAiAgents";
import { useAgentProfiles } from "@/hooks/useAgentProfiles";
import { AIAgentsSettings } from "@/components/settings/AIAgentsSettings";
import { cn } from "@/lib/utils";

/** Starter agents: a hero moment, so they get glossy tiles. */
const TEMPLATES: Array<{ title: string; q: string; glyph: ComponentType<GlyphProps>; tone: GlyphTone }> = [
  { title: "Pricing page", q: "Find the company's pricing page, whether prices are public, and the cheapest paid plan with its price", glyph: CoinsGlyph, tone: "emerald" },
  { title: "Recent funding", q: "Find the company's most recent funding round: amount, date, lead investor, with the source", glyph: GrowthGlyph, tone: "amber" },
  { title: "Hiring for sales", q: "Check if the company is hiring for sales, marketing or growth roles right now and list up to 3 open job titles", glyph: BriefcaseGlyph, tone: "sky" },
  { title: "Tech stack", q: "Find which CRM and email tools the company uses, from their website, job posts or case studies", glyph: AppWindowGlyph, tone: "violet" },
  { title: "ICP fit score", q: "Score from 1 to 10 how well this company fits a B2B outbound agency's ideal customer: 10 to 500 staff, sells B2B, has a sales team. Give the score and a one-line reason", glyph: TargetGlyph, tone: "rose" },
  { title: "Case studies", q: "Find up to 3 named customers from the company's case studies or logo wall", glyph: BuildingGlyph, tone: "indigo" },
];

type Kind = "research" | "conversation";

/**
 * One Agents page, two kinds: research agents (ai_agents) fill a table column or a workflow step;
 * conversation agents (ai_agent_profiles, formerly Settings › AI agents) answer replies in the Inbox.
 * The tab lives in the URL (?kind=conversation) so links from campaigns, workflows and the old
 * Settings tab land on the right list.
 */
export default function AgentsHome() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("kind") === "conversation" ? "conversation" : "research";
  const setKind = (k: Kind) => setParams((p) => { const n = new URLSearchParams(p); if (k === "research") n.delete("kind"); else n.set("kind", k); return n; }, { replace: true });
  const { data: profiles } = useAgentProfiles();
  const { data: agents, isLoading, isError, refetch } = useAiAgents();
  const { data: usage } = useAgentUsage();
  const archive = useArchiveAgent();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [toArchive, setToArchive] = useState<AiAgent | null>(null);
  const shown = useMemo(() => (agents ?? []).filter((a) => !search || a.name.toLowerCase().includes(search.toLowerCase()) || (a.description ?? "").toLowerCase().includes(search.toLowerCase())), [agents, search]);
  const firstRun = agents?.length === 0 && !isError;
  const start = (text: string) => navigate(`/ai-agents/new${text.trim() ? `?q=${encodeURIComponent(text.trim())}` : ""}`);

  return (
    <AppLayout header={<div className="ml-auto"><UserProfileMenu /></div>}>
      <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-5 sm:px-6 lg:px-8">
        <PageHeader
          concept="aiAgents"
          title="Agents"
          description={kind === "conversation" ? "Manage the agents that answer replies in your Inbox." : "Research agents fill a column or a workflow step. Conversation agents answer replies in the Inbox."}
        />

        <div role="tablist" aria-label="Kind of agent" className="flex gap-1 border-b">
          {([["research", "Research agents", agents?.length], ["conversation", "Conversation agents", profiles?.length]] as const).map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
              className={cn("-mb-px border-b-2 px-3.5 py-2.5 text-sm transition-colors", kind === k ? "border-primary font-semibold text-foreground" : "border-transparent font-medium text-muted-foreground hover:text-foreground")}>
              {label}{n != null && <span className="ml-1.5 tabular-nums text-muted-foreground">· {n}</span>}
            </button>
          ))}
        </div>

        {kind === "conversation" ? (
          <AIAgentsSettings />
        ) : (<>
        {/* Builder */}
        <SurfaceCard className="relative overflow-hidden p-5 sm:p-6">
          <span aria-hidden className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,currentColor,transparent)] text-fuchsia-500 opacity-[0.09]" />
          <SectionHeader className="relative" title={firstRun ? "Build your first research agent" : "Build an agent"} description="Say what it should find for each company or person. You test it on real rows before using it." />
          <form className="relative mt-4 flex items-center gap-2 rounded-xl border bg-background p-1.5 pl-3 shadow-sm focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/10"
            onSubmit={(e) => { e.preventDefault(); start(q); }}>
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Find whether the company sells to enterprises and name two of their customers"
              className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none focus-visible:ring-0 placeholder:text-muted-foreground/70" aria-label="Describe the agent" />
            <Button type="submit" variant="cta" className="h-10 shrink-0" disabled={!q.trim()}><ArrowUp className="h-4 w-4" /> Build</Button>
          </form>
          <div className="relative mt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">Or start from a template</span>
              <Button variant="ghost" size="sm" onClick={() => start("")}><Plus /> Start from scratch</Button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {TEMPLATES.map((t) => (
                <button key={t.title} type="button" onClick={() => start(t.q)} title={t.q}
                  className="group flex items-center gap-3 rounded-xl border border-border/70 bg-card px-3 py-2.5 text-left shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition duration-200 ease-out hover:-translate-y-0.5 hover:border-border hover:shadow-[0_1px_2px_rgb(0_0_0/0.04),0_10px_24px_-12px_rgb(0_0_0/0.2)] dark:shadow-none">
                  <GlyphTile glyph={t.glyph} tone={t.tone} size="sm" className="h-8 w-8 rounded-[10px] transition duration-300 ease-out group-hover:-rotate-[4deg] group-hover:scale-[1.06]" />
                  <span className="min-w-0"><span className="block text-sm font-medium">{t.title}</span><span className="block truncate text-xs text-muted-foreground">{t.q}</span></span>
                </button>
              ))}
            </div>
          </div>
        </SurfaceCard>

        {/* List */}
        {!firstRun && <SurfaceCard className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
            <h2 className="text-[15px] font-semibold tracking-tight">Your agents</h2>
            {!!agents?.length && <span className="text-xs tabular-nums text-muted-foreground">{agents.length}</span>}
            <span className="flex-1" />
            <label className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search agents" className="h-8 w-56 pl-8 pr-7" aria-label="Search agents" />
              {search && shown.length > 0 && <button type="button" aria-label="Clear search" onClick={() => setSearch("")} className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
            </label>
          </div>

          {isLoading ? (
            <div className="divide-y">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="flex gap-4 px-4 py-3.5"><Skeleton className="h-4 w-1/3" /><span className="flex-1" /><Skeleton className="h-4 w-20" /></div>)}</div>
          ) : isError ? (
            <EmptyState concept="aiAgents" size="compact" title="Couldn't load research agents"
              actions={<Button variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>} />
          ) : !shown.length ? (
            <EmptyState concept="aiAgents" size="compact" title="No research agents match your search" description="Search looks at agent names and descriptions."
              actions={<Button variant="outline" size="sm" onClick={() => setSearch("")}><X className="h-3.5 w-3.5" /> Clear search</Button>} />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] table-fixed text-sm">
                <thead className="bg-muted/40 text-left text-xs text-muted-foreground [&_th]:px-3 [&_th]:py-2 [&_th]:font-medium">
                  <tr><th className="!pl-4">Agent</th><th className="w-36">Type</th><th className="w-[26%]">Returns</th><th className="w-32">Used in</th><th className="w-32">Updated</th><th className="w-12" /></tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((a) => {
                    const k = AGENT_KIND[a.use_case] ?? AGENT_KIND.web;
                    const used = usage?.[a.id]?.length ?? 0;
                    return (
                      <tr key={a.id} onClick={() => navigate(`/ai-agents/${a.id}`)} className="group cursor-pointer hover:bg-muted/40 [&>td]:px-3 [&>td]:py-3">
                        <td className="!pl-4">
                          <div className="flex min-w-0 items-center gap-3">
                            <GlyphTile glyph={k.glyph} tone={k.tone} size="sm" variant="soft" className="h-8 w-8 rounded-[9px]" />
                            <div className="min-w-0">
                              <Link to={`/ai-agents/${a.id}`} onClick={(e) => e.stopPropagation()} className="block truncate font-medium hover:underline">{a.name}</Link>
                              <span className="block truncate text-xs text-muted-foreground">{a.description || a.instructions}</span>
                            </div>
                          </div>
                        </td>
                        <td className="text-muted-foreground">{k.label}</td>
                        <td>
                          <span className="flex min-w-0 flex-wrap gap-1 overflow-hidden" style={{ maxHeight: 22 }}>
                            {a.outputs.slice(0, 3).map((o) => <span key={o.name} className="truncate rounded border bg-background px-1.5 py-px font-mono text-[11px] text-muted-foreground">{o.name}</span>)}
                            {a.outputs.length > 3 && <span className="text-xs text-muted-foreground">+{a.outputs.length - 3}</span>}
                          </span>
                        </td>
                        <td className="text-xs">
                          {used ? <span className="inline-flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-muted-foreground" />{used} {used === 1 ? "column" : "columns"}</span> : <span className="text-muted-foreground/60">Not used yet</span>}
                        </td>
                        <td className="text-xs text-muted-foreground">v{a.version} · {formatDistanceToNowStrict(new Date(a.updated_at), { addSuffix: true })}</td>
                        <td className="text-right" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground opacity-60 group-hover:opacity-100" aria-label={`Options for ${a.name}`}><MoreHorizontal className="h-4 w-4" /></Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => navigate(`/ai-agents/${a.id}`)}><ExternalLink className="mr-2 h-4 w-4" /> Open</DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setToArchive(a)}><Trash2 className="mr-2 h-4 w-4" /> Archive</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SurfaceCard>}
        </>)}
      </div>

      <DeleteConfirmDialog
        open={!!toArchive}
        onOpenChange={(o) => !o && setToArchive(null)}
        onConfirm={() => { if (toArchive) { archive.mutate(toArchive.id); setToArchive(null); } }}
        itemName={toArchive?.name || ""}
        itemType="agent"
        description={`"${toArchive?.name ?? ""}" leaves this list. Table columns that use it stop running; values already found stay.`}
      />
    </AppLayout>
  );
}
