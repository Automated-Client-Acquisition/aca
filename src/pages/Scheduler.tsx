import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Filter,
  Keyboard,
  LayoutGrid,
  List,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCcw,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { HubNav } from "@/components/hub/HubNav";
import { PageHeader } from "@/components/PageHeader";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { UpgradePrompt } from "@/components/UpgradePrompt";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { useAutopilots } from "@/hooks/useAutopilots";
import {
  useApprovePosts,
  useAutopilotHealth,
  useDeletePosts,
  usePublishingAccounts,
  useReschedulePost,
  useRetryPosts,
  useSchedulerAttention,
  useSchedulerPosts,
} from "@/hooks/useScheduler";
import { projectPosts } from "@/lib/autopilot-schedule";
import { buildInsights, isSocialPlatform, normPlatform, ruleFor, type Insight, type Media, type SchedulerPost } from "@/lib/scheduler";
import { WeekView, type Projection } from "@/components/scheduler/WeekView";
import { MonthView } from "@/components/scheduler/MonthView";
import { ListView, type ListTab } from "@/components/scheduler/ListView";
import { PostComposer, type ComposerPrefill } from "@/components/scheduler/PostComposer";
import { MediaLightbox } from "@/components/scheduler/MediaLightbox";
import { BriefingPanel } from "@/components/scheduler/BriefingPanel";
import { PostCardGhost } from "@/components/scheduler/PostCard";
import { PlatformGlyph } from "@/components/scheduler/PlatformGlyph";
import { ConnectAccountMenu } from "@/components/scheduler/ConnectAccountMenu";

type View = "week" | "month" | "list";

const BRIEFING_KEY = "scheduler.briefing";

