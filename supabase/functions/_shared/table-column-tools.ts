import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import {
  createTableColumn,
  listDataTables,
  listTableColumns,
  TABLE_COLUMN_TYPES,
  updateTableColumn,
} from "./table-column-api.ts";
import { requireUuid } from "./rest-api.ts";

const tableId = { type: "string", description: "ACA table UUID from list_tables" };
const columnId = { type: "string", description: "Column UUID from list_table_columns" };
const fields = {
  name: { type: "string", description: "Column display name" },
  config: {
    type: "object",
    description: "Type-specific configuration. Read the column before editing. Nested keys are merged and null removes an explicitly named key.",
  },
  hidden: { type: "boolean", description: "Whether the column is hidden in the grid" },
  position: { type: "integer", description: "Column position in the grid" },
  width: { type: ["integer", "null"], description: "Column width in pixels, or null for the default" },
};

const read = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
  idempotentHint: true,
};
const write = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: true,
  idempotentHint: false,
};

export const TABLE_COLUMN_TOOLS = {
  list_tables: {
    description: "List data tables in the connected ACA workspace. Use these table IDs to inspect columns.",
    scope: "lead-lists:read",
    annotations: read,
    schema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100 },
        cursor: { type: "string", description: "Pagination cursor from the previous page" },
      },
    },
  },
  list_table_columns: {
    description: "List every column in one ACA table, including hidden columns, with their IDs, stable keys, types, settings, and layout.",
    scope: "lead-lists:read",
    annotations: read,
    schema: { type: "object", required: ["table_id"], properties: { table_id: tableId } },
  },
  get_table_column: {
    description: "Read a column and its configuration before editing an ACA table.",
    scope: "lead-lists:read",
    annotations: read,
    schema: {
      type: "object",
      required: ["table_id", "column_id"],
      properties: { table_id: tableId, column_id: columnId },
    },
  },
  create_table_column: {
    description: "Create a column after the user approves the settings. AI columns use type ai with config.use_case content, classify, or web. Enabled schedules or automations may run later and can use provider credits. This call does not start a manual run.",
    scope: "lead-lists:write",
    annotations: write,
    schema: {
      type: "object",
      required: ["table_id", "fields"],
      properties: {
        table_id: tableId,
        fields: {
          type: "object",
          required: ["name", "type"],
          additionalProperties: false,
          properties: {
            ...fields,
            type: { type: "string", enum: TABLE_COLUMN_TYPES, description: "Table column type" },
            key: { type: "string", description: "Optional stable storage key. A key is generated if omitted." },
          },
        },
      },
    },
  },
  update_table_column: {
    description: "Edit any existing column after the user approves the changes. Set its name, position, width, visibility, or configuration. Config merges nested keys and null removes a named key. Column keys and types are immutable. Changes to schedules or automation settings can cause later provider calls or automation runs.",
    scope: "lead-lists:write",
    annotations: { ...write, destructiveHint: true },
    schema: {
      type: "object",
      required: ["table_id", "column_id", "fields"],
      properties: {
        table_id: tableId,
        column_id: columnId,
        fields: { type: "object", minProperties: 1, additionalProperties: false, properties: fields },
      },
    },
  },
} as const;

type TableColumnTool = keyof typeof TABLE_COLUMN_TOOLS;

export function isTableColumnTool(name: string): name is TableColumnTool {
  return Object.hasOwn(TABLE_COLUMN_TOOLS, name);
}

export async function callTableColumnTool(
  name: TableColumnTool,
  supabase: SupabaseClient,
  organizationId: string,
  args: Record<string, unknown>,
) {
  switch (name) {
    case "list_tables":
      return await listDataTables(supabase, organizationId, { limit: args.limit, cursor: args.cursor });
    case "list_table_columns":
      return { columns: await listTableColumns(supabase, organizationId, args.table_id) };
    case "get_table_column":
      return { column: await listTableColumns(supabase, organizationId, args.table_id, requireUuid(args.column_id, "column_id")) };
    case "create_table_column":
      return { column: await createTableColumn(supabase, organizationId, args.table_id, args.fields) };
    case "update_table_column":
      return { column: await updateTableColumn(supabase, organizationId, args.table_id, args.column_id, args.fields) };
  }
}
