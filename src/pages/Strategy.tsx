import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { SectionHeader } from "@/components/surfaces";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BriefingRail, type StrategyViewId } from "@/components/strategy/BriefingRail";
import { MetaAdsPill, MetaAdsSheet, type MetaAdsTab } from "@/components/strategy/MetaAds";
import { ConceptsView, WinnersView } from "@/components/strategy/ConceptsView";
import { SaasDiscoverView } from "@/components/strategy/SaasDiscoverView";
import { LinkedInScanView } from "@/components/strategy/LinkedInScanView";
import { FormatsView } from "@/components/strategy/FormatsView";
import { HubNav } from "@/components/hub/HubNav";
import { hubPath } from "@/components/hub/hubs";
import { BriefsView, LearningsView, MapView, TestsView, VoiceView } from "@/components/strategy/StrategyViews";
import { useCreativeBriefs, useCreativeTests, useStrategyBoard } from "@/hooks/useCreativeStrategy";

function ResultsView() {
  return (
    <div className="space-y-8">
      <section className="space-y-3"><SectionHeader title="Running tests" /><TestsView /></section>
      <section className="space-y-3"><SectionHeader title="What we learned" /><LearningsView /></section>
    </div>
  );
}

/** The strategist's working material. Agents write most of it; concepts are made from it. */
const SECTIONS = {
  angles: { label: "Angles", View: MapView },
  formats: { label: "Formats", View: FormatsView },
  briefs: { label: "Briefs", View: BriefsView },
  voice: { label: "Customer words", View: VoiceView },
  results: { label: "Tests", View: ResultsView },
} as const;
type SectionId = keyof typeof SECTIONS;

/** Where the rail's old view names live now. */
const RAIL_TARGET: Record<StrategyViewId, { view: string; search?: string }> = {
  map: { view: "playbook", search: "section=angles" },
  formats: { view: "playbook", search: "section=formats" },
  briefs: { view: "playbook", search: "section=briefs" },
  voice: { view: "playbook", search: "section=voice" },
  results: { view: "playbook", search: "section=results" },
  ideas: { view: "ideas" },
  // The rail only sends people to research for reviews and competitor ads.
  research: { view: "research", search: "tab=competitors" },
};

function PlaybookView({ section, onSection }: { section: SectionId; onSection: (s: SectionId) => void }) {
  const { data: board } = useStrategyBoard();
  const { data: briefs } = useCreativeBriefs();
  const { data: tests } = useCreativeTests();
  const badges: Partial<Record<SectionId, number>> = {
    angles: board?.angles.length,
    results: (tests?.tests ?? []).filter((t) => t.status === "running").length || undefined,
    formats: (board?.formats ?? []).filter((f) => f.status !== "worn_out").length || undefined,
    voice: board?.counts.voc,
    briefs: (briefs?.briefs ?? []).filter((b) => b.status === "draft").length || undefined,
  };
  const { View } = SECTIONS[section];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-muted/60 p-0.5 sm:w-fit">
        {(Object.keys(SECTIONS) as SectionId[]).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => onSection(id)}
            className={cn("rounded-md px-2.5 py-1 text-[13px] transition-colors", section === id ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {SECTIONS[id].label}{badges[id] ? <span className="ml-1.5 text-[11px] tabular-nums text-muted-foreground">{badges[id]}</span> : null}
          </button>
        ))}
      </div>
      <View />
    </div>
  );
}

/** Old ?tab= values → the view (and query) they live at now. */
const LEGACY_TAB: Record<string, { view: string; search?: string }> = {
  map: RAIL_TARGET.map,
  formats: RAIL_TARGET.formats,
  voice: RAIL_TARGET.voice,
  briefs: RAIL_TARGET.briefs,
  research: RAIL_TARGET.research,
  tests: RAIL_TARGET.results,
  learnings: RAIL_TARGET.results,
};

const RAIL_KEY = "strategy:rail";

/**
 * Research, concept review, production handoff and results for organic and paid creative.
 */
