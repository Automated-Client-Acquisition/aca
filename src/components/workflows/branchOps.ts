import { newNodeId, type WfEdge, type WfGraph, type WfNode } from "@/hooks/useWorkflows";
import { isBranchingStep } from "@/components/workflows/steps";

export type WorkflowClipboard = {
  kind: "step" | "branch";
  rootId: string;
  rootLabel: string;
  nodes: WfNode[];
  edges: WfEdge[];
};

const CLIPBOARD_KEY = "aca_workflow_clipboard_v1";

export function readWorkflowClipboard(): WorkflowClipboard | null {
  try {
    const raw = localStorage.getItem(CLIPBOARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkflowClipboard;
    if (!parsed || !Array.isArray(parsed.nodes) || !parsed.nodes.length || !parsed.rootId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeWorkflowClipboard(clip: WorkflowClipboard | null): void {
  try {
    if (!clip) localStorage.removeItem(CLIPBOARD_KEY);
    else localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(clip));
  } catch {
    // ignore storage quota errors
  }
}

/** Collect rootId and every descendant reachable via outgoing edges (excluding trigger). */
export function collectSubtree(graph: WfGraph, rootId: string): Set<string> {
  const triggerIds = new Set(graph.nodes.filter((n) => n.type === "trigger").map((n) => n.id));
  const ids = new Set<string>();
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop()!;
    if (ids.has(cur) || triggerIds.has(cur)) continue;
    ids.add(cur);
    for (const e of graph.edges) {
      if (e.source === cur && !ids.has(e.target) && !triggerIds.has(e.target)) {
        stack.push(e.target);
      }
    }
  }
  return ids;
}

/** Deep-clone a single step or an entire branch rooted at rootId. */
export function copySubgraph(graph: WfGraph, rootId: string, kind: "step" | "branch"): WorkflowClipboard | null {
  const root = graph.nodes.find((n) => n.id === rootId);
  if (!root || root.type === "trigger") return null;
  const ids = kind === "branch" ? collectSubtree(graph, rootId) : new Set([rootId]);
  const nodes: WfNode[] = JSON.parse(JSON.stringify(graph.nodes.filter((n) => ids.has(n.id))));
  const edges: WfEdge[] = kind === "branch"
    ? JSON.parse(JSON.stringify(graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target))))
    : [];
  return { kind: nodes.length > 1 ? "branch" : "step", rootId, rootLabel: root.label, nodes, edges };
}

/** Rewrite {{oldNodeId.field}} and {{oldNodeId}} references inside any string values in config. */
function rewriteConfigRefs(value: unknown, idMap: Map<string, string>): unknown {
  if (typeof value === "string") {
    return value.replace(/\{\{\s*([^.\s}]+)(\.[^}]+)?\s*\}\}/g, (match, head: string, rest?: string) => {
      const mapped = idMap.get(head);
      if (!mapped) return match;
      return `{{${mapped}${rest ?? ""}}}`;
    });
  }
  if (Array.isArray(value)) return value.map((v) => rewriteConfigRefs(v, idMap));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = rewriteConfigRefs(v, idMap);
    return out;
  }
  return value;
}

function edgeMatchesSlot(e: WfEdge, source: string, handle: "yes" | "no" | null): boolean {
  if (e.source !== source) return false;
  if (handle) return e.sourceHandle === handle;
  return true;
}

function collectDownstream(edges: WfEdge[], starts: string[]): Set<string> {
  const below = new Set<string>();
  const walk = (id: string) => {
    for (const e of edges) {
      if (e.source === id && !below.has(e.target)) {
        below.add(e.target);
        walk(e.target);
      }
    }
  };
  for (const s of starts) {
    if (!below.has(s)) {
      below.add(s);
      walk(s);
    }
  }
  return below;
}

