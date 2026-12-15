import { useRef, useState } from "react";
import { ListTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const FIELD_LABELS: Record<string, string> = {
  title: "Job title",
  company_url: "Company domain",
  employee_count: "Employees",
  has_email: "Email available",
  has_phone: "Phone available",
  employee_linkedin: "LinkedIn profile",
  company_linkedin: "Company LinkedIn",
  company_linked: "Company LinkedIn",
  bio_li: "Company LinkedIn description",
  linkedin_description: "LinkedIn description",
  website_markdown: "Website Markdown",
  website_text: "Website text",
  home_page_email: "Company website email",
  home_page_text: "Homepage text",
  home_page_text_snippet: "Homepage snippet",
  industry_linkedin: "LinkedIn industry",
};

const fieldLabel = (key: string) => FIELD_LABELS[key] ?? key
  .replace(/_/g, " ")
  .replace(/\b(?:url|id|hq|html)\b/g, (value) => value.toUpperCase())
  .replace(/^\w/, (value) => value.toUpperCase());

const isEmpty = (value: unknown) => value == null || value === "";

function fieldValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

export function FinderResultDetails({ row, name, kind }: {
  row: Record<string, unknown>;
  name: string;
  kind: "person" | "company";
}) {
  const [open, setOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const fields = open ? Object.entries(row).sort(([, a], [, b]) => Number(isEmpty(a)) - Number(isEmpty(b))) : [];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-label={`View details for ${name}`}
          className="ml-auto h-7 shrink-0 gap-1 px-2 text-xs" onClick={(event) => event.stopPropagation()}>
          <ListTree className="h-3.5 w-3.5" /> Details
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl"
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}>
        <SheetHeader className="shrink-0 border-b px-5 py-5 pr-12 text-left">
          <SheetTitle ref={heading} tabIndex={-1} className="break-words outline-none">{name}</SheetTitle>
          <SheetDescription>{kind === "company" ? "Company search result" : "People search result"}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5">
          <dl className="divide-y">
            {fields.map(([key, value]) => {
              const empty = isEmpty(value);
              const code = key === "website_markdown" || (value !== null && typeof value === "object");
              return (
                <div key={key} className="grid gap-1.5 py-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:gap-4">
                  <dt className="break-words text-xs font-medium text-muted-foreground" title={key}>{fieldLabel(key)}</dt>
                  <dd className="min-w-0 text-sm">
                    {empty ? <span className="text-muted-foreground">Unavailable</span> : code ? (
                      <pre tabIndex={0} aria-label={fieldLabel(key)}
                        className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted/60 p-2 text-xs">{fieldValue(value)}</pre>
                    ) : (
                      <span className="whitespace-pre-wrap break-words">{fieldValue(value)}</span>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </SheetContent>
    </Sheet>
  );
}
