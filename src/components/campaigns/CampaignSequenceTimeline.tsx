import { Fragment, useMemo, useState } from "react";
import {
  ArrowDownRight,
  Clock,
  CornerDownLeft,
  Flag,
  Play,
  Sparkles,
  Workflow,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  NODE_TYPE_CONFIGS,
  getNodeSourceHandles,
  type SequenceNode,
  type SequenceEdge,
  type SequenceNodeType,
} from "@/lib/sequence-utils";
import {
  branchLabel,
  branchTone,
  computeArrivalMinutes,
  dayNumber,
  isBranching,
  nodeChannelLabel,
  nodeIcon,
  nodeLabel,
  plainMessage,
  stepContent,
  stepTone,
} from "@/components/campaigns/sequence-preview-model";

const VARIABLE_PATTERN = /(\{\{\s*[^{}]+?\s*\}\})/g;

/** Message text with {{variables}} rendered as small chips. */
function MessageText({ text }: { text: string }) {
  const parts = text.split(VARIABLE_PATTERN);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <span
            key={index}
            className="mx-0.5 inline-flex items-center rounded-md border border-violet-500/20 bg-violet-500/10 px-1.5 py-px align-baseline font-mono text-[10.5px] font-medium leading-4 text-violet-700 dark:text-violet-300"
          >
            {part.replace(/^\{\{\s*|\s*\}\}$/g, "")}
          </span>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}

const stepAnchor = (id: string) => `sequence-step-${id}`;

interface CampaignSequenceTimelineProps {
  nodes: SequenceNode[];
  orderedSteps: SequenceNode[];
  routingEdges: SequenceEdge[];
  reachable: Set<string>;
  onOpenInFlow: (id: string) => void;
}