function readBriefingPref(): boolean {
  try {
    return localStorage.getItem(BRIEFING_KEY) !== "0";
  } catch {
    return true;
  }
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

export default function Scheduler() {
  const navigate = useNavigate();
  const { hasFeature, showUpgradePrompts } = useFeatureAccess();
  const canPublish = hasFeature("publishing");
  const [params, setParams] = useSearchParams();

  const view = (["week", "month", "list"].includes(params.get("view") ?? "") ? params.get("view") : "week") as View;
  const anchor = useMemo(() => {
    const d = params.get("d");
    const parsed = d ? parseISO(d) : new Date();
    return Number.isFinite(parsed.getTime()) ? parsed : new Date();
  }, [params]);
  const setView = (v: View) => setParams((p) => { p.set("view", v); return p; }, { replace: true });
  const setAnchor = (d: Date) => setParams((p) => { p.set("d", format(d, "yyyy-MM-dd")); return p; }, { replace: true });

  // ---- Range -------------------------------------------------------------
  const [now] = useState(() => new Date());
  const { rangeStart, rangeEnd, days, rangeLabel } = useMemo(() => {
    if (view === "month") {
      const start = startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
      const end = endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 });
      const list: Date[] = [];
      for (let d = start; d <= end; d = addDays(d, 1)) list.push(d);
      return { rangeStart: start, rangeEnd: end, days: list, rangeLabel: format(anchor, "MMMM yyyy") };
    }
    if (view === "list") {
      const start = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -14);
      return { rangeStart: start, rangeEnd: addDays(start, 60), days: [], rangeLabel: "Last 2 weeks and next 45 days" };
    }
    const start = startOfWeek(anchor, { weekStartsOn: 1 });
    const end = endOfWeek(anchor, { weekStartsOn: 1 });
    const list = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const label = isSameMonth(start, end) ? `${format(start, "d")} – ${format(end, "d MMM yyyy")}` : `${format(start, "d MMM")} – ${format(end, "d MMM yyyy")}`;
    return { rangeStart: start, rangeEnd: end, days: list, rangeLabel: label };
  }, [view, anchor, now]);

  const step = (dir: 1 | -1) => setAnchor(view === "month" ? addMonths(anchor, dir) : addWeeks(anchor, dir));

  // ---- Data --------------------------------------------------------------
  // What can be picked: a GHL copy of an account also connected through Zernio or natively (LinkedIn) is
  // left out, or a post to "all accounts" would go out twice. Posts already on a
  // GHL copy still show and edit (accountsById keeps every account).
  const { all: allAccounts, offered, replacedBy, isLoading: accountsLoading } = usePublishingAccounts();
  const accounts = useMemo(() => offered.filter((a) => isSocialPlatform(a.platform)), [offered]);
  const accountsById = useMemo(() => new Map(allAccounts.map((a) => [a.id, a])), [allAccounts]);
  const { data: rangePosts = [], isLoading, isFetching, refetch } = useSchedulerPosts(rangeStart, rangeEnd);
  const [horizon] = useState(() => [new Date(Date.now() - 3600_000), addDays(new Date(), 16)] as const);
  const { data: horizonPosts = [] } = useSchedulerPosts(horizon[0], horizon[1]);
  const { data: attention } = useSchedulerAttention();
  const { data: autopilots = [] } = useAutopilots();
  // Only pipeline autopilots can stall on ideas or approval: a slot autopilot opens
  // its slots regardless (without an idea if the pool is empty), and the briefing
  // tracks its open and skipped slots instead.
  const activeAutopilots = useMemo(
    () => autopilots.filter((a) => a.status === "active" && a.engine !== "slots").map((a) => ({ id: a.id, name: a.name })),
    [autopilots],
  );
  const { data: stalled = [] } = useAutopilotHealth(activeAutopilots);
  const stalledById = useMemo(
    () => new Map(stalled.map((s) => [s.id, s.reason === "no_ideas" ? "Out of ideas" : "Approval failing"])),
    [stalled],
  );

  const [platformFilter, setPlatformFilter] = useState<string[] | null>(null);
  const connectedPlatforms = useMemo(() => [...new Set(accounts.map((a) => normPlatform(a.platform)))], [accounts]);
  const filterPlatforms = useMemo(
    () => [...new Set([...connectedPlatforms, ...rangePosts.flatMap((p) => p.platforms)])].filter(Boolean),
    [connectedPlatforms, rangePosts],
  );
  const posts = useMemo(
    () => (platformFilter ? rangePosts.filter((p) => p.platforms.some((pl) => platformFilter.includes(pl))) : rangePosts),
    [rangePosts, platformFilter],
  );
  const heatPlatforms = platformFilter ?? connectedPlatforms;

  // Upcoming autopilot runs, so the calendar shows everything that will go out.
  const projections = useMemo<Projection[]>(() => {
    if (view === "list") return [];
    const from = new Date(Math.max(Date.now() + 2 * 3600_000, rangeStart.getTime()));
    if (from > rangeEnd) return [];
    const out: Projection[] = [];
    for (const ap of autopilots) {
      if (ap.status !== "active") continue;
      const platforms = [...new Set((ap.destinations ?? []).filter((d) => d.enabled !== false).map((d) => normPlatform(d.platform)))];
      if (!platforms.length) continue;
      if (platformFilter && !platforms.some((p) => platformFilter.includes(p))) continue;
      let slots: Array<{ at: Date }> = [];
      try {
        slots = projectPosts(ap as never, rangeEnd, from, 60);
      } catch {
        slots = [];
      }
      for (const s of slots) {
        const queued = rangePosts.some((p) => p.rows.some((r) => r.autopilot_id === ap.id) && Math.abs(p.at.getTime() - s.at.getTime()) < 3 * 3600_000);
        if (!queued) out.push({ key: `${ap.id}:${s.at.toISOString()}`, autopilotId: ap.id, name: ap.name, at: s.at, platforms, stalled: stalledById.get(ap.id) });
      }
    }
    return out.slice(0, 300);
  }, [autopilots, rangeStart, rangeEnd, rangePosts, view, platformFilter, stalledById]);

  const busy = useMemo(
    () => [...horizonPosts, ...(attention?.drafts ?? [])].flatMap((p) => p.rows.map((r) => ({ account_id: r.account_id, at: new Date(r.scheduled_for) }))),
    [horizonPosts, attention],
  );

  const insights = useMemo(
    () =>
      buildInsights({
        posts: rangePosts,
        rangeStart: view === "list" ? now : rangeStart,
        rangeEnd: view === "list" ? addDays(now, 7) : rangeEnd,
        accountCount: accountsLoading ? 1 : accounts.length,
        failedRecent: attention?.failed ?? [],
        draftsAhead: attention?.drafts ?? [],
        projections,
        stalled,
        openSlots: horizonPosts.filter((p) => p.status === "open"),
        skippedRecent: attention?.skipped ?? [],
        accountName: (id) => accountsById.get(id)?.name,
      }),
    [rangePosts, rangeStart, rangeEnd, accounts.length, accountsLoading, attention, view, now, projections, stalled, horizonPosts, accountsById],
  );

  // ---- Mutations ---------------------------------------------------------
  const reschedule = useReschedulePost();
  const approve = useApprovePosts();
  const retry = useRetryPosts();
  const remove = useDeletePosts();

  // ---- Composer & Visual Lightbox (history-backed so Browser Back returns to Calendar) ----
  const [composer, setComposer] = useState<{ open: boolean; post: SchedulerPost | null; at: Date | null; prefill: ComposerPrefill | null }>({
    open: false,
    post: null,
    at: null,
    prefill: null,
  });
  const composerPushedRef = useRef(false);
  const openComposer = useCallback(
    (opts: { post?: SchedulerPost; at?: Date; prefill?: ComposerPrefill; pushHistory?: boolean } = {}) => {
      const shouldPush = opts.pushHistory !== false && !composerPushedRef.current;
      if (shouldPush) {
        composerPushedRef.current = true;
        setParams(
          (p) => {
            p.set("open", opts.post ? opts.post.key : "new");
            return p;
          },
          { replace: false },
        );
      } else if (composerPushedRef.current) {
        setParams(
          (p) => {
            p.set("open", opts.post ? opts.post.key : "new");
            return p;
          },
          { replace: true },
        );
      }
      setComposer({ open: true, post: opts.post ?? null, at: opts.at ?? null, prefill: opts.prefill ?? null });
    },
    [setParams],
  );
  const closeComposer = useCallback(() => {
    setComposer((c) => ({ ...c, open: false }));
    if (composerPushedRef.current) {
      composerPushedRef.current = false;
      navigate(-1);
    } else if (params.has("open")) {
      setParams((p) => { p.delete("open"); return p; }, { replace: true });
    }
  }, [navigate, params, setParams]);

  const [lightboxMedia, setLightboxMedia] = useState<Media | null>(null);
  const lightboxPushedRef = useRef(false);
  const openMedia = useCallback(
    (post: SchedulerPost) => {
      if (post.media.images.length > 0 || post.media.video) {
        if (!lightboxPushedRef.current) {
          lightboxPushedRef.current = true;
          setParams(
            (p) => {
              p.set("visual", post.key);
              return p;
            },
            { replace: false },
          );
        }
        setLightboxMedia(post.media);
      }
    },
    [setParams],
  );
  const closeMedia = useCallback(() => {
    setLightboxMedia(null);
    if (lightboxPushedRef.current) {
      lightboxPushedRef.current = false;
      navigate(-1);
    } else if (params.has("visual")) {
      setParams((p) => { p.delete("visual"); return p; }, { replace: true });
    }
  }, [navigate, params, setParams]);

  // Close composer / lightbox when the user hits Browser Back (param transitions from set -> cleared).
  const openParam = params.get("open");
  const visualParam = params.get("visual");
  const prevOpenParam = useRef(openParam);
  const prevVisualParam = useRef(visualParam);
  useEffect(() => {
    const had = prevOpenParam.current;
    prevOpenParam.current = openParam;
    if (had && !openParam && composer.open && composerPushedRef.current) {
      composerPushedRef.current = false;
      setComposer((c) => ({ ...c, open: false }));
    }
  }, [openParam, composer.open]);
  useEffect(() => {
    const had = prevVisualParam.current;
    prevVisualParam.current = visualParam;
    if (had && !visualParam && lightboxMedia && lightboxPushedRef.current) {
      lightboxPushedRef.current = false;
      setLightboxMedia(null);
    }
  }, [visualParam, lightboxMedia]);

  // Strip orphaned ?open / ?visual params if returning from a subpage (e.g. /jobs/:id).
  useEffect(() => {
    if ((params.has("open") && !composer.open) || (params.has("visual") && !lightboxMedia)) {
      setParams(
        (p) => {
          if (!composer.open) p.delete("open");
          if (!lightboxMedia) p.delete("visual");
          return p;
        },
        { replace: true },
      );
    }
    // Only on initial mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (params.get("compose") !== "1" || !canPublish) return;
    openComposer({ pushHistory: false });
    setParams((current) => { current.delete("compose"); return current; }, { replace: true });
  }, [canPublish, openComposer, params, setParams]);
  // A published post's stats keep updating while it's open: show the latest copy of it.
  const composerPost = useMemo(() => {
    const opened = composer.post;
    if (opened?.status !== "published") return opened;
    return rangePosts.find((p) => p.key === opened.key) ?? opened;
  }, [composer.post, rangePosts]);

  const [listTab, setListTab] = useState<ListTab>("upcoming");

  const onInsightAction = (insight: Insight) => {
    const kind = insight.action?.kind;
    if (kind === "review_failed") {
      setListTab("failed");
      setView("list");
    } else if (kind === "approve_drafts") {
      setListTab("approval");
      setView("list");
    } else if (kind === "connect") {
      navigate("/settings?tab=integrations");
    } else if (kind === "open_ideas") {
      navigate("/strategy/ideas");
    }
  };

  // ---- Drag and drop -----------------------------------------------------
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const [dragging, setDragging] = useState<SchedulerPost | null>(null);
  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current?.post as SchedulerPost) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const post = e.active.data.current?.post as SchedulerPost | undefined;
    const target = e.over?.data.current as { at: Date; granularity: "hour" | "day" } | undefined;
    if (!post || !target) return;
    const at =
      target.granularity === "hour"
        ? new Date(target.at.getFullYear(), target.at.getMonth(), target.at.getDate(), target.at.getHours(), post.at.getMinutes())
        : new Date(target.at.getFullYear(), target.at.getMonth(), target.at.getDate(), post.at.getHours(), post.at.getMinutes());
    if (at.getTime() === post.at.getTime()) return;
    if (at.getTime() < Date.now() + 60_000) {
      toast.error("That time has already passed.");
      return;
    }
    const from = post.at;
    reschedule.mutate(
      { post, at },
      {
        onSuccess: () =>
          toast.success(`Moved to ${format(at, "EEE d MMM, HH:mm")}`, {
            action: { label: "Undo", onClick: () => reschedule.mutate({ post: { ...post, at }, at: from }) },
          }),
      },
    );
  };

  // ---- Keyboard shortcuts ------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (composer.open || lightboxMedia || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "c") { e.preventDefault(); openComposer(); }
      else if (k === "t") setAnchor(new Date());
      else if (k === "arrowleft" && view !== "list") step(-1);
      else if (k === "arrowright" && view !== "list") step(1);
      else if (k === "w") setView("week");
      else if (k === "m") setView("month");
      else if (k === "l") setView("list");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---- Briefing ----------------------------------------------------------
  const [briefing, setBriefing] = useState(readBriefingPref);
  const toggleBriefing = () => {
    setBriefing((b) => {
      try { localStorage.setItem(BRIEFING_KEY, b ? "0" : "1"); } catch { /* private mode */ }
      return !b;
    });
  };

  // ---- List view data ----------------------------------------------------
  const lists = useMemo<Record<ListTab, SchedulerPost[]>>(() => {
    const t = Date.now() - 3600_000;
    return {
      upcoming: posts.filter((p) => (p.status === "pending" || p.status === "publishing") && p.at.getTime() >= t),
      approval: (attention?.drafts ?? []).filter((p) => !platformFilter || p.platforms.some((pl) => platformFilter.includes(pl))),
      published: posts.filter((p) => p.status === "published"),
      failed: (attention?.failed ?? []).filter((p) => !platformFilter || p.platforms.some((pl) => platformFilter.includes(pl))),
    };
  }, [posts, attention, platformFilter]);

  // ---- Gating ------------------------------------------------------------
  const header = (
    <div className="ml-auto">
      <UserProfileMenu />
    </div>
  );
  if (!canPublish) {
    return (
      <AppLayout header={header}>
        <div className="mx-auto max-w-md p-8 pt-16">
          {showUpgradePrompts ? <UpgradePrompt feature="publishing" variant="card" /> : <p className="text-center text-muted-foreground">This feature is not available for your organization.</p>}
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout header={header}>
      <div className="flex-1 px-4 py-6 md:px-8">
        <div className="mx-auto flex max-w-[1680px] flex-col gap-4">
          {/* Title */}
          <PageHeader
            concept="calendar"
            title="Calendar"
            description="Every post across your channels, by you and your posting plans, on one calendar."
            actions={<>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label="Keyboard shortcuts">
                    <Keyboard className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs leading-relaxed">
                  <div><b>C</b> new post</div>
                  <div><b>←</b> <b>→</b> move · <b>T</b> today</div>
                  <div><b>W</b> week · <b>M</b> month · <b>L</b> list</div>
                  <div><b>⌘ Enter</b> schedule from the composer</div>
                </TooltipContent>
              </Tooltip>
              <ConnectAccountMenu />
            </>}
          />

          <HubNav />

          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            {view !== "list" && (
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" onClick={() => setAnchor(new Date())}>Today</Button>
                <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => step(-1)} aria-label="Previous">
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => step(1)} aria-label="Next">
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
            <h2 className="text-lg font-semibold tabular-nums">{rangeLabel}</h2>
            {isFetching && !isLoading && <RefreshCcw className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
            <span className="hidden text-xs text-muted-foreground md:inline">{Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ")}</span>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              {view === "week" && (
                <span className="hidden items-center gap-3 text-[11px] text-muted-foreground lg:flex">
                  <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border bg-card" />Scheduled</span>
                  <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-amber-500/70 bg-amber-50" />Needs approval</span>
                  <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-dashed border-muted-foreground/40" />To be written</span>
                </span>
              )}
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className={cn("gap-1.5", platformFilter && "border-foreground/60")}>
                    <Filter className="h-3.5 w-3.5" />
                    {platformFilter ? `${platformFilter.length} channel${platformFilter.length === 1 ? "" : "s"}` : "All channels"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 p-2">
                  {filterPlatforms.length === 0 && <p className="px-2 py-2 text-sm text-muted-foreground">No channels yet.</p>}
                  {filterPlatforms.map((p) => {
                    const on = !platformFilter || platformFilter.includes(p);
                    return (
                      <label key={p} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                        <Checkbox
                          checked={on}
                          onCheckedChange={() => {
                            const current = platformFilter ?? filterPlatforms;
                            const next = on ? current.filter((x) => x !== p) : [...current, p];
                            setPlatformFilter(next.length === filterPlatforms.length || next.length === 0 ? null : next);
                          }}
                        />
                        <PlatformGlyph platform={p} />
                        {ruleFor(p).label}
                      </label>
                    );
                  })}
                </PopoverContent>
              </Popover>
              <div className="flex rounded-lg border p-0.5">
                {([
                  ["week", CalendarDays, "Week"],
                  ["month", LayoutGrid, "Month"],
                  ["list", List, "List"],
                ] as const).map(([v, Icon, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setView(v)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm transition-colors",
                      view === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                    )}
                    aria-pressed={view === v}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
              <Button variant="ghost" size="icon" className="hidden h-9 w-9 xl:inline-flex" onClick={toggleBriefing} aria-label={briefing ? "Hide briefing" : "Show briefing"}>
                {briefing ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          {/* Main */}
          <div className={cn("grid gap-4", briefing && "xl:grid-cols-[minmax(0,1fr)_300px]")}>
            <div className="h-[max(560px,calc(100vh-330px))] min-w-0">
              {isLoading ? (
                <div className="grid h-full place-items-center rounded-xl border bg-card">
                  <RefreshCcw className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (
                <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
                  {view === "week" && (
                    <WeekView
                      days={days}
                      posts={posts}
                      projections={projections}
                      heatPlatforms={heatPlatforms}
                      showHeat={!!dragging}
                      onOpen={(post) => openComposer({ post })}
                      onOpenMedia={openMedia}
                      onCreate={(at) => openComposer({ at })}
                      onOpenAutopilot={(id) => navigate(`/autopilots/${id}`)}
                      selectedKey={composer.open ? composer.post?.key : null}
                    />
                  )}
                  {view === "month" && (
                    <MonthView
                      month={anchor}
                      days={days}
                      posts={posts}
                      projections={projections}
                      onOpen={(post) => openComposer({ post })}
                      onCreateOnDay={(day) => {
                        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0);
                        openComposer({ at: at > new Date() ? at : undefined });
                      }}
                      onShowDay={(day) => {
                        setAnchor(day);
                        setView("week");
                      }}
                      selectedKey={composer.open ? composer.post?.key : null}
                    />
                  )}
                  {view === "list" && (
                    <ListView
                      tab={listTab}
                      onTabChange={setListTab}
                      lists={lists}
                      accountsById={accountsById}
                      onOpen={(post) => openComposer({ post })}
                      onOpenMedia={openMedia}
                      onCreate={() => openComposer()}
                      onApprove={(ps) => approve.mutate(ps)}
                      onRetry={(ps) => retry.mutate(ps)}
                      onDelete={(ps) => remove.mutate(ps)}
                      busy={approve.isPending || retry.isPending || remove.isPending}
                    />
                  )}
                  <DragOverlay dropAnimation={null}>{dragging ? <PostCardGhost post={dragging} /> : null}</DragOverlay>
                </DndContext>
              )}
            </div>
            {briefing && (
              <div className="hidden h-[max(560px,calc(100vh-330px))] xl:block">
                <BriefingPanel
                  periodLabel={view === "list" ? "Last 2 weeks and next 45 days" : view === "month" ? format(anchor, "MMMM") : "This week"}
                  posts={posts}
                  insights={insights}
                  onInsightAction={onInsightAction}
                  onOpen={(post) => openComposer({ post })}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <PostComposer
        open={composer.open}
        onOpenChange={(open) => {
          if (!open) closeComposer();
        }}
        post={composerPost}
        initialAt={composer.at}
        prefill={composer.prefill}
        accounts={accounts}
        knownAccounts={allAccounts}
        replacedBy={replacedBy}
        busy={busy}
        onDuplicate={(prefill) => openComposer({ prefill })}
      />

      <MediaLightbox
        open={!!lightboxMedia}
        onOpenChange={(open) => {
          if (!open) closeMedia();
        }}
        media={lightboxMedia}
      />

    </AppLayout>
  );
}
