import { useEffect, useState, lazy, Suspense, type ElementType } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams, useLocation, useSearchParams } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { BrandingProvider } from "@/contexts/BrandingContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { DynamicMetadata } from "@/components/DynamicMetadata";
import { RouteSEO } from "@/components/seo/RouteSEO";
import { RouteChangePointerUnlock } from "@/hooks/useRouteChangePointerUnlock";
import { recoveryLanding, recoveryLandingPath, RECOVERY_ROUTES } from "@/lib/auth-recovery";
import { useAutopilots } from "@/hooks/useAutopilots";
import { autopilotPath, autopilotsForBlueprint, newAutopilotPath } from "@/lib/blueprint-routes";
// Marketing design system. Its element-level rules are global, and some
// marketing pages lean on them without importing the file, so it stays in the
// entry CSS now that the pages that used to carry it in are lazy.
import "@/styles/aca-home.css";
import { APP_HOME, HUBS, HubContext, hubPath, type HubId } from "@/components/hub/hubs";

// Every page is lazy: the entry bundle is what a cold visitor to the homepage
// downloads before anything renders, so it must not carry the app.
const Ideas = lazy(() => import("./pages/Ideas"));
const Research = lazy(() => import("./pages/Research"));
const Assets = lazy(() => import("./pages/Assets"));
const LibraryAudits = lazy(() => import("./pages/LibraryAudits"));
const Settings = lazy(() => import("./pages/Settings"));
const Blueprints = lazy(() => import("./pages/Blueprints"));
const BlueprintStudio = lazy(() => import("./pages/BlueprintStudio"));
const BlueprintRun = lazy(() => import("./pages/BlueprintRun"));
const Autopilots = lazy(() => import("./pages/Autopilots"));
const AutopilotEditor = lazy(() => import("./pages/AutopilotEditor"));
const Create = lazy(() => import("./pages/Create"));
const Jobs = lazy(() => import("./pages/Jobs"));
const JobDetail = lazy(() => import("./pages/JobDetail"));
const SavedContent = lazy(() => import("./pages/SavedContent"));
const Work = lazy(() => import("./pages/Work"));
const Strategy = lazy(() => import("./pages/Strategy"));
const Scheduler = lazy(() => import("./pages/Scheduler"));
const Auth = lazy(() => import("./pages/Auth"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ClientsManagement = lazy(() => import("./pages/ClientsManagement"));
const ClientDetail = lazy(() => import("./pages/ClientDetail"));
const M365Tenants = lazy(() => import("./pages/M365Tenants"));
const Setup = lazy(() => import("./pages/Setup"));
const M365TenantSuccess = lazy(() => import("./pages/M365Tenants").then((m) => ({ default: m.M365TenantSuccess })));
const M365TenantCancelled = lazy(() => import("./pages/M365Tenants").then((m) => ({ default: m.M365TenantCancelled })));
const Analytics = lazy(() => import("./pages/Analytics"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const AdminOrganizationDetail = lazy(() => import("./pages/AdminOrganizationDetail"));
const InvitationAccept = lazy(() => import("./pages/InvitationAccept"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const SetPassword = lazy(() => import("./pages/SetPassword"));
const IntegrationSuccess = lazy(() => import("./pages/IntegrationSuccess"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Support = lazy(() => import("./pages/Support"));
const Unsubscribe = lazy(() => import("./pages/Unsubscribe"));
const GithubAccess = lazy(() => import("./pages/GithubAccess"));
const ConnectComplete = lazy(() => import("./pages/ConnectComplete"));
const ZernioConnectComplete = lazy(() => import("./pages/ZernioConnectComplete"));
const EmailMailboxDetail = lazy(() => import("./pages/EmailMailboxDetail"));
const EmailSequenceBuilder = lazy(() => import("./pages/EmailSequenceBuilder"));
const EmailAnalytics = lazy(() => import("./pages/EmailAnalytics"));
const LeadLists = lazy(() => import("./pages/LeadLists"));
const LeadListDetail = lazy(() => import("./pages/LeadListDetail"));
const Audiences = lazy(() => import("./pages/audiences/Audiences"));
const GTM = lazy(() => import("./pages/GTM"));
const TablesHome = lazy(() => import("./pages/tables/TablesHome"));
const TableDetail = lazy(() => import("./pages/tables/TableDetail"));
const TableFind = lazy(() => import("./pages/tables/TableFind"));
const AgentsHome = lazy(() => import("./pages/agents/AgentsHome"));
const AgentBuilder = lazy(() => import("./pages/agents/AgentBuilder"));
const Automations = lazy(() => import("./pages/automations/Automations"));
const WorkflowEditor = lazy(() => import("./pages/workflows/WorkflowEditor"));
const LeadImport = lazy(() => import("./pages/LeadImport"));
const Inbox = lazy(() => import("./pages/Inbox"));
const RecordPage = lazy(() => import("./pages/audiences/RecordPage"));
const CompaniesPage = lazy(() => import("./pages/crm/CompaniesPage"));
const CompanyDetailPage = lazy(() => import("./pages/crm/CompanyDetailPage"));
const DealsPage = lazy(() => import("./pages/crm/DealsPage"));
const DealsReportPage = lazy(() => import("./pages/crm/DealsReportPage"));
const Rules = lazy(() => import("./pages/Rules"));
const RuleDetail = lazy(() => import("./pages/RuleDetail"));
const CampaignBuilder = lazy(() => import("./pages/CampaignBuilder"));
const CampaignDetail = lazy(() => import("./pages/CampaignDetail"));
const EnrichmentQueue = lazy(() => import("./pages/EnrichmentQueue"));
const Stylesheet = lazy(() => import("./pages/Stylesheet"));
// Lazy: pulls in @babel/standalone (~5.3 MB) for the code panel's in-browser
// JSX transpile, which has no business in the shared entry bundle every route
// downloads.
const VideoEditor = lazy(() => import("./pages/VideoEditor"));
const ListBuildingJobsPage = lazy(() => import("./pages/list-building/ListBuildingJobsPage"));
const ListBuildingJobDetailPage = lazy(() => import("./pages/list-building/ListBuildingJobDetailPage"));
const ListBuildingCachePage = lazy(() => import("./pages/list-building/ListBuildingCachePage"));
const ListBuildingProxiesPage = lazy(() => import("./pages/list-building/ListBuildingProxiesPage"));
const PublicRecordsPage = lazy(() => import("./pages/signals/PublicRecordsPage"));
const SignalRedirect = lazy(() => import("./pages/signals/SignalRedirect"));
const SignalSetup = lazy(() => import("./components/signals/SignalSetup"));
const LibrarySignalTableNew = lazy(() => import("./pages/tables/LibrarySignalTableNew"));
const SignalAgentTableNew = lazy(() => import("./pages/tables/SignalAgentTableNew"));
const McpAuthorize = lazy(() => import("./pages/McpAuthorize"));
// Lazy: the API reference pulls in Scalar (~3.5 MB), which has no business
// sitting in the entry bundle that every marketing visitor downloads.
const SlidePresentation = lazy(() => import("./pages/slides/SlidePresentation"));

const queryClient = new QueryClient();

// Routes a password-recovery / invite link to the page that can actually
// handle it, from ANY landing route.
//
// A recovery link does not always land where `redirectTo` asked: if the URL
// isn't in Supabase's redirect allow-list, GoTrue falls back to the project's
// Site URL and the user arrives on "/" holding a live recovery session. The
// old check lived on "/" only and listened for the PASSWORD_RECOVERY event
// from an effect — a race against Supabase's async URL parsing that, when
// lost, left the user logged in on the homepage with no password form and no
// explanation. `recoveryLanding` is read synchronously at boot instead, so the
// decision no longer depends on timing.
function RecoveryLinkRedirect() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!recoveryLanding) return;
    if (RECOVERY_ROUTES.some((route) => location.pathname.startsWith(route))) return;
    navigate(recoveryLandingPath(recoveryLanding), { replace: true });
    // Landing is a boot-time snapshot; run this once, not per navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

// Home = the cinematic scroll-world (previous marketing Index remains at /home-classic).
// A self-hosted install has no marketing site: / opens the app (sign-in when signed out).
function IndexWithRecoveryCheck() {
  return <Navigate to={APP_HOME} replace />;
}

// Senders and Mailboxes moved into Settings > Sending. Keep the old URLs
// (bookmarks, onboarding emails, the /get-started ?connect=linkedin deep link)
// working, and carry their query string across — a bare <Navigate> drops it.
function SettingsTabRedirect({ tab }: { tab: string }) {
  const { search, hash } = useLocation();
  const params = new URLSearchParams(search);
  params.set("tab", tab);
  return <Navigate to={`/settings?${params.toString()}${hash}`} replace />;
}

// An old content page → its place in Strategy / Calendar, keeping the query and hash.
function KeepQueryRedirect({ to, set }: { to: string; set?: Record<string, string> }) {
  const { search, hash } = useLocation();
  const params = new URLSearchParams(search);
  for (const [k, v] of Object.entries(set ?? {})) params.set(k, v);
  const qs = params.toString();
  return <Navigate to={`${to}${qs ? `?${qs}` : ""}${hash}`} replace />;
}

/** One content screen: picks the page for the view and tells the layout which switcher to draw. */
const HUB_PAGES: Record<HubId, Record<string, { Page: React.ComponentType<{ view?: string }>; manual?: boolean }>> = {
  strategy: {
    concepts: { Page: Strategy, manual: true },
    discover: { Page: Strategy, manual: true },
    linkedin: { Page: Strategy, manual: true },
    winners: { Page: Strategy, manual: true },
    playbook: { Page: Strategy, manual: true },
    "brand-kit": { Page: Assets },
    ideas: { Page: Ideas },
    research: { Page: Research },
  },
  calendar: { schedule: { Page: Scheduler, manual: true }, runs: { Page: Jobs }, saved: { Page: SavedContent }, plans: { Page: Autopilots }, queue: { Page: Work } },
};

const OLD_STRATEGY_VIEWS: Record<string, string> = { map: "angles", formats: "formats", briefs: "briefs", voice: "voice", results: "results" };

// Studio (/content) was folded into Strategy and Calendar; its old links land where each view went.
const STUDIO_VIEW_HOME: Record<string, string> = {
  runs: "/calendar/runs",
  saved: "/calendar/saved",
  "brand-kit": "/strategy/brand-kit",
};
function StudioRedirect() {
  const { view } = useParams<{ view?: string }>();
  return <KeepQueryRedirect to={STUDIO_VIEW_HOME[view ?? ""] ?? "/blueprints"} />;
}

function HubRoute({ hub }: { hub: HubId }) {
  const { view: param } = useParams<{ view?: string }>();
  const view = param ?? HUBS[hub].views[0].id;
  const entry = HUB_PAGES[hub][view];
  // The old Strategy tabs (map, formats, briefs, voice, results) are sections of the Playbook now.
  const moved = hub === "strategy" ? OLD_STRATEGY_VIEWS[view] : undefined;
  if (moved) return <KeepQueryRedirect to={hubPath("strategy", "playbook")} set={{ section: moved }} />;
  if (!entry) return <Navigate to={hubPath(hub)} replace />;
  // The bare path is the canonical URL of the first view.
  if (param && param === HUBS[hub].views[0].id) return <KeepQueryRedirect to={hubPath(hub)} />;
  const { Page, manual } = entry;
  return (
    <HubContext.Provider value={{ hub, view, manual }}>
      <Page view={view} />
    </HubContext.Provider>
  );
}

// Old person links (/people/:id, /contacts/:id) -> the person record in Audiences
function PersonIdRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/audiences/p/${id}`} replace />;
}

// Old /blueprints/:id/automate links (health warnings, bookmarks) -> the autopilot itself
function BlueprintAutomateRedirect() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const { data: autopilots, isPending } = useAutopilots();
  if (isPending) return null;
  const requested = searchParams.get("autopilot");
  const autopilot = requested ? autopilots?.find((a) => a.id === requested) : autopilotsForBlueprint(autopilots, id ?? "")[0];
  if (searchParams.get("new") !== "1" && autopilot) return <Navigate to={autopilotPath(autopilot)} replace />;
  return <Navigate to={newAutopilotPath({ blueprintId: id })} replace />;
}

// Wrapper for routes that need auth context
function AuthRoutes() {
  return (
    <AuthProvider>
      {/* Inside AuthProvider so a page chunk loading never unmounts the session. */}
      <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route path="/connect/authorize" element={<McpAuthorize />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/auth/set-password" element={<SetPassword />} />
        <Route
          path="/onboarding"
          element={
            <ProtectedRoute>
              <Onboarding />
            </ProtectedRoute>
          }
        />
        <Route
          path="/library/audits"
          element={
            <ProtectedRoute>
              <LibraryAudits />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <Settings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings/tokens"
          element={<ProtectedRoute><Settings /></ProtectedRoute>}
        />
        {/* Legacy / shorthand subroute: keep any existing link to
            /settings/billing working by redirecting to /settings?tab=billing. */}
        <Route path="/settings/billing" element={<Navigate to="/settings?tab=billing" replace />} />
        <Route
          path="/blueprints/new"
          element={
            <ProtectedRoute>
              <BlueprintStudio />
            </ProtectedRoute>
          }
        />
        <Route
          path="/blueprints/:id"
          element={
            <ProtectedRoute>
              <BlueprintStudio />
            </ProtectedRoute>
          }
        />
        <Route
          path="/blueprints/:id/run"
          element={
            <ProtectedRoute>
              <BlueprintRun />
            </ProtectedRoute>
          }
        />
        <Route
          path="/blueprints/:id/automate"
          element={
            <ProtectedRoute>
              <BlueprintAutomateRedirect />
            </ProtectedRoute>
          }
        />
        <Route
          path="/create"
          element={
            <ProtectedRoute>
              <Create />
            </ProtectedRoute>
          }
        />
        <Route
          path="/jobs/:id"
          element={
            <ProtectedRoute>
              <JobDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/editor"
          element={
            <ProtectedRoute>
              <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
                <VideoEditor />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/editor/:projectId"
          element={
            <ProtectedRoute>
              <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
                <VideoEditor />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/autopilots/new"
          element={
            <ProtectedRoute>
              <AutopilotEditor />
            </ProtectedRoute>
          }
        />
        <Route
          path="/autopilots/:id"
          element={
            <ProtectedRoute>
              <AutopilotEditor />
            </ProtectedRoute>
          }
        />
        {/* Content = three screens (tasks/content-nav-plan.md); the old pages redirect with their query. */}
        <Route path="/strategy/:view?" element={<ProtectedRoute><HubRoute hub="strategy" /></ProtectedRoute>} />
        <Route path="/calendar/:view?" element={<ProtectedRoute><HubRoute hub="calendar" /></ProtectedRoute>} />
        <Route path="/content/:view?" element={<StudioRedirect />} />
        <Route path="/ideas" element={<KeepQueryRedirect to="/strategy/ideas" />} />
        <Route path="/research" element={<KeepQueryRedirect to="/strategy/research" />} />
        <Route path="/scheduler" element={<KeepQueryRedirect to="/calendar" />} />
        <Route path="/publish-queue" element={<KeepQueryRedirect to="/calendar" set={{ view: "list" }} />} />
        <Route path="/autopilots" element={<KeepQueryRedirect to="/calendar/plans" />} />
        <Route path="/work" element={<KeepQueryRedirect to="/calendar/queue" />} />
        {/* Unlisted: Claude makes and runs blueprints; posting plans and runs link here. */}
        <Route path="/blueprints" element={<ProtectedRoute><Blueprints /></ProtectedRoute>} />
        <Route path="/jobs" element={<KeepQueryRedirect to="/calendar/runs" />} />
        <Route path="/saved" element={<KeepQueryRedirect to="/calendar/saved" />} />
        <Route path="/assets" element={<KeepQueryRedirect to="/strategy/brand-kit" />} />
        {/* Lead magnets are workflows now ("When someone comments a keyword"); commenters land in a table. */}
        <Route path="/lead-magnets" element={<Navigate to="/automations" replace />} />
        <Route path="/leads" element={<Navigate to="/automations" replace />} />
        {/* Audiences - everyone you know, as People, Companies and segments */}
        <Route
          path="/audiences"
          element={
            <ProtectedRoute>
              <Audiences />
            </ProtectedRoute>
          }
        />
        <Route
          path="/audiences/companies"
          element={
            <ProtectedRoute>
              <Audiences />
            </ProtectedRoute>
          }
        />
        <Route
          path="/audiences/s/:segmentId"
          element={
            <ProtectedRoute>
              <Audiences />
            </ProtectedRoute>
          }
        />
        {/* A person or company record at full width */}
        <Route
          path="/audiences/p/:id"
          element={
            <ProtectedRoute>
              <RecordPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/audiences/c/:id"
          element={
            <ProtectedRoute>
              <RecordPage />
            </ProtectedRoute>
          }
        />
        <Route path="/gtm" element={<ProtectedRoute><GTM /></ProtectedRoute>} />
        {/* Tables - Clay-style data tables with AI search */}
        <Route
          path="/tables"
          element={
            <ProtectedRoute>
              <TablesHome />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tables/new/signal"
          element={
            <ProtectedRoute>
              <SignalSetup />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tables/new/library"
          element={
            <ProtectedRoute>
              <LibrarySignalTableNew />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tables/new/agent"
          element={
            <ProtectedRoute>
              <SignalAgentTableNew />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tables/new/:kind"
          element={
            <ProtectedRoute>
              <TableFind />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tables/:id"
          element={
            <ProtectedRoute>
              <TableDetail />
            </ProtectedRoute>
          }
        />
        {/* AI agents - saved, reusable research agents used as table columns */}
        <Route
          path="/ai-agents"
          element={
            <ProtectedRoute>
              <AgentsHome />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ai-agents/:id"
          element={
            <ProtectedRoute>
              <AgentBuilder />
            </ProtectedRoute>
          }
        />
        {/* Automations - one list for campaigns, email sequences and workflows.
            Each kind keeps its own editor route; the old list routes land here. */}
        <Route
          path="/automations"
          element={
            <ProtectedRoute>
              <Automations />
            </ProtectedRoute>
          }
        />
        {/* Workflows - trigger + steps, one run per record (the editor; the list is /automations) */}
        <Route path="/workflows" element={<KeepQueryRedirect to="/automations" set={{ kind: "workflow" }} />} />
        <Route
          path="/workflows/:id"
          element={
            <ProtectedRoute>
              <WorkflowEditor />
            </ProtectedRoute>
          }
        />
        {/* The old People page and person pages now live in Audiences */}
        <Route path="/people" element={<Navigate to="/audiences" replace />} />
        <Route path="/people/:id" element={<PersonIdRedirect />} />
        {/* CRM Companies — canonical accounts entity */}
        <Route
          path="/crm/companies"
          element={
            <ProtectedRoute>
              <CompaniesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/crm/companies/:id"
          element={
            <ProtectedRoute>
              <CompanyDetailPage />
            </ProtectedRoute>
          }
        />
        {/* CRM Deals — pipeline board + report */}
        <Route
          path="/deals"
          element={
            <ProtectedRoute>
              <DealsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/deals/report"
          element={
            <ProtectedRoute>
              <DealsReportPage />
            </ProtectedRoute>
          }
        />
        <Route path="/contacts" element={<Navigate to="/audiences" replace />} />
        <Route path="/contacts/:id" element={<PersonIdRedirect />} />
        {/* Lists are segments in Audiences */}
        <Route path="/leads/lists" element={<Navigate to="/audiences" replace />} />
        <Route
          path="/leads/lists/:id"
          element={
            <ProtectedRoute>
              <LeadListDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/leads/import"
          element={
            <ProtectedRoute>
              <LeadImport />
            </ProtectedRoute>
          }
        />
        {/* Messaging Routes */}
        <Route
          path="/inbox"
          element={
            <ProtectedRoute>
              <Inbox />
            </ProtectedRoute>
          }
        />
        {/* The old CRM sequences had no runner; automations replaced them */}
        <Route path="/sequences" element={<Navigate to="/automations" replace />} />
        <Route path="/sequences/:id" element={<Navigate to="/automations" replace />} />
        <Route
          path="/rules"
          element={
            <ProtectedRoute>
              <Rules />
            </ProtectedRoute>
          }
        />
        {/* Redirect old handoff routes to Settings > Lead Delivery */}
        <Route
          path="/rules/handoff/*"
          element={<Navigate to="/settings?tab=lead-delivery" replace />}
        />
        <Route
          path="/rules/:id"
          element={
            <ProtectedRoute>
              <RuleDetail />
            </ProtectedRoute>
          }
        />
        {/* Senders (LinkedIn & social accounts) live in Settings > Sending */}
        <Route path="/senders" element={<SettingsTabRedirect tab="senders" />} />
        <Route path="/accounts" element={<SettingsTabRedirect tab="senders" />} />
        <Route path="/network" element={<Navigate to="/audiences" replace />} />
        {/* The legacy outreach dashboard mixed incompatible LinkedIn and email
            analytics. Keep old bookmarks useful by landing on the operational
            automation list instead. */}
        <Route
          path="/outreach"
          element={<Navigate to="/automations" replace />}
        />
        {/* Enrichment Queue */}
        <Route
          path="/enrichment-queue"
          element={
            <ProtectedRoute>
              <EnrichmentQueue />
            </ProtectedRoute>
          }
        />
        {/* Campaigns (multi-channel outreach): the list is /automations */}
        <Route path="/campaigns" element={<KeepQueryRedirect to="/automations" />} />
        {/* Legacy dashboard URL */}
        <Route
          path="/campaigns/dashboard"
          element={<Navigate to="/automations" replace />}
        />
        <Route
          path="/campaigns/new"
          element={
            <ProtectedRoute>
              <CampaignBuilder />
            </ProtectedRoute>
          }
        />
        <Route
          path="/campaigns/:id"
          element={
            <ProtectedRoute>
              <CampaignDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/campaigns/:id/edit"
          element={
            <ProtectedRoute>
              <CampaignBuilder />
            </ProtectedRoute>
          }
        />
        {/* List Building Engine */}
        <Route
          path="/list-building"
          element={
            <ProtectedRoute>
              <ListBuildingJobsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/list-building/cache"
          element={
            <ProtectedRoute>
              <ListBuildingCachePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/list-building/proxies"
          element={
            <ProtectedRoute>
              <ListBuildingProxiesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/list-building/:jobId"
          element={
            <ProtectedRoute>
              <ListBuildingJobDetailPage />
            </ProtectedRoute>
          }
        />
        {/* Signals live in Tables: each signal fills a table, set up and edited there.
            Old signal links open the signal's table. */}
        <Route path="/signals/dashboard" element={<Navigate to="/tables" replace />} />
        <Route path="/signals/new" element={<Navigate to="/tables/new/signal" replace />} />
        <Route
          path="/signals/public-records"
          element={
            <ProtectedRoute>
              <PublicRecordsPage />
            </ProtectedRoute>
          }
        />
        <Route path="/signals/:subscriptionId/edit" element={<ProtectedRoute><SignalRedirect /></ProtectedRoute>} />
        <Route path="/signals/:subscriptionId" element={<ProtectedRoute><SignalRedirect /></ProtectedRoute>} />
        <Route path="/discovery" element={<Navigate to="/tables" replace />} />
        <Route path="/discovery/:subscriptionId" element={<ProtectedRoute><SignalRedirect /></ProtectedRoute>} />
        <Route path="/discovery-legacy/*" element={<Navigate to="/tables" replace />} />
        {/* Team and Profile redirect to Settings tabs */}
        <Route path="/team" element={<Navigate to="/settings?tab=team" replace />} />
        <Route path="/profile" element={<Navigate to="/settings?tab=account" replace />} />
        {/* Client Management (available to all - page handles "Become an Agency" flow) */}
        <Route
          path="/clients"
          element={
            <ProtectedRoute>
              <ClientsManagement />
            </ProtectedRoute>
          }
        />
        <Route
          path="/clients/:id"
          element={
            <ProtectedRoute requiredRole="agency">
              <ClientDetail />
            </ProtectedRoute>
          }
        />
        {/* Analytics */}
        <Route
          path="/analytics"
          element={
            <ProtectedRoute>
              <Analytics />
            </ProtectedRoute>
          }
        />
        {/* Email Engine */}
        {/* Mailbox list lives in Settings > Sending; detail pages stay here */}
        <Route path="/email/mailboxes" element={<SettingsTabRedirect tab="mailboxes" />} />
        <Route
          path="/email/mailboxes/:id"
          element={
            <ProtectedRoute>
              <EmailMailboxDetail />
            </ProtectedRoute>
          }
        />
        {/* Email sequences: the list is /automations */}
        <Route path="/email/sequences" element={<KeepQueryRedirect to="/automations" set={{ kind: "sequence" }} />} />
        <Route
          path="/email/sequences/:id"
          element={
            <ProtectedRoute>
              <EmailSequenceBuilder />
            </ProtectedRoute>
          }
        />
        <Route
          path="/email/analytics"
          element={
            <ProtectedRoute>
              <EmailAnalytics />
            </ProtectedRoute>
          }
        />
        {/* Microsoft 365 Tenants (self-serve ordering via Pax8 + Stripe) */}
        <Route
          path="/setup"
          element={
            <ProtectedRoute>
              <Setup />
            </ProtectedRoute>
          }
        />
        <Route
          path="/m365-tenants"
          element={
            <ProtectedRoute>
              <M365Tenants />
            </ProtectedRoute>
          }
        />
        <Route
          path="/m365-tenants/success"
          element={
            <ProtectedRoute>
              <M365TenantSuccess />
            </ProtectedRoute>
          }
        />
        <Route
          path="/m365-tenants/cancelled"
          element={
            <ProtectedRoute>
              <M365TenantCancelled />
            </ProtectedRoute>
          }
        />
        {/* Admin Dashboard (Super Admin Only) */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute requiredRole="super_admin">
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/organizations/:id"
          element={
            <ProtectedRoute requiredRole="super_admin">
              <AdminOrganizationDetail />
            </ProtectedRoute>
          }
        />
        {/* Invitation Accept (Public but needs auth context for post-accept) */}
        <Route path="/invite/:token" element={<InvitationAccept />} />
        {/* Integration Success (Public - user may not be logged in during OAuth flow) */}
        <Route path="/integration-success" element={<IntegrationSuccess />} />
        {/* Design System Stylesheet Reference */}
        <Route
          path="/stylesheet"
          element={
            <ProtectedRoute>
              <Stylesheet />
            </ProtectedRoute>
          }
        />
        {/* Catch-all for auth routes */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </AuthProvider>
  );
}

interface AppProps {
  /** Swapped for StaticRouter by the build-time prerender (src/entry-prerender.tsx). */
  Router?: ElementType;
  routerProps?: Record<string, unknown>;
  client?: QueryClient;
}

const App = ({ Router = BrowserRouter, routerProps, client = queryClient }: AppProps) => (
  <QueryClientProvider client={client}>
    <BrandingProvider>
      <TooltipProvider>
        <DynamicMetadata />
        {/* Both toasters are live: ~13 files (the whole auth surface included)
            call the shadcn `toast()` from @/hooks/use-toast, which renders
            nothing unless this <Toaster /> is mounted. */}
        <Toaster />
        <Sonner />
        <Router {...routerProps}>
          {/* Clears a leaked Radix `body{pointer-events:none}` lock on every
              route change, so an overlay that unmounted during navigation can't
              leave the next page unclickable. */}
          <RouteChangePointerUnlock />
          {/* Sends password-recovery / invite links to the right form no matter
              which route Supabase dropped them on. */}
          <RecoveryLinkRedirect />
          {/* Head tags for static routes that don't call useSEO (src/lib/pageMeta.ts) */}
          <RouteSEO />
          <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
          <Routes>
            {/* Fully public routes - NO auth context needed */}
            {/* IndexWithRecoveryCheck handles redirect if user arrived via recovery link */}
            <Route path="/" element={<IndexWithRecoveryCheck />} />
            <Route path="/join" element={<Navigate to="/auth" replace />} />
            {/* Legal pages */}
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/support" element={<Support />} />
            {/* Email unsubscribe confirmation (redirected from edge function) */}
            <Route path="/unsubscribe" element={<Unsubscribe />} />
            {/* Community-only: invites a GitHub user to the org (link shared privately) */}
            <Route path="/access-cedric-github" element={<GithubAccess />} />
            {/* Unipile hosted-auth popup result (redirected from the auth callbacks) */}
            <Route path="/connect/complete" element={<ConnectComplete />} />
            {/* Zernio hosted sign-in result (redirect_url set by zernio-connect) */}
            <Route path="/connect/zernio" element={<ZernioConnectComplete />} />

            {/* Keyboard-navigated slide presentations (own the full viewport, noindex) */}
            <Route path="/slides/:slug" element={<SlidePresentation />} />

            {/* All other routes go through AuthProvider */}
            <Route path="/*" element={<AuthRoutes />} />
          </Routes>
          </Suspense>
        </Router>
      </TooltipProvider>
    </BrandingProvider>
  </QueryClientProvider>
);

export default App;
