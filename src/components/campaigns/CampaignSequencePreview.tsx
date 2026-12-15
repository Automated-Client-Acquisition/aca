import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
  useNodesInitialized,
  useReactFlow,
  type NodeProps,
  type Node,
  type Edge,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowUpRight,
  CalendarDays,
  GitBranch,
  ListOrdered,
  Pencil,
  Split,
  Workflow,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { computeAutoLayout } from "@/lib/auto-layout";
import {
  NODE_TYPE_CONFIGS,
  getNodeSourceHandles,
  type SequenceNode,
  type SequenceEdge,
  type SequenceNodeType,
} from "@/lib/sequence-utils";
import {
  branchLabel,
  channelName,
  channelTone,
  computeArrivalMinutes,
  dayNumber,
  effectivePreviewEdges,
  nodeChannelLabel,
  nodeIcon,
  nodeLabel,
  stepContent,
  stepTone,
} from "@/components/campaigns/sequence-preview-model";
import { CampaignSequenceTimeline } from "@/components/campaigns/CampaignSequenceTimeline";

type PreviewNode = Node<
  {
    sequenceNode: SequenceNode;
    sourceHandles: string[];
    targetHandles: (string | null)[];
    disconnected: boolean;
  },
  "preview"
>;

const PreviewStep = memo(function PreviewStep({
  data,
  selected,
}: NodeProps<PreviewNode>) {
  const node = data.sequenceNode;
  const Icon = nodeIcon(node);
  const tone = stepTone(node);
  const content = stepContent(node);
  return (
    <div
      className={cn(
        "w-[260px] overflow-hidden rounded-xl border bg-card p-4 text-card-foreground shadow-sm transition-colors",
        selected
          ? "border-violet-500 ring-2 ring-violet-500/15"
          : "border-border",
        data.disconnected && "border-dashed",
      )}
    >
      {data.targetHandles.map((handle) => (
        <Handle
          key={handle || "target"}
          id={handle || undefined}
          type="target"
          position={Position.Top}
          isConnectable={false}
          className="!h-2 !w-2 !border-background !bg-slate-400"
        />
      ))}
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
            tone.tile,
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold leading-5 break-words">
            {nodeLabel(node)}
          </p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {nodeChannelLabel(node)}
          </p>
        </div>
      </div>
      <p className="mt-3 line-clamp-2 text-[11px] leading-5 text-muted-foreground">
        {content.summary}
      </p>
      {data.disconnected && (
        <p className="mt-2 text-[10px] font-medium text-amber-600 dark:text-amber-400">
          Not connected to the start
        </p>
      )}
      {data.sourceHandles.map((handle, index) => (
        <Handle
          key={handle}
          id={handle}
          type="source"
          position={Position.Bottom}
          isConnectable={false}
          style={{
            left: `${((index + 1) / (data.sourceHandles.length + 1)) * 100}%`,
          }}
          className="!h-2 !w-2 !border-background !bg-slate-400"
        />
      ))}
    </div>
  );
});

const nodeTypes = { preview: PreviewStep };
const EMPTY_NODES: SequenceNode[] = [];
const EMPTY_EDGES: SequenceEdge[] = [];
const INITIAL_FIT_OPTIONS = { padding: 0.15, maxZoom: 0.85 };

function PreviewViewportReady({
  onReady,
}: {
  onReady: (ready: boolean) => void;
}) {
  const nodesInitialized = useNodesInitialized();
  const { viewportInitialized } = useReactFlow<PreviewNode, Edge>();
  useEffect(() => {
    onReady(nodesInitialized && viewportInitialized);
  }, [nodesInitialized, viewportInitialized, onReady]);
  return null;
}


interface CampaignSequencePreviewProps {
  nodes: SequenceNode[];
  edges: SequenceEdge[];
  onEdit?: () => void;
}