function findAttachLeaf(nodes: WfNode[], internalEdges: WfEdge[]): WfNode {
  const hasOut = new Set(internalEdges.map((e) => e.source));
  const leaves = nodes.filter((n) => !hasOut.has(n.id));
  const candidates = leaves.length ? leaves : nodes;
  return [...candidates].sort((a, b) => b.position.y - a.position.y || a.position.x - b.position.x)[0];
}

function subgraphHeight(nodes: WfNode[]): number {
  if (!nodes.length) return 170;
  const ys = nodes.map((n) => n.position.y);
  return Math.max(170, Math.max(...ys) - Math.min(...ys) + 170);
}

/** Paste a copied step or branch onto (targetSource, targetHandle), splicing mid-chain if needed. */
export function pasteSubgraph(
  graph: WfGraph,
  clip: WorkflowClipboard,
  targetSource: string,
  targetHandle: "yes" | "no" | null,
): { graph: WfGraph; rootId: string } | null {
  const src = graph.nodes.find((n) => n.id === targetSource);
  const oldRoot = clip.nodes.find((n) => n.id === clip.rootId) ?? clip.nodes[0];
  if (!src || !oldRoot) return null;

  const idMap = new Map<string, string>();
  for (const n of clip.nodes) idMap.set(n.id, newNodeId());

  const dxTarget = targetHandle === "yes" ? -170 : targetHandle === "no" ? 170 : 0;
  const shiftX = src.position.x + dxTarget - oldRoot.position.x;
  const shiftY = src.position.y + 170 - oldRoot.position.y;

  const newNodes: WfNode[] = clip.nodes.map((n) => ({
    ...JSON.parse(JSON.stringify(n)),
    id: idMap.get(n.id)!,
    config: rewriteConfigRefs(n.config ?? {}, idMap) as Record<string, unknown>,
    position: { x: n.position.x + shiftX, y: n.position.y + shiftY },
  }));
  const newRootId = idMap.get(oldRoot.id)!;

  const internalEdges: WfEdge[] = clip.edges
    .filter((e) => idMap.has(e.source) && idMap.has(e.target))
    .map((e) => {
      const ns = idMap.get(e.source)!;
      const nt = idMap.get(e.target)!;
      return { id: `e_${ns}_${nt}_${e.sourceHandle ?? "x"}`, source: ns, target: nt, sourceHandle: e.sourceHandle ?? null };
    });

  const outgoing = graph.edges.filter((e) => edgeMatchesSlot(e, targetSource, targetHandle));
  const outgoingSet = new Set(outgoing.map((e) => e.id));
  const below = collectDownstream(graph.edges, outgoing.map((e) => e.target));
  const dyPush = subgraphHeight(newNodes);

  const shiftedExisting = graph.nodes.map((n) =>
    below.has(n.id) ? { ...n, position: { ...n.position, y: n.position.y + dyPush } } : n,
  );

  const edges: WfEdge[] = graph.edges.filter((e) => !outgoingSet.has(e.id));
  edges.push({ id: `e_${targetSource}_${newRootId}_${targetHandle ?? "x"}`, source: targetSource, target: newRootId, sourceHandle: targetHandle });
  edges.push(...internalEdges);

  if (outgoing.length) {
    const leaf = findAttachLeaf(newNodes, internalEdges);
    for (const e of outgoing) {
      const h = isBranchingStep(leaf.type) ? "yes" : null;
      edges.push({ id: `e_${leaf.id}_${e.target}_${h ?? "x"}`, source: leaf.id, target: e.target, sourceHandle: h });
    }
  }

  return { graph: { nodes: [...shiftedExisting, ...newNodes], edges }, rootId: newRootId };
}

/** Delete a single step and reconnect its parent (when unique) to its children. */
export function deleteSingleStep(graph: WfGraph, nodeId: string): WfGraph {
  const target = graph.nodes.find((n) => n.id === nodeId);
  if (!target || target.type === "trigger") return graph;
  const ins = graph.edges.filter((e) => e.target === nodeId);
  const outs = graph.edges.filter((e) => e.source === nodeId);
  const edges = graph.edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
  if (ins.length === 1) {
    for (const o of outs) {
      edges.push({
        id: `e_${ins[0].source}_${o.target}_${ins[0].sourceHandle ?? "x"}`,
        source: ins[0].source,
        target: o.target,
        sourceHandle: ins[0].sourceHandle ?? null,
      });
    }
  }
  return { nodes: graph.nodes.filter((n) => n.id !== nodeId), edges };
}

