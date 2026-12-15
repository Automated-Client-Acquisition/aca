import { useId } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDataTable, useDataTables, type ListColumn } from "@/hooks/useDataTables";

import {
  CROSS_TABLE_EDITABLE_TYPES, CROSS_TABLE_LOOKUP_MODES, CROSS_TABLE_ROUTE_MODES,
  type CrossTableColumnConfig, type LookupMode, type RouteConfig, type RouteMode,
} from "@/components/data-table/crossTableColumnConfig";

function ColumnSelect({ label, columns, value, onChange, all }: {
  label: string;
  columns: ListColumn[];
  value: string;
  onChange: (value: string) => void;
  all?: string;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-1.5">
      <span id={id} className="text-xs font-medium text-muted-foreground">{label}</span>
      <Select value={value || (all ? "__all" : "")} onValueChange={(next) => onChange(next === "__all" ? "" : next)}>
        <SelectTrigger aria-labelledby={id} className="h-8"><SelectValue placeholder="Choose a column" /></SelectTrigger>
        <SelectContent>
          {all && <SelectItem value="__all">{all}</SelectItem>}
          {value && !columns.some((column) => column.key === value) && <SelectItem value={value} disabled>Column unavailable</SelectItem>}
          {columns.map((column) => <SelectItem key={column.id} value={column.key}>{column.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function RouteMappings({ config, columns, destinations, onChange }: {
  config: RouteConfig;
  columns: ListColumn[];
  destinations: ListColumn[];
  onChange: (config: RouteConfig) => void;
}) {
  const remaining = destinations.filter((column) => !Object.prototype.hasOwnProperty.call(config.mapping, column.key));
  const mapField = (target: string, field: string) => onChange({ ...config, mapping: { ...config.mapping, [target]: field } });
  return (
    <div className="space-y-2.5 rounded-xl border p-3 shadow-sm">
      <h4 className="text-sm font-medium">Field mappings</h4>
      {Object.entries(config.mapping).map(([target, field]) => {
        const name = destinations.find((column) => column.key === target)?.name ?? target;
        return (
          <div className="flex items-end gap-2 rounded-lg bg-muted/40 p-2" key={target}>
            <div className="min-w-0 flex-1">
              {config.mode === "fan_out"
                ? <label className="block space-y-1">
                    <span className="break-all text-xs font-medium text-muted-foreground">{name} · item field</span>
                    <Input value={field} onChange={(event) => mapField(target, event.target.value)} placeholder="Exact field name" maxLength={1024} className="h-8" spellCheck={false} />
                  </label>
                : <ColumnSelect label={name} columns={columns} value={field} onChange={(value) => mapField(target, value)} />}
            </div>
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Remove mapping for ${name}`}
              onClick={() => {
                const mapping = { ...config.mapping };
                delete mapping[target];
                onChange({ ...config, mapping });
              }}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        );
      })}
      <Select value="" onValueChange={(target) => mapField(target, "")} disabled={!remaining.length || Object.keys(config.mapping).length >= 100}>
        <SelectTrigger aria-label="Add destination mapping" className="h-8">
          <span className="flex items-center gap-1.5"><Plus className="h-3.5 w-3.5" /><SelectValue placeholder="Add destination column" /></span>
        </SelectTrigger>
        <SelectContent>
          {remaining.map((column) => <SelectItem key={column.id} value={column.key}>{column.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CrossTableColumnEditor({ listId, config, onChange, columns }: {
  listId: string;
  config: CrossTableColumnConfig;
  onChange: (config: CrossTableColumnConfig) => void;
  columns: ListColumn[];
}) {
  const id = useId();
  const tables = useDataTables();
  const eligible = tables.data?.filter((table) => table.id !== listId) ?? [];
  const selected = eligible.find((table) => table.id === config.target_list_id);
  const target = useDataTable(selected?.id);
  const destinations = target.data?.columns ?? [];
  const editable = destinations.filter((column) => CROSS_TABLE_EDITABLE_TYPES.includes(column.type));

  function changeTable(target_list_id: string) {
    onChange(config.kind === "table_lookup"
      ? { ...config, target_list_id, target_key: "", result_key: "" }
      : { ...config, target_list_id, target_key: "", mapping: {} });
  }

  return (
    <>
      <div className="space-y-2.5 rounded-xl border p-3 shadow-sm">
        <h4 className="text-sm font-medium">Destination</h4>
        <div className="space-y-1.5">
          <span id={`${id}-table`} className="text-xs font-medium text-muted-foreground">Table</span>
          <Select value={config.target_list_id} onValueChange={changeTable} disabled={tables.isPending || !eligible.length}>
            <SelectTrigger aria-labelledby={`${id}-table`} className="h-8"><SelectValue placeholder="Choose a table" /></SelectTrigger>
            <SelectContent>
              {config.target_list_id && !selected && <SelectItem value={config.target_list_id} disabled>Table unavailable</SelectItem>}
              {eligible.map((table) => <SelectItem key={table.id} value={table.id}>{table.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {tables.isError && <p role="alert" className="text-xs text-destructive">Could not load tables.</p>}
        {tables.isSuccess && !eligible.length && <p className="text-xs text-muted-foreground">Create another table in this workspace first.</p>}
        {target.isError && <p role="alert" className="text-xs text-destructive">Could not load destination columns.</p>}
        {selected && target.isPending && <p className="text-xs text-muted-foreground">Loading destination columns…</p>}
      </div>
      {config.kind === "table_lookup" ? (
        <div className="space-y-3 rounded-xl border p-3 shadow-sm">
          <h4 className="text-sm font-medium">Match</h4>
          <div className="grid gap-3 min-[375px]:grid-cols-2">
            <ColumnSelect label="Source match column" columns={columns} value={config.source_key} onChange={(source_key) => onChange({ ...config, source_key })} />
            <ColumnSelect label="Destination match column" columns={destinations} value={config.target_key} onChange={(target_key) => onChange({ ...config, target_key })} />
            <div className="min-w-0 space-y-1.5">
              <span id={`${id}-lookup`} className="text-xs font-medium text-muted-foreground">Return</span>
              <Select value={config.mode} onValueChange={(mode: LookupMode) => onChange({ ...config, mode })}>
                <SelectTrigger aria-labelledby={`${id}-lookup`} className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>{CROSS_TABLE_LOOKUP_MODES.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {config.mode !== "count" && <ColumnSelect label="Destination result field" columns={destinations} value={config.result_key ?? ""}
              onChange={(result_key) => onChange({ ...config, result_key })} all="Whole row" />}
          </div>
          <p className="text-xs text-muted-foreground">Matches use exact values and types. All matching rows returns up to 100 matches.</p>
        </div>
      ) : (
        <>
          <div className="space-y-3 rounded-xl border p-3 shadow-sm">
            <h4 className="text-sm font-medium">Routing</h4>
            <div className="space-y-1.5">
              <span id={`${id}-route`} className="text-xs font-medium text-muted-foreground">Action</span>
              <Select value={config.mode} onValueChange={(mode: RouteMode) => onChange({
                ...config, mode, ...(mode === "fan_out" || config.mode === "fan_out" ? { source_key: "", mapping: {} } : {}),
              })}>
                <SelectTrigger aria-labelledby={`${id}-route`} className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>{CROSS_TABLE_ROUTE_MODES.map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {config.mode === "fan_out" && <ColumnSelect label="Source array column" columns={columns} value={config.source_key ?? ""}
              onChange={(source_key) => onChange({ ...config, source_key })} />}
            {config.mode === "upsert" && <ColumnSelect label="Destination upsert key" columns={editable} value={config.target_key ?? ""}
              onChange={(target_key) => onChange({ ...config, target_key })} />}
            <p className="text-xs text-muted-foreground">{config.mode === "fan_out"
              ? "Send up to 100 objects per source row. Map fields using their exact property names."
              : config.mode === "upsert" ? "The mapped key identifies one existing row. A new row is created when there’s no match."
              : "Each source row creates one copy. Running it again keeps the existing copy."}</p>
          </div>
          {!!selected && <RouteMappings config={config} columns={columns} destinations={editable} onChange={onChange} />}
        </>
      )}
    </>
  );
}