export function CampaignSequencePreview({
  nodes: rawNodes,
  edges: rawEdges,
  onEdit,
}: CampaignSequencePreviewProps) {
  const nodes = rawNodes || EMPTY_NODES;
  const edges = rawEdges || EMPTY_EDGES;
  const flowRef = useRef<ReactFlowInstance<PreviewNode, Edge> | null>(null);
  const [graphReady, setGraphReady] = useState(false);
  const [view, setView] = useState<"timeline" | "flow">("timeline");
  const [measurements, setMeasurements] = useState<Record<string, { width: number; height: number }>>({});
  const [selectedId, setSelectedId] = useState<string | null>(
    () =>
      nodes.find(
        (node) =>
          NODE_TYPE_CONFIGS[node.type as SequenceNodeType]?.category ===
          "action",
      )?.id ||
      nodes[0]?.id ||
      null,
  );
  const routingEdges = useMemo(
    () => effectivePreviewEdges(nodes, edges),
    [nodes, edges],
  );
  const orderedSteps = useMemo(() => {
    const visited = new Set<string>();
    const ordered: SequenceNode[] = [];
    const visit = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);
      const node = nodes.find((step) => step.id === id);
      if (!node) return;
      ordered.push(node);
      routingEdges
        .filter((edge) => edge.source === id)
        .forEach((edge) => visit(edge.target));
    };
    const start = nodes.find((node) => node.type === "start");
    if (start) visit(start.id);
    nodes.forEach((node) => visit(node.id));
    return ordered;
  }, [nodes, routingEdges]);
  const { previewNodes, previewEdges } = useMemo(() => {
    const positions = computeAutoLayout(nodes, routingEdges);
    const reachable = new Set<string>();
    const visit = (id: string) => {
      if (reachable.has(id)) return;
      reachable.add(id);
      routingEdges
        .filter((edge) => edge.source === id)
        .forEach((edge) => visit(edge.target));
    };
    const start = nodes.find((node) => node.type === "start");
    if (start) visit(start.id);
    const previewNodes: PreviewNode[] = nodes.map((node, index) => {
      const config = NODE_TYPE_CONFIGS[node.type as SequenceNodeType];
      const position = positions.get(node.id) ||
        node.position || { x: 0, y: index * 170 };
      const outgoingHandles = routingEdges
        .filter((edge) => edge.source === node.id)
        .map((edge) => edge.sourceHandle || "default");
      const targetHandles = [
        ...new Set(
          routingEdges
            .filter((edge) => edge.target === node.id)
            .map((edge) => edge.targetHandle || null),
        ),
      ];
      return {
        id: node.id,
        type: "preview",
        position: { x: position.x * 1.4, y: position.y * 1.6 },
        measured: measurements[node.id],
        data: {
          sequenceNode: node,
          sourceHandles: [
            ...new Set([...getNodeSourceHandles(node), ...outgoingHandles]),
          ],
          targetHandles: targetHandles.length
            ? targetHandles
            : config?.handles.target
              ? [null]
              : [],
          disconnected: !!start && !reachable.has(node.id),
        },
        selected: node.id === selectedId,
      };
    });
    const previewEdges: Edge[] = routingEdges.map((edge) => ({
      ...edge,
      type:
        nodes.find((node) => node.id === edge.source)?.type === "goTo"
          ? "default"
          : "smoothstep",
      sourceHandle: edge.sourceHandle || "default",
      label:
        edge.label ||
        (getNodeSourceHandles(nodes.find((node) => node.id === edge.source) ?? {}).length > 1
          ? branchLabel(edge.sourceHandle)
          : undefined),
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color: "#94a3b8",
        width: 16,
        height: 16,
      },
      style: {
        stroke: "#94a3b8",
        strokeWidth: 1.5,
        ...(nodes.find((node) => node.id === edge.source)?.type === "goTo"
          ? { strokeDasharray: "5 4" }
          : {}),
      },
      labelStyle: { fill: "#64748b", fontSize: 11, fontWeight: 500 },
      labelBgStyle: { fill: "#f8fafc" },
      labelBgPadding: [8, 5],
      labelBgBorderRadius: 5,
    }));
    return { previewNodes, previewEdges };
  }, [nodes, routingEdges, selectedId, measurements]);
  const inspectStep = (id: string) => {
    if (!graphReady) return;
    setSelectedId(id);
    // Fit the graph's live measured node, rather than a recomputed prop position
    // with guessed dimensions. This also waits for React Flow's node internals
    // after selection/refetch updates, keeping the selected step inside the pane.
    void flowRef.current?.fitView({
      nodes: [{ id }],
      minZoom: 0.85,
      maxZoom: 0.85,
      padding: 0.2,
      duration: 0,
    });
  };
  const selected =
    nodes.find((node) => node.id === selectedId) ||
    nodes.find(
      (node) =>
        NODE_TYPE_CONFIGS[node.type as SequenceNodeType]?.category === "action",
    ) ||
    nodes[0];
  const content = selected ? stepContent(selected) : null;
  const selectedConfig = selected
    ? NODE_TYPE_CONFIGS[selected.type as SequenceNodeType]
    : null;
  const actionCount = nodes.filter(
    (node) =>
      NODE_TYPE_CONFIGS[node.type as SequenceNodeType]?.category === "action",
  ).length;

  const reachable = useMemo(() => {
    const seen = new Set<string>();
    const visit = (id: string) => {
      if (seen.has(id)) return;
      seen.add(id);
      routingEdges
        .filter((edge) => edge.source === id)
        .forEach((edge) => visit(edge.target));
    };
    const start = nodes.find((node) => node.type === "start");
    if (start) visit(start.id);
    return seen;
  }, [nodes, routingEdges]);
  const conditionCount = nodes.filter(
    (node) => getNodeSourceHandles(node).length > 1,
  ).length;
  const lastDay = useMemo(() => {
    const arrival = computeArrivalMinutes(nodes, routingEdges);
    let last = 0;
    for (const node of nodes) {
      if (NODE_TYPE_CONFIGS[node.type as SequenceNodeType]?.category !== "action")
        continue;
      const minutes = arrival.get(node.id);
      if (minutes !== undefined) last = Math.max(last, minutes);
    }
    return dayNumber(last);
  }, [nodes, routingEdges]);
  const channels = useMemo(() => {
    const used = new Set<string>();
    for (const node of nodes) {
      const config = NODE_TYPE_CONFIGS[node.type as SequenceNodeType];
      if (config?.category === "action" && config.channel !== "any")
        used.add(config.channel);
    }
    return [...used];
  }, [nodes]);
  const switchView = (next: "timeline" | "flow") => {
    // The graph remounts on every visit, so its readiness starts over.
    if (next !== view) setGraphReady(false);
    setView(next);
  };
  const openInFlow = (id: string) => {
    setSelectedId(id);
    switchView("flow");
  };
  const stats = [
    {
      label: "Steps",
      value: String(actionCount),
      icon: ListOrdered,
      tile: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    },
    {
      label: "Last touch",
      value: actionCount ? `Day ${lastDay}` : "None",
      icon: CalendarDays,
      tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
    {
      label: "Branches",
      value: String(conditionCount),
      icon: Split,
      tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    },
  ];

  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="h-1 bg-gradient-to-r from-blue-500/70 via-violet-500/70 to-amber-500/70" />
      <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-5 sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
            <Workflow className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Campaign sequence</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              What each contact receives, in order, and when.
            </p>
          </div>
        </div>
        {onEdit && nodes.length > 0 && (
          <Button variant="cta" size="sm" onClick={onEdit}>
            <Pencil className="mr-2 h-3.5 w-3.5" />
            Edit sequence
          </Button>
        )}
      </div>
      {nodes.length > 0 && (
        <div className="mt-5 grid grid-cols-3 gap-2 px-4 sm:gap-3 sm:px-6">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="flex min-w-0 items-center gap-2.5 rounded-xl border bg-background/60 p-2.5 sm:p-3"
            >
              <span
                className={cn(
                  "hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:flex",
                  stat.tile,
                )}
              >
                <stat.icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                  {stat.label}
                </p>
                <p className="truncate text-sm font-semibold tabular-nums sm:text-base">
                  {stat.value}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
      {nodes.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-b px-4 pb-4 sm:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {channels.length > 0 && (
              <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                Channels
              </span>
            )}
            {channels.map((channel) => {
              const tone = channelTone(channel);
              return (
                <span
                  key={channel}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                    tone.chip,
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", tone.dot)} />
                  {channelName(channel)}
                </span>
              );
            })}
          </div>
          <div
            role="tablist"
            aria-label="Sequence view"
            className="inline-flex rounded-lg border bg-muted/50 p-0.5"
          >
            {(
              [
                { id: "timeline", label: "Timeline", icon: ListOrdered },
                { id: "flow", label: "Flow map", icon: GitBranch },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={view === option.id}
                onClick={() => switchView(option.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors",
                  view === option.id
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <option.icon className="h-3.5 w-3.5" />
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}
      {nodes.length > 0 && view === "flow" && (
        <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-6">
          <label
            htmlFor="campaign-preview-step"
            className="text-xs font-medium text-muted-foreground"
          >
            Inspect step
          </label>
          <Select
            value={selected?.id}
            onValueChange={inspectStep}
            disabled={!graphReady}
          >
            <SelectTrigger
              id="campaign-preview-step"
              className="w-full sm:w-[320px]"
            >
              <SelectValue placeholder="Choose a step" />
            </SelectTrigger>
            <SelectContent>
              {orderedSteps.map((node, index) => (
                <SelectItem key={node.id} value={node.id}>
                  {index + 1}. {nodeLabel(node)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-[11px] text-muted-foreground">
            {graphReady
              ? `${nodes.length} steps. Jump straight to any step.`
              : "Preparing sequence..."}
          </span>
        </div>
      )}
      {nodes.length === 0 ? (
        <div className="p-4 sm:p-6">
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <GitBranch className="h-5 w-5" />
            </span>
            <div>
              <p className="font-medium">Build your first step</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Add an action and choose how contacts move through the campaign.
              </p>
            </div>
            {onEdit && (
              <Button variant="cta" onClick={onEdit}>
                <Pencil className="mr-2 h-3.5 w-3.5" />
                Build sequence
              </Button>
            )}
          </div>
        </div>
      ) : view === "timeline" ? (
        <div className="bg-muted/20">
          <CampaignSequenceTimeline
            nodes={nodes}
            orderedSteps={orderedSteps}
            routingEdges={routingEdges}
            reachable={reachable}
            onOpenInFlow={openInFlow}
          />
        </div>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_300px]">
          <div
            className="relative h-[460px] min-w-0 bg-muted/20 sm:h-[560px]"
            role="region"
            aria-label="Read-only campaign sequence graph"
          >
            <ReactFlow
              nodes={previewNodes}
              edges={previewEdges}
              nodeTypes={nodeTypes}
              onInit={(instance) => {
                flowRef.current = instance;
              }}
              fitView
              fitViewOptions={INITIAL_FIT_OPTIONS}
              onNodesChange={(changes) => {
                // Even a read-only controlled graph must retain measurements.
                // Otherwise selecting a node recreates it without bounds, so
                // readiness and node-specific viewport fitting cannot settle.
                setMeasurements((current) => {
                  let next = current;
                  for (const change of changes) {
                    if (change.type !== "dimensions" || !change.dimensions) continue;
                    const previous = current[change.id];
                    if (previous?.width === change.dimensions.width && previous?.height === change.dimensions.height) continue;
                    if (next === current) next = { ...current };
                    next[change.id] = change.dimensions;
                  }
                  return next;
                });
              }}
              onNodeClick={(_, node) => setSelectedId(node.id)}
              onSelectionChange={({ nodes: selectedNodes }) => {
                if (selectedNodes[0]) setSelectedId(selectedNodes[0].id);
              }}
              minZoom={0.06}
              maxZoom={1.5}
              nodesDraggable={false}
              nodesConnectable={false}
              edgesReconnectable={false}
              deleteKeyCode={null}
              panOnScroll={false}
              zoomOnScroll={false}
              preventScrolling={false}
              panOnDrag
              proOptions={{ hideAttribution: true }}
            >
              <PreviewViewportReady onReady={setGraphReady} />
              <Background gap={22} size={1} color="#cbd5e1" />
              <Controls
                showInteractive={false}
                className="!border-border !shadow-sm [&>button]:!border-border [&>button]:!bg-card [&>button]:!text-foreground [&>button:hover]:!bg-muted"
              />
            </ReactFlow>
          </div>
          <aside
            className="min-w-0 border-t bg-card p-5 lg:border-l lg:border-t-0"
            aria-label="Selected sequence step"
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
              Step details
            </p>
            <h3 className="mt-3 break-words text-sm font-semibold">
              {selected && nodeLabel(selected)}
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              <Badge variant="secondary" className="text-[10px] capitalize">
                {selectedConfig?.channel === "any"
                  ? selectedConfig.category
                  : selectedConfig?.channel || "Step"}
              </Badge>
              {content?.isPrompt && (
                <Badge variant="outline" className="text-[10px]">
                  AI prompt
                </Badge>
              )}
              {(content?.variantCount || 0) > 1 && (
                <Badge variant="outline" className="text-[10px]">
                  {content?.variantCount} variants
                </Badge>
              )}
              {content?.missingConfiguration && (
                <Badge
                  variant="outline"
                  className="text-[10px] text-amber-600 dark:text-amber-400"
                >
                  Needs configuration
                </Badge>
              )}
            </div>
            {content?.subject && (
              <div className="mt-5">
                <p className="text-xs font-medium text-muted-foreground">
                  Subject
                </p>
                <p className="mt-2 break-words text-sm">{content.subject}</p>
              </div>
            )}
            <div className="mt-5">
              <p className="text-xs font-medium text-muted-foreground">
                {content?.content
                  ? content.isPrompt
                    ? "Personalization instructions"
                    : "Message preview"
                  : "Behavior"}
              </p>
              <div className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-xs leading-6">
                {content?.content
                  ? content.content.replace(/<[^>]*>/g, " ")
                  : content?.summary}
              </div>
            </div>
            {selected && getNodeSourceHandles(selected).length > 1 && (
              <div className="mt-5 space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  Outcome routes
                </p>
                {getNodeSourceHandles(selected).map((handle) => {
                  const route = routingEdges.find(
                    (edge) =>
                      edge.source === selected.id &&
                      (edge.sourceHandle || "default") === handle,
                  );
                  const target = nodes.find(
                    (node) => node.id === route?.target,
                  );
                  return (
                    <div key={handle} className="rounded-lg border px-3 py-2">
                      <p className="text-xs font-medium">
                        {branchLabel(handle)}
                      </p>
                      {target ? (
                        <button
                          type="button"
                          onClick={() => inspectStep(target.id)}
                          className="mt-1 inline-flex max-w-full items-center gap-1 text-xs text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <span className="truncate">{nodeLabel(target)}</span>
                          <ArrowUpRight className="h-3 w-3 shrink-0" />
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
            {selected?.type === "goTo" && (
              <div className="mt-5">
                <p className="text-xs font-medium text-muted-foreground">
                  Jump destination
                </p>
                {(() => {
                  const targetId =
                    (selected.data as { targetNodeId?: string } | null)
                      ?.targetNodeId ||
                    routingEdges.find((edge) => edge.source === selected.id)
                      ?.target;
                  const target = nodes.find((node) => node.id === targetId);
                  return target ? (
                    <button
                      type="button"
                      onClick={() => inspectStep(target.id)}
                      className="mt-2 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {nodeLabel(target)}
                      <ArrowUpRight className="h-3 w-3 shrink-0" />
                    </button>
                  ) : (
                    <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                      Choose a target step in the editor.
                    </p>
                  );
                })()}
              </div>
            )}
            <p className="mt-5 text-[11px] leading-5 text-muted-foreground">
              Drag the graph to explore branches. Use the zoom controls or step
              selector to inspect longer sequences.
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}
