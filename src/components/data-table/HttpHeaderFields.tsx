import { ChevronDown, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { ListColumn } from "@/hooks/useDataTables";
import { HTTP_HEADER_LIMIT, type HttpHeader } from "@/hooks/useTableHttpRequests";

export function InsertColumnMenu({ columns, onSelect }: {
  columns: ListColumn[];
  onSelect: (column: ListColumn) => void;
}) {
  if (!columns.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs">
          Insert column <ChevronDown className="h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-60 w-56 overflow-y-auto">
        {columns.map((column) => (
          <DropdownMenuItem key={column.id} onSelect={() => onSelect(column)}>
            <span className="truncate">{column.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function HeaderFields({ headers, onChange, columns, secret = false, disabled = false, allowEmpty = !secret }: {
  headers: HttpHeader[];
  onChange: (headers: HttpHeader[]) => void;
  columns?: ListColumn[];
  secret?: boolean;
  disabled?: boolean;
  allowEmpty?: boolean;
}) {
  const update = (index: number, patch: Partial<HttpHeader>) =>
    onChange(headers.map((header, i) => i === index ? { ...header, ...patch } : header));
  return (
    <div className="space-y-2">
      {headers.map((header, i) => (
        <div key={i} className="space-y-0.5">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-1.5">
            <label className="min-w-0 space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Header name</span>
              <Input value={header.name} onChange={(event) => update(i, { name: event.target.value })} placeholder={secret ? "Authorization" : "X-Request-Id"} className="h-8" maxLength={80} spellCheck={false} disabled={disabled} />
            </label>
            <label className="min-w-0 space-y-1">
              <span className="text-xs font-medium text-muted-foreground">Header value</span>
              <Input value={header.value} onChange={(event) => update(i, { value: event.target.value })} placeholder={secret ? "Bearer …" : "Value"} className="h-8" maxLength={2048} spellCheck={false} disabled={disabled} {...(secret ? { type: "password", autoComplete: "new-password" } : {})} />
            </label>
            <Button type="button" variant="ghost" size="icon" className="h-8 w-7" aria-label={`Remove header ${i + 1}`} disabled={disabled || (!allowEmpty && headers.length === 1)} onClick={() => onChange(headers.filter((_, n) => n !== i))}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          {columns && columns.length > 0 && (
            <div className="flex justify-end">
              <InsertColumnMenu columns={columns} onSelect={(column) => update(i, { value: `${header.value}{{${column.key}}}` })} />
            </div>
          )}
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={disabled || headers.length >= HTTP_HEADER_LIMIT}
        onClick={() => onChange([...headers, { name: "", value: "" }])}>
        <Plus className="h-3 w-3" /> Add header
      </Button>
    </div>
  );
}
