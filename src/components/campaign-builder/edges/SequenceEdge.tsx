import { memo, useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  getStraightPath,
  getBezierPath,
  useStore,
  type EdgeProps,
  type Edge,
} from "@xyflow/react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  BranchOutcomeBadge,
  type BranchOutcomeTone,
} from "@/components/campaign-builder/nodes/BranchOutcomeBadge";
import { useSequenceCanvasActions } from "@/components/campaign-builder/SequenceCanvasContext";
import { BRANCH_BUS_OFFSET } from "@/lib/auto-layout";

export interface SequenceEdgeData {
  onDeleteEdge?: (edgeId: string) => void;
  isGoTo?: boolean;
  outcomeTone?: BranchOutcomeTone;
}

function SequenceEdgeComponent({
  id,
  source,
  sourceHandleId,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  label,
  selected,
  style,
  markerEnd,
  data,
}: EdgeProps<Edge<SequenceEdgeData & Record<string, unknown>>>) {
  // Branch outcomes are labelled just under their handle, where an unwired
  // outcome shows its own label and "+". Route the horizontal run below that
  // band so lines never cross another outcome's label, and label each handle
  // once even when several steps hang off it.
  const isBranch = !!label && !data?.isGoTo;
  const firstOnHandle = useStore(store => store.edges.find(edge =>
    edge.source === source && (edge.sourceHandle || "default") === (sourceHandleId || "default"))?.id);
  const gap = targetY - sourceY;
  const busY = isBranch && gap > BRANCH_BUS_OFFSET + 16
    ? sourceY + BRANCH_BUS_OFFSET
    : (sourceY + targetY) / 2;
  const [edgePath, midX, midY] = data?.isGoTo
    ? getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
      })
    : Math.abs(sourceX - targetX) < 0.5
      ? getStraightPath({ sourceX, sourceY, targetX, targetY })
      : getSmoothStepPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        offset: 0,
        borderRadius: 18,
        centerY: busY,
      });
  // Branch label sits on the drop from the handle (same spot as the unwired
  // badge); its insert/remove controls sit on the drop into the target.
  const labelPos = isBranch ? { x: sourceX, y: sourceY + 22 } : { x: midX, y: midY };
  const controlPos = isBranch ? { x: targetX, y: (busY + targetY) / 2 } : labelPos;

  const actions = useSequenceCanvasActions();
  // Insert stays out of the way until the pointer is on the link, like the homepage mockup.
  const [hovered, setHovered] = useState(false);
  const showLabel = !!label && (!isBranch || firstOnHandle === id);
  const removeLabel = typeof label === "string" ? `Remove ${label} connection` : "Remove connection";
  const canInsert = !!actions?.openInsertOnEdge && !data?.isGoTo;

  return (
    <>
      <g onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          ...style,
          strokeWidth: 1.5,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          stroke: selected ? "hsl(var(--primary))" : "hsl(var(--muted-foreground) / 0.45)",
          ...(data?.isGoTo ? { strokeDasharray: "4 5" } : {}),
        }}
        // Steps read top to bottom, so only Go To back-links need an arrow.
        markerEnd={data?.isGoTo ? markerEnd : undefined}
      />
      </g>
      <EdgeLabelRenderer>
        {showLabel && (
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelPos.x}px,${labelPos.y}px)`,
              pointerEvents: "none",
            }}
            className="flex items-center gap-1"
          >
            <BranchOutcomeBadge label={label} tone={data?.outcomeTone || "neutral"} selected={selected} />
            {!isBranch && (
              <span className="absolute left-full ml-1 flex items-center gap-1">
            {canInsert && (
              <button
                type="button"
                aria-label="Insert a step here"
                title="Insert a step here"
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                className={cn(
                  "nodrag nopan pointer-events-auto flex h-5 w-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm transition-[transform,color,border-color,opacity] hover:scale-110 hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:opacity-100",
                  hovered || selected ? "opacity-100" : "opacity-0",
                )}
                onClick={event => {
                  event.stopPropagation();
                  const rect = event.currentTarget.getBoundingClientRect();
                  actions!.openInsertOnEdge!(id, { x: rect.right + 6, y: rect.top });
                }}
              >
                <Plus className="h-3 w-3" />
              </button>
            )}
            {selected && data?.onDeleteEdge && (
              <button
                type="button"
                aria-label={removeLabel}
                title={removeLabel}
                className="nodrag nopan pointer-events-auto flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                onClick={event => { event.stopPropagation(); data.onDeleteEdge!(id); }}
              >
                <X className="h-3 w-3" />
              </button>
            )}
              </span>
            )}
          </div>
        )}
        {(isBranch || !showLabel) && (canInsert || (selected && data?.onDeleteEdge)) && (
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${controlPos.x}px,${controlPos.y}px)`,
              pointerEvents: "none",
            }}
            className="flex items-center gap-1"
          >
            {canInsert && (
              <button
                type="button"
                aria-label="Insert a step here"
                title="Insert a step here"
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                className={cn(
                  "nodrag nopan pointer-events-auto flex h-5 w-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm transition-[transform,color,border-color,opacity] hover:scale-110 hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:opacity-100",
                  hovered || selected ? "opacity-100" : "opacity-0",
                )}
                onClick={event => {
                  event.stopPropagation();
                  const rect = event.currentTarget.getBoundingClientRect();
                  actions!.openInsertOnEdge!(id, { x: rect.right + 6, y: rect.top });
                }}
              >
                <Plus className="h-3 w-3" />
              </button>
            )}
            {selected && data?.onDeleteEdge && (
              <button
                type="button"
                aria-label={removeLabel}
                title={removeLabel}
                className="nodrag nopan pointer-events-auto flex h-5 w-5 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
                onClick={event => { event.stopPropagation(); data.onDeleteEdge!(id); }}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}

export const SequenceEdge = memo(SequenceEdgeComponent);
