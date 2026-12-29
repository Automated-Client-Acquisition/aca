import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import {
  addTableRows,
  createDataTable,
  createTableColumn,
  deleteDataTable,
  deleteTableColumn,
  deleteTableRows,
  getDataTable,
  listDataTables,
  listTableColumnRuns,
  listTableColumns,
  listTableRowsFromArgs,
  promoteTableRows,
  startTableColumnRun,
  stopTableColumnRun,
  TABLE_COLUMN_TYPES,
  updateDataTable,
  updateTableColumn,
  updateTableRow,
} from "./table-column-api.ts";
import { requireUuid } from "./rest-api.ts";

const tableId = { type: "string", description: "ACA table UUID from list_tables or create_table" };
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
const destructive = {
  readOnlyHint: false,
  destructiveHint: true,
  openWorldHint: true,
  idempotentHint: false,
};

export const TABLE_COLUMN_TOOLS = {
  list_tables: {
    description: "List data tables in the connected ACA workspace. Use these table IDs to inspect columns, read/add rows, or run enrichments.",
    scope: "lead-lists:read",
    annotations: read,
    schema: {
      type: "object",
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100 },
        cursor: { type: "string", description: "Pagination cursor from the previous page" },
        include_archived: { type: "boolean", description: "Include archived tables (default: false)" },
      },
    },
  },
  get_table: {
    description: "Get one ACA data table with its metadata and full list of columns.",
    scope: "lead-lists:read",
    annotations: read,
    schema: {
      type: "object",
      required: ["table_id"],
      properties: { table_id: tableId },
    },
  },
  create_table: {
    description: "Create a new Clay-style ACA data table. Optionally supply custom columns and/or initial rows (up to 500). If neither columns nor rows are supplied, creates starter columns (Full name, Company, Domain, Email).",
    scope: "lead-lists:write",
    annotations: write,
    schema: {
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string", description: "Table name (1-120 characters)" },
        description: { type: "string", description: "Optional table description" },
        columns: {
          type: "array",
          description: "Optional initial column definitions (name, optional type/key/config/width/hidden)",
          items: {
            type: "object",
            required: ["name"],
            properties: {
              ...fields,
              type: { type: "string", enum: TABLE_COLUMN_TYPES, description: "Column type (default: text)" },
              key: { type: "string", description: "Optional stable storage key (lowercase letters, digits, underscores)" },
            },
          },
        },
        rows: {
          type: "array",
          description: "Optional initial rows (array of key-value objects, up to 500). Missing columns are auto-created.",
          items: { type: "object" },
        },
      },
    },
  },
  update_table: {
    description: "Update an ACA data table's name, description, or status (active/archived).",
    scope: "lead-lists:write",
    annotations: write,
    schema: {
      type: "object",
      required: ["table_id"],
      properties: {
        table_id: tableId,
        name: { type: "string", description: "New table name (1-120 characters)" },
        description: { type: ["string", "null"], description: "New description, or null to clear" },
        status: { type: "string", enum: ["active", "archived"], description: "Table status" },
      },
    },
  },
  delete_table: {
    description: "Archive (soft-delete) an ACA data table so it no longer appears in active tables.",
    scope: "lead-lists:write",
    annotations: destructive,
    schema: {
      type: "object",
      required: ["table_id"],
      properties: { table_id: tableId },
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
    description: "Create a column in an ACA data table. AI columns use type ai with config.use_case content, classify, or web. Enabled schedules or automations may run later and can use provider credits. This call does not start a manual run.",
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
    description: "Edit any existing column in an ACA table. Set its name, position, width, visibility, or configuration. Config merges nested keys and null removes a named key. Column keys and types are immutable.",
    scope: "lead-lists:write",
    annotations: destructive,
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
  delete_table_column: {
    description: "Delete a column from an ACA data table.",
    scope: "lead-lists:write",
    annotations: destructive,
    schema: {
      type: "object",
      required: ["table_id", "column_id"],
      properties: { table_id: tableId, column_id: columnId },
    },
  },
  list_table_rows: {
    description: "Read paginated rows from an ACA data table, with optional column projection and exact-match filters.",
    scope: "lead-lists:read",
    annotations: read,
    schema: {
      type: "object",
      required: ["table_id"],
      properties: {
        table_id: tableId,
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Rows per page (default 50, max 100)" },
        cursor: { type: "string", description: "Pagination cursor from the previous page" },
        fields: {
          type: "array",
          items: { type: "string" },
          description: "Optional list of column keys to include (up to 50)",
        },
        filters: {
          type: "object",
          description: "Optional JSON object of column_key: exact_value filters (up to 10 scalar keys)",
        },
      },
    },
  },
  add_table_rows: {
    description: "Add one or more rows (up to 500 per call) to an ACA data table. Missing columns are automatically created unless auto_create_columns is false.",
    scope: "lead-lists:write",
    annotations: write,
    schema: {
      type: "object",
      required: ["table_id", "rows"],
      properties: {
        table_id: tableId,
        rows: {
          type: "array",
          minItems: 1,
          maxItems: 500,
          description: "Array of row objects mapping column keys to cell values",
          items: { type: "object" },
        },
        auto_create_columns: {
          type: "boolean",
          description: "Automatically create columns for unknown row keys (default: true)",
        },
      },
    },
  },
  update_table_row: {
    description: "Update cell values on a single row in an ACA data table (merges provided keys into row.data).",
    scope: "lead-lists:write",
    annotations: write,
    schema: {
      type: "object",
      required: ["table_id", "row_id", "data"],
      properties: {
        table_id: tableId,
        row_id: { type: "integer", description: "Row ID from list_table_rows or add_table_rows" },
        data: { type: "object", description: "Object of column_key -> new value (null or empty string clears the cell)" },
      },
    },
  },
  delete_table_rows: {
    description: "Delete specific rows by ID from an ACA data table.",
    scope: "lead-lists:write",
    annotations: destructive,
    schema: {
      type: "object",
      required: ["table_id", "row_ids"],
      properties: {
        table_id: tableId,
        row_ids: {
          type: "array",
          minItems: 1,
          items: { type: "integer" },
          description: "Array of row IDs to delete",
        },
      },
    },
  },
  run_table_column: {
    description: "Start a column run (AI, waterfall, enrichment, formula, signal, HTTP, or cross-table) on an ACA table. Runs asynchronously; inspect progress with list_table_column_runs.",
    scope: "lead-lists:write",
    annotations: write,
    schema: {
      type: "object",
      required: ["table_id", "column_id"],
      properties: {
        table_id: tableId,
        column_id: columnId,
        scope: { type: "string", enum: ["empty", "all", "rows"], description: "Which rows to run (default: empty)" },
        row_ids: { type: "array", items: { type: "integer" }, description: "Required when scope is 'rows'" },
        row_limit: { type: "integer", minimum: 1, description: "Optional cap on number of rows to run" },
      },
    },
  },
  list_table_column_runs: {
    description: "List recent column runs and their status/progress for an ACA data table.",
    scope: "lead-lists:read",
    annotations: read,
    schema: {
      type: "object",
      required: ["table_id"],
      properties: {
        table_id: tableId,
        column_id: { type: "string", description: "Optional column UUID to filter runs" },
      },
    },
  },
  stop_table_column_run: {
    description: "Stop an active or queued column run on an ACA data table.",
    scope: "lead-lists:write",
    annotations: destructive,
    schema: {
      type: "object",
      required: ["table_id"],
      properties: {
        table_id: tableId,
        column_id: { type: "string", description: "Column UUID to stop active runs for" },
        run_id: { type: "string", description: "Specific run UUID to stop (optional if column_id is supplied)" },
      },
    },
  },
  promote_table_rows: {
    description: "Promote rows from an ACA data table into CRM contacts (People), optionally adding them to a target list, email sequence, or LinkedIn campaign. Set preview: true to check counts without writing.",
    scope: "lead-lists:write",
    annotations: write,
    schema: {
      type: "object",
      required: ["table_id"],
      properties: {
        table_id: tableId,
        preview: { type: "boolean", description: "If true, returns counts without creating contacts" },
        row_ids: { type: "array", items: { type: "integer" }, description: "Optional specific row IDs to promote (default: all rows)" },
        row_limit: { type: "integer", minimum: 1, description: "Optional max rows to promote" },
        mapping: {
          type: "object",
          description: "Optional mapping of CRM contact fields (primary_email, primary_linkedin_url, full_name, first_name, last_name, job_title, company, company_website, primary_phone, city, country) to table column keys. Auto-detected if omitted.",
        },
        target_list_id: { type: "string", description: "Optional existing static lead list UUID to add promoted contacts to" },
        new_list_name: { type: "string", description: "Optional name for a new static lead list to create and populate" },
        sequence_id: { type: "string", description: "Optional email sequence UUID to enroll promoted contacts in" },
        campaign_id: { type: "string", description: "Optional LinkedIn campaign UUID to enroll promoted contacts in" },
        require_email: { type: "boolean", description: "Skip rows without a valid email" },
        only_unlinked: { type: "boolean", description: "Only promote rows not yet linked to a CRM contact" },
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
      return await listDataTables(supabase, organizationId, {
        limit: args.limit,
        cursor: args.cursor,
        include_archived: args.include_archived === true,
      });
    case "get_table":
      return { table: await getDataTable(supabase, organizationId, args.table_id) };
    case "create_table":
      return { table: await createDataTable(supabase, organizationId, args) };
    case "update_table": {
      const { table_id, ...fields } = args;
      return { table: await updateDataTable(supabase, organizationId, table_id, fields) };
    }
    case "delete_table":
      return await deleteDataTable(supabase, organizationId, args.table_id);
    case "list_table_columns":
      return { columns: await listTableColumns(supabase, organizationId, args.table_id) };
    case "get_table_column":
      return { column: await listTableColumns(supabase, organizationId, args.table_id, requireUuid(args.column_id, "column_id")) };
    case "create_table_column":
      return { column: await createTableColumn(supabase, organizationId, args.table_id, args.fields) };
    case "update_table_column":
      return { column: await updateTableColumn(supabase, organizationId, args.table_id, args.column_id, args.fields) };
    case "delete_table_column":
      return await deleteTableColumn(supabase, organizationId, args.table_id, args.column_id);
    case "list_table_rows":
      return await listTableRowsFromArgs(supabase, organizationId, args);
    case "add_table_rows":
      return await addTableRows(supabase, organizationId, args.table_id, {
        rows: args.rows,
        auto_create_columns: args.auto_create_columns,
      });
    case "update_table_row":
      return { row: await updateTableRow(supabase, organizationId, args.table_id, args.row_id, args.data) };
    case "delete_table_rows":
      return await deleteTableRows(supabase, organizationId, args.table_id, { row_ids: args.row_ids });
    case "run_table_column":
      return await startTableColumnRun(supabase, organizationId, args.table_id, args.column_id, args);
    case "list_table_column_runs":
      return { runs: await listTableColumnRuns(supabase, organizationId, args.table_id, args.column_id) };
    case "stop_table_column_run":
      return await stopTableColumnRun(supabase, organizationId, args.table_id, args.column_id, args.run_id);
    case "promote_table_rows":
      return await promoteTableRows(supabase, organizationId, args.table_id, args);
  }
}