/** Delete a step and every descendant in its branch. */
export function deleteBranch(graph: WfGraph, rootId: string): WfGraph {
  const ids = collectSubtree(graph, rootId);
  if (!ids.size) return graph;
  return {
    nodes: graph.nodes.filter((n) => !ids.has(n.id)),
    edges: graph.edges.filter((e) => !ids.has(e.source) && !ids.has(e.target)),
  };
}

/** Move a single step or an entire branch to (targetSource, targetHandle), preserving node IDs. */
export function moveSubgraph(
  graph: WfGraph,
  rootId: string,
  kind: "step" | "branch",
  targetSource: string,
  targetHandle: "yes" | "no" | null,
): WfGraph | null {
  const root = graph.nodes.find((n) => n.id === rootId);
  if (!root || root.type === "trigger") return null;

  const movingIds = kind === "branch" ? collectSubtree(graph, rootId) : new Set([rootId]);
  if (movingIds.has(targetSource)) return null;

  // Step 1: extract moving nodes & internal edges, detaching cleanly from the remaining graph.
  const movingNodes = graph.nodes.filter((n) => movingIds.has(n.id));
  const internalEdges = kind === "branch"
    ? graph.edges.filter((e) => movingIds.has(e.source) && movingIds.has(e.target))
    : [];

  let base: WfGraph;
  if (kind === "step") {
    base = deleteSingleStep(graph, rootId);
  } else {
    base = {
      nodes: graph.nodes.filter((n) => !movingIds.has(n.id)),
      edges: graph.edges.filter((e) => !movingIds.has(e.source) && !movingIds.has(e.target)),
    };
  }

  const src = base.nodes.find((n) => n.id === targetSource);
  if (!src) return null;

  // Step 2: reposition moving nodes relative to the target slot.
  const dxTarget = targetHandle === "yes" ? -170 : targetHandle === "no" ? 170 : 0;
  const shiftX = src.position.x + dxTarget - root.position.x;
  const shiftY = src.position.y + 170 - root.position.y;
  const movedNodes = movingNodes.map((n) => ({
    ...n,
    position: { x: n.position.x + shiftX, y: n.position.y + shiftY },
  }));

  // Step 3: push existing downstream nodes at the target slot down, then splice in.
  const outgoing = base.edges.filter((e) => edgeMatchesSlot(e, targetSource, targetHandle));
  const outgoingSet = new Set(outgoing.map((e) => e.id));
  const below = collectDownstream(base.edges, outgoing.map((e) => e.target));
  const dyPush = subgraphHeight(movedNodes);

  const shiftedBaseNodes = base.nodes.map((n) =>
    below.has(n.id) ? { ...n, position: { ...n.position, y: n.position.y + dyPush } } : n,
  );

  const edges: WfEdge[] = base.edges.filter((e) => !outgoingSet.has(e.id));
  edges.push({
    id: `e_${targetSource}_${rootId}_${targetHandle ?? "x"}`,
    source: targetSource,
    target: rootId,
    sourceHandle: targetHandle,
  });
  edges.push(...internalEdges);

  if (outgoing.length) {
    const leaf = findAttachLeaf(movedNodes, internalEdges);
    for (const e of outgoing) {
      const h = isBranchingStep(leaf.type) ? "yes" : null;
      edges.push({ id: `e_${leaf.id}_${e.target}_${h ?? "x"}`, source: leaf.id, target: e.target, sourceHandle: h });
    }
  }

  return { nodes: [...shiftedBaseNodes, ...movedNodes], edges };
}
