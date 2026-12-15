import { useRef, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { HttpCredentialPicker } from "@/components/data-table/HttpCredentialPicker";
import { ImportPreview } from "@/components/data-table/HttpImportDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTableHttpImport, type HttpImportConfig } from "@/hooks/useTableHttpImport";

export type NativeTableSource = "salesforce" | "google_sheets" | "snowflake";

const SOURCE_LABELS = { salesforce: "Salesforce", google_sheets: "Google Sheets", snowflake: "Snowflake" };
const SNOWFLAKE_IDENTIFIER = /^[a-z][a-z0-9_]{0,79}$/i;

export function NativeTableSourceDialog({ source, onBack, onClose, onCreated }: {
  source: NativeTableSource;
  onBack: () => void;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const salesforce = source === "salesforce";
  const snowflake = source === "snowflake";
  const sheets = source === "google_sheets";
  const label = SOURCE_LABELS[source];
  const [name, setName] = useState(`${label} import`);
  const [location, setLocation] = useState("");
  const [query, setQuery] = useState(salesforce ? "SELECT Id, Name FROM Account" : "");
  const [selectedColumns, setSelectedColumns] = useState("");
  const [credential, setCredential] = useState("");
  const [limit, setLimit] = useState("1000");
  const [fields, setFields] = useState<string[] | null>(null);
  const previewRegion = useRef<HTMLDivElement>(null);
  const { preview, start } = useTableHttpImport();

  const instance = location.trim().replace(/^https:\/\//i, "").replace(/\/$/, "");
  const validInstance = snowflake
    ? /^(?:[a-z0-9-]+\.)+snowflakecomputing\.com$/i.test(instance)
    : /^(?:[a-z0-9-]+\.)+salesforce\.com$/i.test(instance);
  const origin = sheets ? "https://sheets.googleapis.com" : validInstance ? `https://${instance.toLowerCase()}` : "";
  const input = query.trim();
  const relation = input.split(".");
  const fieldsToRead = selectedColumns.split(",").map((field) => field.trim());
  const validSnowflakeQuery = relation.length === 3 && relation.every((part) => SNOWFLAKE_IDENTIFIER.test(part)) &&
    fieldsToRead.length <= 50 && fieldsToRead.every((field) => SNOWFLAKE_IDENTIFIER.test(field)) &&
    new Set(fieldsToRead.map((field) => field.toLowerCase())).size === fieldsToRead.length;
  const validSource = salesforce
    ? validInstance && /^SELECT\s/i.test(input)
    : snowflake ? validInstance && validSnowflakeQuery : /^[A-Za-z0-9_-]{10,150}$/.test(location.trim()) && !!input;
  const config: HttpImportConfig = {
    method: snowflake ? "POST" : "GET",
    url: !validSource ? "" : salesforce
      ? `${origin}/services/data/v66.0/query?q=${encodeURIComponent(input)}`
      : snowflake ? `${origin}/api/v2/statements`
      : `${origin}/v4/spreadsheets/${location.trim()}/values/${encodeURIComponent(input)}?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE`,
    body: snowflake && validSnowflakeQuery
      ? JSON.stringify({ statement: `SELECT ${fieldsToRead.join(", ")} FROM ${relation.join(".")} LIMIT 50000`, timeout: 10 })
      : "",
    headers: [],
    credential_id: credential || null,
    records_path: salesforce ? "records" : snowflake ? "" : "values",
    ...(sheets ? { record_layout: "header_row" } : snowflake ? { record_layout: "snowflake" } : {}),
    pagination: salesforce ? { mode: "next_url", next_path: "nextRecordsUrl" } : { mode: "off" },
  };
  const samePreview = JSON.stringify(preview.variables) === JSON.stringify(config);
  const result = samePreview ? preview.data : undefined;
  const error = (samePreview ? preview.error : null) ?? start.error;
  const busy = preview.isPending || start.isPending;
  const rowLimit = Number(limit);
  const canStart = !!result?.rows.length && fields?.length !== 0 && !!name.trim() &&
    Number.isInteger(rowLimit) && rowLimit > 0 && rowLimit <= 50_000;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-xl flex-col gap-0 rounded-lg p-0">
        <DialogHeader className="flex-row items-start space-y-0 gap-2 border-b px-4 pb-4 pt-5 pr-12 text-left sm:px-5 sm:pr-12">
          <Button type="button" variant="ghost" size="icon" className="-ml-2 -mt-1 h-8 w-8 shrink-0" aria-label="Back to table sources" onClick={onBack} disabled={busy}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="space-y-1">
            <DialogTitle>Import from {label}</DialogTitle>
            <DialogDescription>{salesforce ? "Load records from a Salesforce query." : snowflake
              ? "Read selected columns from a Snowflake table or view." : "Use the first row of the range as column headers."}</DialogDescription>
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <label className="space-y-1.5 text-sm font-medium">
                <span>Table name</span><Input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
              </label>
              <label className="space-y-1.5 text-sm font-medium">
                <span>Maximum rows</span><Input type="number" min={1} max={50_000} value={limit} onChange={(event) => setLimit(event.target.value)} />
              </label>
            </div>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>{salesforce ? "Salesforce instance" : snowflake ? "Snowflake account" : "Spreadsheet ID"}</span>
              <Input value={location} onChange={(event) => { setLocation(event.target.value); if (!sheets) setCredential(""); }}
                placeholder={salesforce ? "company.my.salesforce.com" : snowflake ? "org-account.snowflakecomputing.com" : "ID from the spreadsheet URL"} autoComplete="off" spellCheck={false} />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>{salesforce ? "SOQL query" : snowflake ? "Table or view" : "Sheet range"}</span>
              {salesforce
                ? <Textarea className="font-mono text-xs" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={3000} spellCheck={false} />
                : <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={snowflake ? "DATABASE.SCHEMA.TABLE" : "Accounts!A1:E2000"} maxLength={300} spellCheck={false} />}
            </label>
            {snowflake && <label className="block space-y-1.5 text-sm font-medium">
              <span>Columns</span>
              <Input value={selectedColumns} onChange={(event) => setSelectedColumns(event.target.value)}
                placeholder="ACCOUNT_ID, COMPANY_NAME" maxLength={2500} spellCheck={false} />
            </label>}
            <HttpCredentialPicker origin={origin} credentialId={credential} onChange={setCredential} />
            <div ref={previewRegion} tabIndex={-1} className="outline-none">
              {result && <ImportPreview rows={result.rows} fields={result.fields} selected={fields} paginated={!sheets} discoverFields={salesforce} onChange={setFields} />}
              {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
            </div>
          </fieldset>
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 sm:px-5">
          <Button type="button" variant="outline" disabled={busy || !validSource || !credential} onClick={() => {
            setFields(null);
            preview.mutate(config, {
              onSettled: () => requestAnimationFrame(() => previewRegion.current?.focus()),
            });
          }}>{preview.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Preview rows</Button>
          <Button type="button" variant="cta" disabled={busy || !canStart} onClick={() =>
            start.mutate({ name: name.trim(), config, max_rows: rowLimit, fields: fields ?? undefined }, { onSuccess: ({ list_id }) => onCreated(list_id) })
          }>{start.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Import rows</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
