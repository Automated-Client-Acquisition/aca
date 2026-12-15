import type { ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { HttpCredentialPicker } from "@/components/data-table/HttpCredentialPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ListColumn } from "@/hooks/useDataTables";
import { requestOrigin } from "@/hooks/useTableHttpRequests";

export const NATIVE_TABLE_ACTIONS = {
  salesforce_find: {
    title: "Find a Salesforce record", provider: "Salesforce",
    description: "Match one Salesforce record and return a field or the selected record details.",
  },
  salesforce_upsert: {
    title: "Upsert a Salesforce record", provider: "Salesforce",
    description: "Create or update a Salesforce record using an external ID and mapped fields.",
  },
  sheets_lookup: {
    title: "Look up a Google Sheets value", provider: "Google Sheets",
    description: "Match a value in a spreadsheet range and return a value from the same row.",
  },
  sheets_append: {
    title: "Append a Google Sheets row", provider: "Google Sheets",
    description: "Write selected table columns to a new row in a spreadsheet.",
  },
  snowflake_lookup: {
    title: "Look up a Snowflake row", provider: "Snowflake",
    description: "Match a key in a Snowflake table and return the selected fields.",
  },
} as const;

export type NativeTableAction = keyof typeof NATIVE_TABLE_ACTIONS;
type Mapping = { field: string; column: string };

export type NativeIntegrationDraft = {
  type: "native_integration";
  name: string;
  action: NativeTableAction;
  settings: Record<string, string>;
  mappings: Mapping[];
  columns: string[];
};

const GOOGLE_SHEETS_ORIGIN = "https://sheets.googleapis.com";
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_]{0,79}$/;

function savedAction(value: unknown): NativeTableAction | null {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(NATIVE_TABLE_ACTIONS, value) ? value as NativeTableAction : null;
}

export const isNativeTableWriteAction = (action: unknown) => action === "salesforce_upsert" || action === "sheets_append";
export const isNativeTableWriteColumn = (column: ListColumn) =>
  column.type === "enrichment" && column.config?.kind === "native_integration" && isNativeTableWriteAction(column.config?.action);

export function newNativeTableIntegration(action: NativeTableAction): NativeIntegrationDraft {
  const settings = { origin: action.startsWith("sheets_") ? GOOGLE_SHEETS_ORIGIN : "", credential_id: "" };
  if (action === "salesforce_find") Object.assign(settings, { object: "Contact", match_field: "Email", return_fields: "Id, Name" });
  if (action === "salesforce_upsert") Object.assign(settings, { object: "Contact" });
  if (action === "sheets_lookup") Object.assign(settings, { sheet_match_position: "1", sheet_value_position: "2" });
  return { type: "native_integration", action, name: NATIVE_TABLE_ACTIONS[action].title, settings, mappings: [{ field: "", column: "" }], columns: [""] };
}

export function readNativeTableIntegration(column: ListColumn): NativeIntegrationDraft {
  const config = column.config ?? {};
  const draft = newNativeTableIntegration(savedAction(config.action) ?? "salesforce_find");
  const values = { ...draft.settings };
  for (const key of ["origin", "credential_id", "object", "match_field", "match_column", "result_field", "spreadsheet_id", "range",
    "sheet_match_position", "sheet_value_position", "relation", "warehouse"]) {
    if (typeof config[key] === "string" || typeof config[key] === "number") values[key] = String(config[key]);
  }
  if (Array.isArray(config.return_fields)) values.return_fields = config.return_fields.join(", ");
  const mappings = Array.isArray(config.mappings) ? config.mappings.filter((entry) => entry && typeof entry.field === "string" &&
    typeof entry.column === "string") as Mapping[] : draft.mappings;
  const columns = Array.isArray(config.columns) ? config.columns.filter((value): value is string => typeof value === "string") : draft.columns;
  return { ...draft, name: column.name, settings: values, mappings, columns };
}

const resultFields = (value: string | undefined) => (value ?? "").split(",").map((field) => field.trim()).filter(Boolean);

export function nativeIntegrationConfig(draft: NativeIntegrationDraft): Record<string, unknown> {
  const settings = Object.fromEntries(Object.entries(draft.settings).map(([field, value]) => [field, value.trim()]));
  return {
    ...settings,
    kind: "native_integration",
    action: draft.action,
    origin: requestOrigin(settings.origin),
    return_fields: resultFields(settings.return_fields),
    mappings: draft.mappings.map(({ field, column }) => ({ field: field.trim(), column })),
    columns: draft.columns,
  };
}

