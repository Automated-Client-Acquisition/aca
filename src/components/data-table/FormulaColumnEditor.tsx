import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { InsertColumnMenu } from "@/components/data-table/HttpHeaderFields";
import { Textarea } from "@/components/ui/textarea";
import type { ListColumn } from "@/hooks/useDataTables";

const EXPRESSION_LIMIT = 2_048;
const EXAMPLES = [
  { label: "Calculate a value", expression: "ROUND({{revenue}} / {{employees}}, 2)" },
  { label: "Classify a row", expression: 'IF({{employees}} >= 50, "Qualified", "Review")' },
  { label: "Choose the first nonblank value", expression: "COALESCE({{work_email}}, {{personal_email}})" },
  { label: "Combine text", expression: 'TRIM(CONCAT({{first_name}}, " ", {{last_name}}))' },
];

export function FormulaColumnEditor({ expression, onChange, columns }: {
  expression: string;
  onChange: (expression: string) => void;
  columns: ListColumn[];
}) {
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [limitExceeded, setLimitExceeded] = useState(false);

  function insertColumn(column: ListColumn) {
    const start = input.current?.selectionStart ?? expression.length;
    const end = input.current?.selectionEnd ?? start;
    const reference = `{{${column.key}}}`;
    const next = expression.slice(0, start) + reference + expression.slice(end);
    if (next.length > EXPRESSION_LIMIT) {
      setLimitExceeded(true);
      return;
    }
    setLimitExceeded(false);
    onChange(next);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(start + reference.length, start + reference.length);
    });
  }

  return (
    <div className="space-y-3 rounded-xl border p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">Expression</label>
        <InsertColumnMenu columns={columns} onSelect={insertColumn} />
      </div>
      <Textarea
        id={id}
        ref={input}
        value={expression}
        maxLength={EXPRESSION_LIMIT}
        aria-describedby={`${id}-help`}
        onChange={(event) => {
          setLimitExceeded(false);
          onChange(event.target.value);
        }}
        placeholder='IF({{employees}} >= 50, "Qualified", "Review")'
        className="min-h-24 font-mono text-xs"
        spellCheck={false}
      />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {expression.startsWith("STEPS\n")
          ? <>Use one expression per line after <code>STEPS</code>. Reference earlier results as <code>{"{{__step_1}}"}</code>.</>
          : "Insert columns to calculate a value for each row. Use quotes around text."}
      </p>
      {limitExceeded && <p role="alert" className="text-xs text-destructive">This reference would exceed the 2,048-character limit.</p>}
      <details className="group rounded-lg border p-2.5">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium [&::-webkit-details-marker]:hidden">
          Examples and functions
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <dl className="mt-2 space-y-2.5 text-xs">
          {EXAMPLES.map((example) => (
            <div key={example.label}>
              <dt className="font-medium">{example.label}</dt>
              <dd className="mt-0.5">
                <code className="break-all text-muted-foreground">{example.expression}</code>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-2.5 space-y-1.5 border-t pt-2.5 text-xs text-muted-foreground">
          <p>Text: <code>UPPER</code>, <code>LOWER</code>, <code>TRIM</code>, <code>LEN</code>, <code>TEXT</code>.</p>
          <p>Numbers: <code>NUMBER</code>, <code>ABS</code>, <code>ROUND</code>, <code>MIN</code>, <code>MAX</code>.</p>
          <p>Conditions: <code>IF</code>, <code>AND</code>, <code>OR</code>, <code>NOT</code>, <code>ISBLANK</code>.</p>
        </div>
      </details>
    </div>
  );
}
