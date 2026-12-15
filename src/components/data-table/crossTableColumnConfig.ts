import type { ListColumn } from "@/hooks/useDataTables";

export type LookupMode = "one" | "all" | "count";
export type RouteMode = "copy" | "upsert" | "fan_out";
type LookupConfig = {
  kind: "table_lookup";
  target_list_id: string;
  source_key: string;
  target_key: string;
  mode: LookupMode;
  result_key?: string;
};
export type RouteConfig = {
  kind: "table_route";
  target_list_id: string;
  source_key?: string;
  target_key?: string;
  mode: RouteMode;
  mapping: Record<string, string>;
};
export type CrossTableColumnConfig = LookupConfig | RouteConfig;

export const CROSS_TABLE_EDITABLE_TYPES: ListColumn["type"][] = ["text", "number", "url", "email", "phone", "boolean"];
export const CROSS_TABLE_LOOKUP_MODES: Array<{ value: LookupMode; label: string }> = [
  { value: "one", label: "First matching row" },
  { value: "all", label: "All matching rows" },
  { value: "count", label: "Number of matches" },
];
export const CROSS_TABLE_ROUTE_MODES: Array<{ value: RouteMode; label: string }> = [
  { value: "copy", label: "Copy the row" },
  { value: "upsert", label: "Create or update a matching row" },
  { value: "fan_out", label: "Copy each item from an array" },
];

export function newCrossTableColumnConfig(kind: CrossTableColumnConfig["kind"]): CrossTableColumnConfig {
  return kind === "table_lookup"
    ? { kind, target_list_id: "", source_key: "", target_key: "", mode: "one" }
    : { kind, target_list_id: "", mode: "copy", mapping: {} };
}

export function readCrossTableColumnConfig(kind: CrossTableColumnConfig["kind"], value: Record<string, unknown> = {}): CrossTableColumnConfig {
  const stringValue = (name: string) => typeof value[name] === "string" ? value[name] : "";
  const target_list_id = stringValue("target_list_id");
  const source_key = stringValue("source_key");
  const target_key = stringValue("target_key");
  if (kind === "table_lookup") {
    return { kind, target_list_id, source_key, target_key, mode: CROSS_TABLE_LOOKUP_MODES.find(({ value: mode }) => mode === value.mode)?.value ?? "one",
      result_key: stringValue("result_key") };
  }
  const mapping = value.mapping && typeof value.mapping === "object" && !Array.isArray(value.mapping)
    ? Object.fromEntries(Object.entries(value.mapping).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
    : {};
  return { kind, target_list_id, source_key, target_key, mode: CROSS_TABLE_ROUTE_MODES.find(({ value: mode }) => mode === value.mode)?.value ?? "copy", mapping };
}

export function crossTableColumnProblem(config: CrossTableColumnConfig, listId: string): string | null {
  if (!config.target_list_id || config.target_list_id === listId) return "Choose another table in this workspace.";
  if (config.kind === "table_lookup") {
    return config.source_key && config.target_key ? null : "Choose the match column in each table.";
  }
  if (config.mode === "fan_out" && !config.source_key) return "Choose the column that contains the array.";
  if (!Object.keys(config.mapping).length || Object.values(config.mapping).some((field) => !field.trim())) {
    return "Complete at least one field mapping.";
  }
  if (config.mode === "upsert" && (!config.target_key || !config.mapping[config.target_key])) {
    return "Choose a destination match column and map a source field to it.";
  }
  return null;
}
