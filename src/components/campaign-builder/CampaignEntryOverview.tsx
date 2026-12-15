import { Link } from "react-router-dom";
import {
  ArrowRight,
  Plus,
  Settings2,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { signalTypeMeta } from "@/components/signals/trigger-meta";
import { ENTRY_META } from "@/components/campaign-builder/entry-trigger-meta";
import {
  ENTRY_CATALOG,
  REPLY_INTENT_OPTIONS,
  SIGNAL_ENTRY_TYPES,
  entryFitText,
  isCommentEntryRule,
  isLegacyScoreGate,
  type CampaignEntryRule,
} from "@/lib/campaign-entry";
import { cn } from "@/lib/utils";

type RuleState = "live" | "waiting" | "paused";

const STATE_STYLE: Record<RuleState, { label: string; pill: string; dot: string; pulse?: boolean }> = {
  live: {
    label: "Live",
    pill: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    dot: "bg-emerald-500",
    pulse: true,
  },
  waiting: {
    label: "Starts at launch",
    pill: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    dot: "bg-amber-500",
  },
  paused: {
    label: "Paused",
    pill: "border-border bg-muted text-muted-foreground",
    dot: "bg-muted-foreground/50",
  },
};

function Chip({
  icon: Icon,
  label,
  tile,
}: {
  icon?: LucideIcon;
  label: string;
  tile?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border bg-background py-1 pl-1 pr-2.5 text-xs font-medium",
        !Icon && "pl-2.5",
      )}
    >
      {Icon && (
        <span className={cn("flex h-5 w-5 items-center justify-center rounded-full", tile ?? "bg-muted text-muted-foreground")}>
          <Icon className="h-3 w-3" />
        </span>
      )}
      {label}
    </span>
  );
}

/** What makes this trigger fire, as chips. */
function RuleSource({ rule }: { rule: CampaignEntryRule }) {
  if (rule.type === "signal") {
    if (!rule.signalTypes.length) {
      const meta = ENTRY_META.signal;
      return <Chip icon={meta.icon} tile={meta.tile} label="Any buying signal" />;
    }
    return (
      <>
        {rule.signalTypes.map((type) => {
          const meta = signalTypeMeta(type);
          const label = SIGNAL_ENTRY_TYPES.find((s) => s.type === type)?.label ?? type;
          return <Chip key={type} icon={meta.icon} tile={meta.tile} label={label} />;
        })}
      </>
    );
  }
  if (rule.type === "reply_intent") {
    return (
      <>
        {(rule.intents ?? []).map((intent) => (
          <Chip key={intent} label={REPLY_INTENT_OPTIONS.find((o) => o.value === intent)?.label ?? intent} />
        ))}
        {rule.sequenceIds?.length ? (
          <Chip label={`${rule.sequenceIds.length} sequence${rule.sequenceIds.length === 1 ? "" : "s"}`} />
        ) : null}
      </>
    );
  }
  if (rule.type === "list_member_added") {
    const n = rule.listIds?.length ?? 0;
    return <Chip label={n ? `${n} lead list${n === 1 ? "" : "s"}` : "No list picked yet"} />;
  }
  if (isCommentEntryRule(rule) && (rule.profileUrls?.length || rule.postIds.length)) {
    return (
      <>
        {rule.profileUrls?.length ? (
          <Chip label={`${rule.profileUrls.length} profile${rule.profileUrls.length === 1 ? "" : "s"} watched`} />
        ) : null}
        {rule.postIds.length ? (
          <Chip label={`${rule.postIds.length} post${rule.postIds.length === 1 ? "" : "s"}`} />
        ) : null}
      </>
    );
  }
  if (rule.keywords.length) {
    return (
      <>
        {rule.keywords.slice(0, 5).map((k) => (
          <Chip key={k} label={`“${k}”`} />
        ))}
        {rule.keywords.length > 5 && <Chip label={`+${rule.keywords.length - 5} more`} />}
      </>
    );
  }
  if (rule.type === "integration_event" && rule.eventName) {
    return <Chip label={rule.eventName} />;
  }
  return <Chip label={ENTRY_CATALOG[rule.type]?.source ?? "Any event"} />;
}

function FlowStep({
  icon: Icon,
  label,
  sub,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  sub: string;
  tone: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border bg-background px-3 py-2">
      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", tone)}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold leading-tight">{label}</p>
        <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{sub}</p>
      </div>
    </div>
  );
}