export default function Strategy({ view: routeView = "concepts" }: { view?: string }) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const tabParam = params.get("tab");
  const view = routeView === "linkedin" || routeView === "discover" || routeView === "winners" || routeView === "playbook" ? routeView : "concepts";
  const sectionParam = params.get("section") ?? "";
  const section: SectionId = sectionParam in SECTIONS ? (sectionParam as SectionId) : "angles";
  const [metaOpen, setMetaOpen] = useState(tabParam === "paid");
  const [metaTab, setMetaTab] = useState<MetaAdsTab>("reporting");
  const [rail, setRail] = useState(() => {
    try { return localStorage.getItem(RAIL_KEY) !== "off"; } catch { return true; }
  });
  const navigate = useNavigate();
  const setView = (v: StrategyViewId) => navigate(hubPath("strategy", RAIL_TARGET[v].view, RAIL_TARGET[v].search ?? ""));
  const setSection = (s: SectionId) => setParams((p) => { p.set("section", s); return p; }, { replace: true });
  const toggleRail = () => setRail((r) => {
    try { localStorage.setItem(RAIL_KEY, r ? "off" : "on"); } catch { /* per-viewer convenience only */ }
    return !r;
  });

  // Back from Facebook's OAuth (?meta=connected | error&reason=…), or an old ?tab=paid link.
  useEffect(() => {
    const meta = params.get("meta");
    if (!meta && tabParam !== "paid") return;
    const capability = params.get("meta_capability");
    if (capability === "campaigns" || capability === "leads" || capability === "comments") setMetaTab(capability);
    if (meta === "connected") toast.success(capability ? "Facebook connected." : "Meta Ads connected. Choose the ad accounts to sync.");
    else if (meta) toast.error(`Meta connection failed: ${params.get("reason") ?? "unknown error"}`);
    setMetaOpen(true);
    setParams((p) => { p.delete("meta"); p.delete("meta_capability"); p.delete("reason"); if (p.get("tab") === "paid") p.delete("tab"); return p; }, { replace: true });
  }, [params, tabParam, setParams]);

  // Old links: /strategy?tab=briefs → the Playbook's briefs (paid / Meta OAuth returns are handled above).
  const legacy = tabParam && tabParam !== "paid" ? LEGACY_TAB[tabParam] : undefined;
  if (legacy) {
    const rest = new URLSearchParams(location.search);
    rest.delete("tab");
    if (legacy.search) for (const [k, v] of new URLSearchParams(legacy.search)) rest.set(k, v);
    return <Navigate to={hubPath("strategy", legacy.view, rest.toString())} replace />;
  }
  const showRail = rail && view === "playbook";
  const isResults = view === "concepts" && params.get("stage") === "results";

  return (
    <AppLayout header={<div className="ml-auto"><UserProfileMenu /></div>}>
      <div className="flex-1 px-4 py-6 md:px-8">
        <div className="mx-auto flex max-w-[1680px] flex-col gap-4">
          <PageHeader
            concept="strategy"
            title={view === "linkedin" ? "LinkedIn findings" : view === "discover" ? "SaaS ad library" : view === "winners" ? "Creative examples" : view === "playbook" ? "Creative playbook" : "Creative Strategist"}
            description={view === "linkedin"
              ? "See which posts stood out on your accounts and among the people and companies you follow."
              : view === "discover"
              ? "Browse ad copy and delivery dates for SaaS ads that reached the EU or UK."
              : view === "winners"
                ? "Find references from your own results, market research and trending content."
                : view === "playbook"
                  ? "Review customer language, creative angles, formats and existing production briefs."
                  : isResults
                    ? "Check publication status, performance, and what to try next."
                    : "Draft organic posts and paid ads. Review the copy and visual before deciding what to use."}
            actions={(view === "winners" || view === "playbook" || isResults) && <MetaAdsPill onOpen={() => setMetaOpen(true)} />}
          />

          <div className="flex items-start gap-2">
            <HubNav className="flex-1" />
            {view === "playbook" && (
              <Button variant="ghost" size="icon" className="ml-auto hidden h-9 w-9 xl:inline-flex" onClick={toggleRail} aria-label={rail ? "Hide briefing" : "Show briefing"}>
                {rail ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
              </Button>
            )}
          </div>

          <div className={cn("grid gap-4", showRail && "xl:grid-cols-[minmax(0,1fr)_320px]")}>
            <div className="min-w-0">
              {view === "concepts" ? <ConceptsView /> : view === "linkedin" ? <LinkedInScanView /> : view === "discover" ? <SaasDiscoverView /> : view === "winners" ? <WinnersView /> : <PlaybookView section={section} onSection={setSection} />}
            </div>
            {showRail && (
              <aside className="xl:sticky xl:top-4 xl:self-start">
                <BriefingRail onOpenView={setView} onOpenMeta={() => setMetaOpen(true)} />
              </aside>
            )}
          </div>
        </div>
      </div>
      <MetaAdsSheet open={metaOpen} onOpenChange={setMetaOpen} tab={metaTab} onTabChange={setMetaTab} />
    </AppLayout>
  );
}