export function nativeIntegrationProblem(draft: NativeIntegrationDraft, columns: ListColumn[]): string | null {
  const { action, settings, mappings, columns: appended } = draft;
  const loaded = new Set(columns.map((column) => column.key));
  const origin = requestOrigin(settings.origin);
  if (!origin) return "Enter the HTTPS connection URL.";
  const endpoint = new URL(settings.origin);
  if (endpoint.pathname !== "/" || endpoint.search || endpoint.hash) return "Use the connection origin without a path.";
  if (action.startsWith("salesforce_") && !endpoint.hostname.endsWith(".salesforce.com")) return "Enter the Salesforce HTTPS instance URL.";
  if (action === "snowflake_lookup" && !endpoint.hostname.endsWith(".snowflakecomputing.com")) return "Enter the Snowflake HTTPS account URL.";
  if (!settings.credential_id) return "Choose a saved credential.";
  if (action.startsWith("salesforce_") && !IDENTIFIER.test(settings.object?.trim() ?? "")) return "Enter the Salesforce object API name.";
  if (action.startsWith("sheets_")) {
    if (!/^[\w-]{10,150}$/.test(settings.spreadsheet_id?.trim() ?? "") || !settings.range?.trim()) return "Enter a spreadsheet ID and range.";
    if (action === "sheets_append") {
      return appended.length && appended.every((key) => loaded.has(key)) ? null : "Choose the columns to append.";
    }
    const positions = [settings.sheet_match_position, settings.sheet_value_position].map(Number);
    if (!positions.every((value) => Number.isInteger(value) && value >= 1 && value <= 100)) return "Choose spreadsheet column positions from 1 to 100.";
  } else if (!IDENTIFIER.test(settings.match_field?.trim() ?? "")) {
    return "Enter a valid match field name.";
  }
  if (!loaded.has(settings.match_column)) return "Choose the table column whose value should match.";

  if (action === "salesforce_upsert") {
    const targets = mappings.map(({ field }) => field.trim().toLowerCase());
    if (!mappings.length || mappings.some(({ field, column }) => !IDENTIFIER.test(field.trim()) || !loaded.has(column))) return "Map a table column to each destination field.";
    if (new Set(targets).size !== targets.length || targets.includes(settings.match_field.trim().toLowerCase())) return "Map each update field once and leave out the external ID field.";
    return null;
  }

  if (action === "snowflake_lookup") {
    const table = settings.relation?.trim().split(".") ?? [];
    if (table.length !== 3 || table.some((part) => !IDENTIFIER.test(part))) return "Enter the Snowflake table as DATABASE.SCHEMA.TABLE.";
    if (settings.warehouse?.trim() && !IDENTIFIER.test(settings.warehouse.trim())) return "Enter a valid Snowflake warehouse name.";
  }
  if (action === "salesforce_find" || action === "snowflake_lookup") {
    const fields = resultFields(settings.return_fields);
    const lower = fields.map((field) => field.toLowerCase());
    if (!fields.length || fields.length > 12 || fields.some((field) => !IDENTIFIER.test(field)) ||
        new Set(lower).size !== fields.length) return "Enter between 1 and 12 distinct result fields.";
    if (settings.result_field?.trim() && !lower.includes(settings.result_field.trim().toLowerCase())) return "Include the output field in the result fields.";
  }
  return null;
}

function TextField({ label, value, placeholder, onChange, type = "text" }: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  type?: "text" | "number";
}) {
  return (
    <label className="block min-w-0 space-y-1">
      <Label asChild><span>{label}</span></Label>
      <Input value={value} type={type} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} autoComplete="off" spellCheck={false} min={type === "number" ? 1 : undefined} />
    </label>
  );
}

