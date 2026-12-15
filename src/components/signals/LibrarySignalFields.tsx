import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BandPicker } from "@/components/signals/BandPicker";
import { COUNTRY_OPTIONS, TYPE_COPY } from "@/lib/signals";
import { EMPLOYEE_BAND_OPTIONS } from "@/lib/icp-targeting-options";
import type { LibrarySignalFilters } from "@/hooks/useDataTables";
import { cn } from "@/lib/utils";

export const LIBRARY_TYPES = Object.entries(TYPE_COPY).filter(([k]) => k !== "all").map(([value, label]) => ({ value, label }));
const COUNTRIES = COUNTRY_OPTIONS.map((c) => ({ value: c.code, label: c.name }));

export const EMPTY_LIBRARY_FILTERS: LibrarySignalFilters = { types: [], countries: [], employee_bands: [], keywords: "" };

/** One line for a banner: "Funding, Hiring · US, FR · 11–50 employees". */
export function describeLibraryFilters(f: Partial<LibrarySignalFilters>): string {
  const parts = [
    f.types?.length ? f.types.map((t) => TYPE_COPY[t] ?? t).join(", ") : "Every signal type",
    f.countries?.length ? f.countries.join(", ") : "any country",
    f.employee_bands?.length ? `${f.employee_bands.join(", ")} employees` : null,
    f.keywords?.trim() ? `"${f.keywords.trim()}"` : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/** What to pull from the public signal library: types, countries, company size, keywords. */
export function LibrarySignalFields({ value, onChange }: { value: LibrarySignalFilters; onChange: (v: LibrarySignalFilters) => void }) {
  const set = <K extends keyof LibrarySignalFilters>(k: K, v: LibrarySignalFilters[K]) => onChange({ ...value, [k]: v });
  const toggleType = (t: string) => set("types", value.types.includes(t) ? value.types.filter((x) => x !== t) : [...value.types, t]);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label>Signals</Label>
        <div className="flex flex-wrap gap-1.5">
          {LIBRARY_TYPES.map((t) => {
            const on = value.types.includes(t.value);
            return (
              <button
                key={t.value}
                type="button"
                aria-pressed={on}
                onClick={() => toggleType(t.value)}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition",
                  on ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:bg-muted",
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">Pick none to get every type.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Countries</Label>
          <BandPicker options={COUNTRIES} selected={value.countries} onChange={(v) => set("countries", v)}
            emptyLabel="Any country" unit="countries" searchPlaceholder="Search countries" className="w-full" />
        </div>
        <div className="space-y-2">
          <Label>Company size</Label>
          <BandPicker options={EMPLOYEE_BAND_OPTIONS} selected={value.employee_bands} onChange={(v) => set("employee_bands", v)}
            emptyLabel="Any size" unit="sizes" searchPlaceholder="Search sizes" className="w-full" />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="lib-keywords">Keywords</Label>
        <Input id="lib-keywords" value={value.keywords} onChange={(e) => set("keywords", e.target.value)} placeholder="fintech, cybersecurity, Series A" />
        <p className="text-xs text-muted-foreground">Optional. Comma-separated; a signal matches if its company, headline or industry has any of them.</p>
      </div>
    </div>
  );
}