function TriggerCard({ rule, campaignActive }: { rule: CampaignEntryRule; campaignActive: boolean }) {
  const meta = ENTRY_META[rule.type] ?? ENTRY_META.integration_event;
  const Icon = meta.icon;
  const state: RuleState = !rule.enabled ? "paused" : campaignActive ? "live" : "waiting";
  const style = STATE_STYLE[state];
  const gated = rule.qualification.enabled;
  const legacy = gated && isLegacyScoreGate(rule);
  const fitText = gated && !legacy ? entryFitText(rule) : null;
  const outcome =
    rule.onMatch === "review" ? "Send to review" : rule.onMatch === "accept_and_enroll" ? "Accept & enroll" : "Enroll";

  return (
    <article
      className={cn(
        "relative overflow-hidden rounded-xl border bg-card shadow-sm transition hover:shadow-md",
        state === "paused" && "opacity-70",
      )}
    >
      <div className={cn("h-1 w-full bg-gradient-to-r", meta.accent)} />
      <div className={cn("space-y-4 p-5", meta.glow)}>
        <div className="flex items-start gap-3">
          <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", meta.tile)}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="truncate font-semibold">{rule.name}</h3>
              <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium", style.pill)}>
                <span className="relative flex h-1.5 w-1.5">
                  {style.pulse && <span className={cn("absolute inline-flex h-full w-full animate-ping rounded-full opacity-75", style.dot)} />}
                  <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", style.dot)} />
                </span>
                {style.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{ENTRY_CATALOG[rule.type]?.source}</p>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Starts on</p>
          <div className="flex flex-wrap gap-1.5">
            <RuleSource rule={rule} />
          </div>
        </div>

        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
          <FlowStep icon={Zap} label="Event arrives" sub={ENTRY_CATALOG[rule.type]?.title ?? "Trigger"} tone={meta.tile} />
          <ArrowRight className="mx-auto h-3.5 w-3.5 shrink-0 rotate-90 text-muted-foreground sm:rotate-0" />
          <FlowStep
            icon={gated ? ShieldCheck : ShieldOff}
            label={gated ? (legacy ? `ICP ≥ ${rule.qualification.minScore}` : "AI ICP check") : "No ICP gate"}
            sub={gated ? (rule.onMismatch === "decline" ? "Misfits declined" : "Misfits skipped") : "Everyone passes"}
            tone={gated ? "bg-violet-500/10 text-violet-600 dark:text-violet-400" : "bg-muted text-muted-foreground"}
          />
          <ArrowRight className="mx-auto h-3.5 w-3.5 shrink-0 rotate-90 text-muted-foreground sm:rotate-0" />
          <FlowStep
            icon={UserCheck}
            label={outcome}
            sub={rule.onMatch === "review" ? "You approve each one" : "Joins the sequence"}
            tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
          />
        </div>

        {fitText && (
          <p className="line-clamp-2 rounded-lg border-l-2 border-violet-500/50 bg-background px-3 py-2 text-xs italic text-muted-foreground" title={fitText}>
            {fitText}
          </p>
        )}
      </div>
    </article>
  );
}

export function CampaignEntryOverview({
  campaignId,
  rules,
  campaignActive,
  canEdit,
}: {
  campaignId: string;
  rules: CampaignEntryRule[];
  campaignActive: boolean;
  canEdit: boolean;
}) {
  const liveCount = rules.filter((r) => r.enabled).length;
  const configureHref = `/campaigns/${campaignId}/edit?section=entry`;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/10 text-amber-600 dark:text-amber-400">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Campaign entry</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {rules.length
                ? `${liveCount} of ${rules.length} trigger${rules.length === 1 ? "" : "s"} on. Each qualifies people before they join.`
                : "Let events like buying signals, replies or new connections add people automatically."}
            </p>
          </div>
        </div>
        {canEdit && rules.length > 0 && (
          <Button variant="outline" asChild>
            <Link to={configureHref}>
              <Settings2 className="mr-2 h-4 w-4" /> Configure triggers
            </Link>
          </Button>
        )}
      </div>

      {rules.length === 0 ? (
        <div className="relative overflow-hidden rounded-xl border border-dashed p-10 text-center">
          <div className="mx-auto mb-4 flex w-fit -space-x-2">
            {(["signal", "connection_request", "reply_intent"] as const).map((type) => {
              const m = ENTRY_META[type];
              const I = m.icon;
              return (
                <span key={type} className={cn("flex h-10 w-10 items-center justify-center rounded-full border-2 border-background", m.tile)}>
                  <I className="h-4 w-4" />
                </span>
              );
            })}
          </div>
          <h3 className="font-medium">No triggers yet</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Add a trigger and people join this campaign the moment a buying signal, reply or connection happens.
          </p>
          {canEdit && (
            <Button variant="cta" className="mt-4" asChild>
              <Link to={configureHref}>
                <Plus className="mr-2 h-4 w-4" /> Add a trigger
              </Link>
            </Button>
          )}
        </div>
      ) : (
        <div className={cn("grid gap-4", rules.length > 1 && "xl:grid-cols-2")}>
          {rules.map((rule) => (
            <TriggerCard key={rule.id} rule={rule} campaignActive={campaignActive} />
          ))}
        </div>
      )}
    </section>
  );
}