function ColumnField({ label, value, columns, onChange }: {
  label: string;
  value: string;
  columns: ListColumn[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-sm font-medium">{label}</p>
      <Select value={columns.some((column) => column.key === value) ? value : ""} onValueChange={onChange}>
        <SelectTrigger aria-label={label}><SelectValue placeholder="Choose a column" /></SelectTrigger>
        <SelectContent>
          {columns.map((column) => <SelectItem key={column.id} value={column.key}>{column.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function NativeTableIntegrationEditor({ draft, columns, onChange }: {
  draft: NativeIntegrationDraft;
  columns: ListColumn[];
  onChange: (draft: NativeIntegrationDraft) => void;
}) {
  const { action, settings } = draft;
  const origin = requestOrigin(settings.origin);
  const isSheets = action.startsWith("sheets_");
  const isSalesforce = action.startsWith("salesforce_");
  const isSnowflake = action === "snowflake_lookup";
  const values = (field: string, value: string) => onChange({
    ...draft, settings: {
      ...settings, [field]: value,
      ...(field === "origin" && requestOrigin(value) !== origin ? { credential_id: "" } : {}),
    },
  });
  const input = (field: string, label: string, placeholder?: string, type?: "number"): ReactNode => (
    <TextField label={label} value={settings[field] ?? ""} placeholder={placeholder} type={type}
      onChange={(value) => values(field, value)} />
  );

  return (
    <div className="space-y-4">
      <TextField label="Column name" value={draft.name} onChange={(name) => onChange({ ...draft, name })} />
      <section className="space-y-3 rounded-xl border p-3.5">
        <h4 className="text-sm font-semibold">Connection</h4>
        {!isSheets && input("origin", isSalesforce ? "Salesforce instance URL" : "Snowflake account URL",
          isSalesforce ? "https://your-team.my.salesforce.com" : "https://account.snowflakecomputing.com")}
        <HttpCredentialPicker origin={origin} credentialId={settings.credential_id ?? ""} onChange={(id) => values("credential_id", id)} />
        {isSheets && <p className="text-xs text-muted-foreground">Use a Google Sheets OAuth credential with access to the spreadsheet.</p>}
      </section>

      <section className="space-y-3 rounded-xl border p-3.5">
        <h4 className="text-sm font-semibold">{isSheets ? "Spreadsheet" : "Record fields"}</h4>
        {isSheets ? (
          <>
            {input("spreadsheet_id", "Spreadsheet ID")}
            {input("range", "Range", "Sheet1!A2:D")}
          </>
        ) : isSalesforce ? input("object", "Object API name", "Contact") : (
          <>
            {input("relation", "Table", "DATABASE.SCHEMA.TABLE")}
            {input("warehouse", "Warehouse (optional)")}
          </>
        )}
        {action !== "sheets_append" && (
          <>
            {!isSheets && input("match_field", action === "salesforce_upsert" ? "External ID field" : "Match field", isSalesforce ? "Email" : "CUSTOMER_ID")}
            <ColumnField label="Match value from column" value={settings.match_column ?? ""} columns={columns}
              onChange={(value) => values("match_column", value)} />
          </>
        )}
        {action === "sheets_lookup" && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {input("sheet_match_position", "Match position in range", "1", "number")}
              {input("sheet_value_position", "Result position in range", "2", "number")}
            </div>
            <p className="text-xs text-muted-foreground">Position 1 is the first column in the selected range.</p>
          </>
        )}
        {(action === "salesforce_find" || isSnowflake) && (
          <>
            {input("return_fields", "Result fields", isSalesforce ? "Id, Name, Email" : "CUSTOMER_ID, NAME")}
            {input("result_field", "Output a single field (optional)", isSalesforce ? "Name" : "NAME")}
            <p className="text-xs text-muted-foreground">Separate result fields with commas. Leave the output field blank to save the matching record.</p>
          </>
        )}
        {action === "salesforce_upsert" && (
          <div className="space-y-2">
            {draft.mappings.map(({ field, column }, index) => {
              const update = (patch: Partial<Mapping>) => onChange({
                ...draft, mappings: draft.mappings.map((mapping, i) => i === index ? { ...mapping, ...patch } : mapping),
              });
              return (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
                  <TextField label={index === 0 ? "Destination field" : `Destination field ${index + 1}`}
                    value={field} onChange={(next) => update({ field: next })} placeholder="FirstName" />
                  <ColumnField label={index === 0 ? "Source column" : `Source column ${index + 1}`}
                    value={column} onChange={(next) => update({ column: next })} columns={columns} />
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove mapping ${index + 1}`}
                    disabled={draft.mappings.length === 1}
                    onClick={() => onChange({ ...draft, mappings: draft.mappings.filter((_, i) => i !== index) })}><X className="h-4 w-4" /></Button>
                </div>
              );
            })}
            <Button type="button" variant="outline" size="sm" disabled={draft.mappings.length >= 20}
              onClick={() => onChange({ ...draft, mappings: [...draft.mappings, { field: "", column: "" }] })}
            ><Plus className="h-4 w-4" /> Add field mapping</Button>
          </div>
        )}
        {action === "sheets_append" && (
          <div className="space-y-2">
            {draft.columns.map((key, index) => (
              <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                <ColumnField label={`Value for position ${index + 1}`} value={key} columns={columns}
                  onChange={(chosen) => onChange({ ...draft, columns: draft.columns.map((value, i) => i === index ? chosen : value) })} />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove position ${index + 1}`}
                  disabled={draft.columns.length === 1}
                  onClick={() => onChange({ ...draft, columns: draft.columns.filter((_, i) => i !== index) })}><X className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" disabled={draft.columns.length >= 20}
              onClick={() => onChange({ ...draft, columns: [...draft.columns, ""] })}
            ><Plus className="h-4 w-4" /> Add value</Button>
          </div>
        )}
      </section>
      {isNativeTableWriteAction(action) && <p className="text-xs text-muted-foreground">Running this column writes one record per matching row to the selected destination.</p>}
    </div>
  );
}
