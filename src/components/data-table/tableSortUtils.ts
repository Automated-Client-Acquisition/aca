import type { ListColumn } from "@/hooks/useDataTables";
import type { TableSort } from "@/hooks/useTableManagement";

const RANK_NAME_RE = /\b(score|rank|fit|rating|priority|tier|employees|headcount|size|revenue|arr|mrr|funding|raised|followers|views|likes|comments|engagement|count|signals?|intent|confidence|match|points|value)\b/i;

/** Columns that naturally rank highest-first (numbers, scores, counts, sizes, booleans). */
export function isRankLikeColumn(col?: ListColumn | null): boolean {
  if (!col) return false;
  if (col.type === "number") return true;
  return RANK_NAME_RE.test(col.key) || RANK_NAME_RE.test(col.name);
}

/** Smart default direction when adding a sort on a column. */
export function defaultSortDirection(col?: ListColumn | null): TableSort["direction"] {
  if (!col) return "asc";
  if (col.type === "boolean" || isRankLikeColumn(col)) return "desc";
  return "asc";
}

/** Type-aware human labels for sort directions. */
export function sortDirectionLabels(col?: ListColumn | null): {
  asc: string;
  desc: string;
  shortAsc: string;
  shortDesc: string;
  menuAsc: string;
  menuDesc: string;
} {
  if (col?.type === "boolean") {
    return {
      asc: "No → Yes",
      desc: "Yes → No",
      shortAsc: "No→Yes",
      shortDesc: "Yes→No",
      menuAsc: "Sort No → Yes",
      menuDesc: "Sort Yes → No",
    };
  }
  if (isRankLikeColumn(col)) {
    return {
      asc: "Low → High",
      desc: "High → Low",
      shortAsc: "Low→High",
      shortDesc: "High→Low",
      menuAsc: "Sort Low → High",
      menuDesc: "Rank High → Low",
    };
  }
  return {
    asc: "A → Z",
    desc: "Z → A",
    shortAsc: "A→Z",
    shortDesc: "Z→A",
    menuAsc: "Sort A → Z",
    menuDesc: "Sort Z → A",
  };
}

/** Up to 4 best columns to offer as 1-click "Quick rank by" chips when no sort is active. */
export function suggestedRankColumns(columns: ListColumn[], limit = 4): ListColumn[] {
  const visible = columns.filter((c) => !c.hidden);
  const scored = visible.map((col, idx) => {
    let priority = 0;
    if (/\b(icp|score|rank|fit|intent|priority|rating)\b/i.test(col.name) || /\b(icp|score|rank|fit|intent|priority|rating)\b/i.test(col.key)) {
      priority = 100;
    } else if (col.type === "number") {
      priority = 80;
    } else if (RANK_NAME_RE.test(col.name) || RANK_NAME_RE.test(col.key)) {
      priority = 70;
    } else if (col.type === "signal" || col.type === "ai" || col.type === "formula") {
      priority = 50;
    } else if (col.type === "boolean") {
      priority = 40;
    } else if (col.key === "full_name" || col.key === "company_name" || col.key === "name") {
      priority = 30;
    }
    return { col, priority, idx };
  });
  scored.sort((a, b) => b.priority - a.priority || a.idx - b.idx);
  return scored.slice(0, limit).map((s) => s.col);
}

/**
 * Toggle or add a sort for a column:
 * - If already sorted: flips its direction (asc <-> desc).
 * - If not sorted and `append` is true (e.g. Shift-click or "Add as tie-breaker"): appends (up to 5).
 * - If not sorted and `append` is false: sets it as the primary sort with its smart default direction.
 */
export function applyColumnSort(
  sorts: TableSort[],
  col: ListColumn,
  options?: { direction?: TableSort["direction"]; append?: boolean },
): TableSort[] {
  const existingIdx = sorts.findIndex((s) => s.key === col.key);
  if (existingIdx >= 0) {
    const targetDir = options?.direction ?? (sorts[existingIdx].direction === "asc" ? "desc" : "asc");
    if (options?.append) {
      return sorts.map((s, i) => (i === existingIdx ? { ...s, direction: targetDir } : s));
    }
    // If clicking a single explicit direction from the column menu, keep multi-sorts intact if already multi-sorted,
    // just updating this column's direction.
    return sorts.map((s, i) => (i === existingIdx ? { ...s, direction: targetDir } : s));
  }
  const direction = options?.direction ?? defaultSortDirection(col);
  if (options?.append) {
    if (sorts.length >= 5) return sorts;
    return [...sorts, { key: col.key, direction }];
  }
  return [{ key: col.key, direction }];
}

/** Reorder a sort rule from `fromIndex` to `toIndex`. */
export function reorderSortRules(sorts: TableSort[], fromIndex: number, toIndex: number): TableSort[] {
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= sorts.length || toIndex >= sorts.length) {
    return sorts;
  }
  const next = [...sorts];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