export function CampaignSequenceTimeline({
  nodes,
  orderedSteps,
  routingEdges,
  reachable,
  onOpenInFlow,
}: CampaignSequenceTimelineProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const hasStart = nodes.some((node) => node.type === "start");

  const arrival = useMemo(
    () => computeArrivalMinutes(nodes, routingEdges),
    [nodes, routingEdges],
  );

  // Numbered "Step N" labels go to the steps a person reads as steps: not the
  // start, waits or ends, which render as rail markers instead.
  const stepNumbers = useMemo(() => {
    const numbers = new Map<string, number>();
    let next = 1;
    for (const node of orderedSteps) {
      if (node.type === "start" || node.type === "end" || node.type === "delay")
        continue;
      numbers.set(node.id, next++);
    }
    return numbers;
  }, [orderedSteps]);

  const incomingBranch = useMemo(() => {
    const result = new Map<string, { from: SequenceNode; handle: string }>();
    for (const edge of routingEdges) {
      if (result.has(edge.target)) continue;
      const from = nodes.find((node) => node.id === edge.source);
      if (!from || !isBranching(from)) continue;
      result.set(edge.target, {
        from,
        handle: edge.sourceHandle || "default",
      });
    }
    return result;
  }, [nodes, routingEdges]);

  const jumpTo = (id: string) => {
    // A wait step has no card; land on the step it leads to instead.
    const target = nodes.find((node) => node.id === id);
    const landing =
      target?.type === "delay"
        ? routingEdges.find((edge) => edge.source === id)?.target || id
        : id;
    document
      .getElementById(stepAnchor(landing))
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlighted(landing);
    window.setTimeout(
      () => setHighlighted((current) => (current === landing ? null : current)),
      1600,
    );
  };

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const targetName = (id?: string) => {
    const target = nodes.find((node) => node.id === id);
    if (!target) return null;
    if (target.type === "end") return "End of sequence";
    if (target.type === "delay") {
      const after = routingEdges.find((edge) => edge.source === target.id);
      const next = nodes.find((node) => node.id === after?.target);
      const wait = stepContent(target).summary;
      return next && stepNumbers.has(next.id)
        ? `${wait}, then Step ${stepNumbers.get(next.id)}`
        : wait;
    }
    const number = stepNumbers.get(target.id);
    return number ? `Step ${number}: ${nodeLabel(target)}` : nodeLabel(target);
  };

  return (
    <ol className="relative mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <span
        aria-hidden
        className="absolute bottom-10 left-[33px] top-10 w-px bg-gradient-to-b from-emerald-500/40 via-border to-border sm:left-[41px]"
      />
      {!hasStart && (
        <li className="relative mb-4 flex gap-3 sm:gap-4">
          <span className="z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground shadow-sm">
            <Play className="h-4 w-4" />
          </span>
          <p className="pt-2 text-sm text-muted-foreground">
            This sequence has no start step. Open the editor to add one.
          </p>
        </li>
      )}
      {orderedSteps.map((node) => {
        const disconnected = hasStart && !reachable.has(node.id);
        const minutes = arrival.get(node.id);
        const day = minutes === undefined ? null : dayNumber(minutes);

        if (node.type === "start") {
          return (
            <li key={node.id} className="relative mb-5 flex items-center gap-3 sm:gap-4">
              <span className="z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm ring-4 ring-card">
                <Play className="h-4 w-4 fill-current" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">Contact enters the campaign</p>
                <p className="text-xs text-muted-foreground">Day 1</p>
              </div>
            </li>
          );
        }

        if (node.type === "delay") {
          return (
            <li key={node.id} className="relative mb-5 flex items-center gap-3 sm:gap-4">
              <span className="z-10 flex h-9 w-9 shrink-0 items-center justify-center">
                <span className="flex h-6 w-6 items-center justify-center rounded-full border bg-card text-slate-500 shadow-sm ring-4 ring-card dark:text-slate-400">
                  <Clock className="h-3 w-3" />
                </span>
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border border-dashed bg-muted/40 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground",
                  disconnected && "opacity-60",
                )}
              >
                {stepContent(node).summary}
              </span>
            </li>
          );
        }

        if (node.type === "end") {
          return (
            <li
              key={node.id}
              id={stepAnchor(node.id)}
              className="relative mb-5 flex items-center gap-3 sm:gap-4"
            >
              <span className="z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border bg-muted text-muted-foreground shadow-sm ring-4 ring-card">
                <Flag className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-muted-foreground">
                  Sequence ends
                </p>
                {incomingBranch.get(node.id) && (
                  <p className="text-[11px] text-muted-foreground">
                    For contacts on the{" "}
                    {branchLabel(incomingBranch.get(node.id)!.handle)} path
                  </p>
                )}
              </div>
            </li>
          );
        }

        const config = NODE_TYPE_CONFIGS[node.type as SequenceNodeType];
        const Icon = nodeIcon(node);
        const tone = stepTone(node);
        const content = stepContent(node);
        const branching = isBranching(node);
        const isOpen = expanded.has(node.id);
        const message = content.content ? plainMessage(content.content) : "";
        const longMessage = message.length > 220 || message.split("\n").length > 4;
        const branch = incomingBranch.get(node.id);
        const jumpTarget =
          node.type === "goTo"
            ? (node.data as { targetNodeId?: string } | null)?.targetNodeId ||
              routingEdges.find((edge) => edge.source === node.id)?.target
            : undefined;

        return (
          <li
            key={node.id}
            id={stepAnchor(node.id)}
            className="relative mb-5 flex gap-3 sm:gap-4"
          >
            <span
              className={cn(
                "z-10 mt-3 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-4 ring-card",
                tone.tile,
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
            <article
              className={cn(
                "min-w-0 flex-1 overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow",
                disconnected && "border-dashed opacity-80",
                highlighted === node.id && "ring-2 ring-violet-500/40",
              )}
            >
              <div className={cn("h-1 bg-gradient-to-r", tone.accent)} />
              <div className="p-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  {stepNumbers.has(node.id) && (
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Step {stepNumbers.get(node.id)}
                    </span>
                  )}
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium",
                      tone.chip,
                    )}
                  >
                    {nodeChannelLabel(node)}
                  </span>
                  {branch && (
                    <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      <span
                        className={cn("h-1.5 w-1.5 rounded-full", branchTone(branch.handle))}
                      />
                      If {branchLabel(branch.handle).toLowerCase()}
                    </span>
                  )}
                  {day !== null && (
                    <span className="ml-auto rounded-full border bg-muted/50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                      Day {day}
                    </span>
                  )}
                </div>

                <h3 className="mt-2 break-words text-sm font-semibold leading-snug">
                  {nodeLabel(node)}
                </h3>

                {content.subject && (
                  <p className="mt-2 break-words text-xs">
                    <span className="text-muted-foreground">Subject </span>
                    <span className="font-medium">
                      <MessageText text={content.subject} />
                    </span>
                  </p>
                )}

                {message ? (
                  <div className="mt-3 rounded-lg border bg-muted/30 p-3">
                    {content.isPrompt && (
                      <p className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 dark:text-violet-400">
                        <Sparkles className="h-3 w-3" />
                        AI writes this from your instructions
                      </p>
                    )}
                    <p
                      className={cn(
                        "whitespace-pre-line break-words text-[13px] leading-6 text-foreground/85",
                        !isOpen && "line-clamp-3",
                      )}
                    >
                      <MessageText text={message} />
                    </p>
                    {longMessage && (
                      <button
                        type="button"
                        onClick={() => toggle(node.id)}
                        className="mt-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        {isOpen ? "Show less" : "Show full message"}
                      </button>
                    )}
                  </div>
                ) : (
                  <p
                    className={cn(
                      "mt-1.5 break-words text-xs leading-5 text-muted-foreground",
                      content.missingConfiguration &&
                        "text-amber-600 dark:text-amber-400",
                    )}
                  >
                    {content.summary}
                  </p>
                )}

                {branching && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {getNodeSourceHandles(node).map((handle) => {
                      const route = routingEdges.find(
                        (edge) =>
                          edge.source === node.id &&
                          (edge.sourceHandle || "default") === handle,
                      );
                      const name = targetName(route?.target);
                      return (
                        <div
                          key={handle}
                          className="min-w-0 rounded-lg border bg-background/60 px-3 py-2"
                        >
                          <p className="flex items-center gap-1.5 text-xs font-medium">
                            <span
                              className={cn("h-2 w-2 shrink-0 rounded-full", branchTone(handle))}
                            />
                            {branchLabel(handle)}
                          </p>
                          {name ? (
                            <button
                              type="button"
                              onClick={() => route && jumpTo(route.target)}
                              className="mt-1 inline-flex max-w-full items-center gap-1 text-left text-xs text-muted-foreground hover:text-foreground"
                            >
                              <ArrowDownRight className="h-3 w-3 shrink-0" />
                              <span className="truncate">{name}</span>
                            </button>
                          ) : (
                            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                              No next step, contact leaves here
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {node.type === "goTo" && (
                  <div className="mt-3">
                    {targetName(jumpTarget) ? (
                      <button
                        type="button"
                        onClick={() => jumpTarget && jumpTo(jumpTarget)}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                      >
                        <CornerDownLeft className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          Goes back to {targetName(jumpTarget)}
                        </span>
                      </button>
                    ) : (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        Choose a target step in the editor.
                      </p>
                    )}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {(content.variantCount || 0) > 1 && (
                    <span className="rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {content.variantCount} variants
                    </span>
                  )}
                  {content.missingConfiguration && (
                    <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Needs setup
                    </span>
                  )}
                  {disconnected && (
                    <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Not connected to the start
                    </span>
                  )}
                  {config?.category === "condition" && !branching && (
                    <span className="text-[11px] text-muted-foreground">
                      Condition
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenInFlow(node.id)}
                    className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                  >
                    <Workflow className="h-3 w-3" />
                    View in flow map
                  </button>
                </div>
              </div>
            </article>
          </li>
        );
      })}
    </ol>
  );
}
