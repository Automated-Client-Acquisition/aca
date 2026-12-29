import { useEffect, useMemo, useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { format, isSameDay, isToday } from "date-fns";
import { AlertTriangle, Hourglass, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { multiScore, ruleFor, scoreLabel, type SchedulerPost } from "@/lib/scheduler";
import { PostCard } from "./PostCard";
import { PlatformStack } from "./PlatformGlyph";

export interface Projection {
  key: string;
  autopilotId: string;
  name: string;
  at: Date;
  platforms: string[];
  /** Why this run won't produce a post (the autopilot is stuck). */
  stalled?: string;
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const FIRST_VISIBLE_HOUR = 7;

function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

interface CellProps {
  day: Date;
  hour: number;
  now: Date;
  heat: number;
  /** Tint the best hours (only while a post is being dragged). */
  showHeat: boolean;
  posts: SchedulerPost[];
  projections: Projection[];
  onOpen: (post: SchedulerPost) => void;
  onOpenMedia?: (post: SchedulerPost) => void;
  onCreate: (at: Date) => void;
  onOpenAutopilot: (id: string) => void;
  selectedKey?: string | null;
}

function HourCell({ day, hour, now, heat, showHeat, posts, projections, onOpen, onOpenMedia, onCreate, onOpenAutopilot, selectedKey }: CellProps) {
  const at = useMemo(() => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0), [day, hour]);
  const past = at.getTime() + 3600_000 <= now.getTime();
  const { setNodeRef, isOver } = useDroppable({ id: `slot:${at.toISOString()}`, data: { at, granularity: "hour" }, disabled: past });
  const isNowCell = isSameDay(day, now) && now.getHours() === hour;
  const label = scoreLabel(heat);

  return (
    <div
      ref={setNodeRef}
      role="gridcell"
      onClick={() => !past && onCreate(at)}
      className={cn(
        "group relative min-h-[56px] border-b border-l border-border/60 p-1 transition-colors",
        past ? "bg-muted/35" : "cursor-pointer hover:bg-accent/50",
        showHeat && !past && heat >= 0.85 && "bg-[hsl(var(--status-success)/0.07)]",
        showHeat && !past && heat >= 0.6 && heat < 0.85 && "bg-[hsl(var(--status-success)/0.035)]",
        isOver && "bg-primary/10 ring-2 ring-inset ring-primary/50",
      )}
      title={showHeat && !past && label ? `${label === "Peak time" ? "One of the best times" : "A good time"} this week for your channels` : undefined}
    >
      {isNowCell && (
        <div className="pointer-events-none absolute inset-x-0 z-10" style={{ top: `${(now.getMinutes() / 60) * 100}%` }}>
          <div className="relative h-px bg-primary">
            <span className="absolute -left-1 -top-[3px] h-[7px] w-[7px] rounded-full bg-primary" />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1">
        {posts.map((p) => (
          <PostCard key={p.key} post={p} variant="week" onOpen={onOpen} onOpenMedia={onOpenMedia} selected={selectedKey === p.key} />
        ))}
        {projections.map((pr) => (
          <button
            key={pr.key}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenAutopilot(pr.autopilotId);
            }}
            // Looks like an open slot: it's the same thing, just not opened yet (slots open 3 days ahead).
            className={cn(
              "relative flex w-full min-w-0 flex-col gap-1 overflow-hidden rounded-lg border border-dashed bg-transparent py-1.5 pl-2.5 pr-1.5 text-left transition-all hover:-translate-y-px hover:shadow-md",
              pr.stalled ? "border-[hsl(var(--status-error))]/50" : "border-muted-foreground/30",
            )}
            title={pr.stalled ? `${pr.name}: ${pr.stalled}. This run won't post.` : `${pr.name} posts here. Claude writes it shortly before.`}
          >
            <span className="absolute inset-y-0 left-0 w-1" style={{ background: ruleFor(pr.platforms[0]).color, opacity: 0.25 }} />
            <span className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold tabular-nums">{format(pr.at, "HH:mm")}</span>
              <PlatformStack platforms={pr.platforms} max={3} />
              <span className="ml-auto flex items-center">
                {pr.stalled ? (
                  <AlertTriangle className="h-3 w-3 text-[hsl(var(--status-error))]" aria-label="Won't post" />
                ) : (
                  <Hourglass className="h-3 w-3 text-muted-foreground" aria-label="To be written" />
                )}
              </span>
            </span>
            <span className={cn("line-clamp-2 min-w-0 text-[11.5px] leading-snug", pr.stalled ? "text-[hsl(var(--status-error))]" : "text-muted-foreground")}>
              {pr.stalled ? pr.stalled : pr.name.split(" · ")[0]}
            </span>
          </button>
        ))}
      </div>
      {!past && (posts.length === 0 && projections.length === 0 ? (
        <span className="pointer-events-none absolute inset-0 hidden items-center justify-center text-muted-foreground/70 group-hover:flex">
          <Plus className="h-4 w-4" />
        </span>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCreate(at);
          }}
          aria-label={`Schedule post at ${format(at, "HH:mm")}`}
          title={`Schedule post at ${format(at, "HH:mm")}`}
          className="absolute right-1 top-1 z-10 grid h-5 w-5 place-items-center rounded bg-card/90 text-muted-foreground opacity-0 shadow-sm ring-1 ring-border transition-opacity hover:text-foreground group-hover:opacity-100"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}

interface WeekViewProps {
  days: Date[];
  posts: SchedulerPost[];
  projections: Projection[];
  heatPlatforms: string[];
  /** Tint the best hours; the page turns this on while a post is being dragged. */
  showHeat?: boolean;
  onOpen: (post: SchedulerPost) => void;
  onOpenMedia?: (post: SchedulerPost) => void;
  onCreate: (at: Date) => void;
  onOpenAutopilot: (id: string) => void;
  selectedKey?: string | null;
}

export function WeekView({ days, posts, projections, heatPlatforms, showHeat = false, onOpen, onOpenMedia, onCreate, onOpenAutopilot, selectedKey }: WeekViewProps) {
  const now = useNow();
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstRowRef = useRef<HTMLDivElement>(null);

  // Open on the working day, not midnight.
  useEffect(() => {
    if (scrollRef.current && firstRowRef.current) {
      scrollRef.current.scrollTop = firstRowRef.current.offsetTop - 44;
    }
  }, []);

  // Shade relative to this week's best hours: averaging several channels'
  // peaks flattens the raw score, so an absolute threshold tints almost nothing.
  const maxHeat = useMemo(() => {
    let max = 0;
    for (let d = 0; d < 7; d++) for (const h of HOURS) max = Math.max(max, multiScore(heatPlatforms, d, h));
    return max || 1;
  }, [heatPlatforms]);

  const byCell = useMemo(() => {
    const map = new Map<string, SchedulerPost[]>();
    for (const p of posts) {
      const k = `${format(p.at, "yyyy-MM-dd")}:${p.at.getHours()}`;
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    return map;
  }, [posts]);
  const projByCell = useMemo(() => {
    const map = new Map<string, Projection[]>();
    for (const p of projections) {
      const k = `${format(p.at, "yyyy-MM-dd")}:${p.at.getHours()}`;
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    return map;
  }, [projections]);

  return (
    <div ref={scrollRef} className="relative h-full overflow-auto rounded-xl border bg-card" role="grid" aria-label="Week calendar">
      <div className="grid min-w-[760px] grid-cols-[56px_repeat(7,minmax(0,1fr))]">
        {/* Day header */}
        <div className="sticky top-0 z-20 border-b bg-card/95 backdrop-blur" />
        {days.map((d) => {
          const count = posts.filter((p) => isSameDay(p.at, d)).length;
          const today = isToday(d);
          return (
            <div key={d.toISOString()} className="sticky top-0 z-20 flex items-center justify-between gap-1 border-b border-l bg-card/95 px-2 py-2 backdrop-blur">
              <div className="flex items-baseline gap-1.5">
                <span className={cn("text-xs font-medium uppercase tracking-wide", today ? "text-primary" : "text-muted-foreground")}>{format(d, "EEE")}</span>
                <span
                  className={cn(
                    "grid h-7 min-w-7 place-items-center rounded-full px-1 text-sm font-semibold tabular-nums",
                    today && "bg-primary text-primary-foreground",
                  )}
                >
                  {format(d, "d")}
                </span>
              </div>
              {count > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] font-medium tabular-nums text-muted-foreground">{count}</span>}
            </div>
          );
        })}

        {HOURS.map((h) => (
          <div key={h} className="contents">
            <div
              ref={h === FIRST_VISIBLE_HOUR ? firstRowRef : undefined}
              className="relative border-b border-border/60 pr-2 text-right text-[10.5px] tabular-nums text-muted-foreground"
            >
              <span className="relative -top-2">{h === 0 ? "" : `${String(h).padStart(2, "0")}:00`}</span>
            </div>
            {days.map((d) => {
              const k = `${format(d, "yyyy-MM-dd")}:${h}`;
              return (
                <HourCell
                  key={k}
                  day={d}
                  hour={h}
                  now={now}
                  heat={multiScore(heatPlatforms, d.getDay(), h) / maxHeat}
                  showHeat={showHeat}
                  posts={byCell.get(k) ?? []}
                  projections={projByCell.get(k) ?? []}
                  onOpen={onOpen}
                  onOpenMedia={onOpenMedia}
                  onCreate={onCreate}
                  onOpenAutopilot={onOpenAutopilot}
                  selectedKey={selectedKey}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
