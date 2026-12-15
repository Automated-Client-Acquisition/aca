import { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo, type ReactNode } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  Cpu,
  Database,
  FileText,
  Globe2,
  Hash,
  HelpCircle,
  Layers,
  ListFilter,
  ListPlus,
  Loader2,
  Mail,
  MailCheck,
  MapPin,
  Megaphone,
  Plus,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useFilterOptions,
  formatSeniority,
  formatDepartment,
  COMPANY_SIZE_OPTIONS,
} from "@/hooks/useFilterOptions";
import { useProducts } from "@/hooks/useProducts";
import { useCustomFieldDefs } from "@/hooks/useCustomFieldDefs";

export const REVENUE_MODEL_OPTIONS = [
  { value: "SaaS", label: "SaaS" },
  { value: "Services", label: "Services" },
  { value: "Product", label: "Product" },
  { value: "Marketplace", label: "Marketplace" },
  { value: "Hybrid", label: "Hybrid" },
];

import type {
  EmailQuality,
  EmailType,
  EnrichmentFilters,
} from "@/types/enrichment-filters";

// Re-export so existing imports from this file keep working. The canonical
// definitions live in src/types/enrichment-filters.ts (shared by both filter
// engines — see the drift-guard note there).
export type { EmailQuality, EmailType, EnrichmentFilters };

export const EMAIL_QUALITY_OPTIONS: Array<{
  value: EmailQuality;
  label: string;
  description: string;
}> = [
  { value: 'clean', label: 'Clean', description: 'Verified valid, deliverable' },
  { value: 'risky', label: 'Risky', description: 'Catch-all, role, or free' },
  { value: 'failed', label: 'Failed', description: 'Invalid, disposable, spam-trap' },
  { value: 'unverified', label: 'Unverified', description: 'Never checked' },
];

export const EMAIL_TYPE_OPTIONS: Array<{ value: EmailType; label: string }> = [
  { value: 'business', label: 'Business' },
  { value: 'personal', label: 'Personal' },
];

const EMAIL_QUALITY_DOT: Record<EmailQuality, string> = {
  clean: "bg-emerald-500",
  risky: "bg-amber-500",
  failed: "bg-red-500",
  unverified: "bg-muted-foreground/40",
};

const AI_STATUS_OPTIONS = [
  { value: "analyzed", label: "Analyzed" },
  { value: "not_analyzed", label: "Not analyzed" },
  { value: "analyzing", label: "Analyzing" },
  { value: "failed", label: "Failed" },
  { value: "no_data", label: "No data" },
] as const;

const FIREWALL_OPTIONS = [
  { value: "behind", label: "Behind a firewall" },
  { value: "clear", label: "No firewall" },
  { value: "unchecked", label: "Not checked" },
] as const;

const EMPLOYEE_PRESETS: Array<{ label: string; min?: number; max?: number }> = [
  { label: "1–10", min: 1, max: 10 },
  { label: "11–50", min: 11, max: 50 },
  { label: "51–200", min: 51, max: 200 },
  { label: "201–1k", min: 201, max: 1000 },
  { label: "1k+", min: 1000 },
];

// ─────────────────────────────────────────────────────────────────────────────
// Field registry. Every filter is one row: Where [field] [operator] [value].
// `keys` are the EnrichmentFilters keys the row owns (hidden check + clearing).
// ─────────────────────────────────────────────────────────────────────────────

type FieldId =
  | "industries" | "employees" | "companySizes" | "countries" | "cities" | "revenueModels" | "isB2b"
  | "seniorities" | "departments"
  | "icp" | "dm" | "hasOutboundMotion" | "hiringSalesRoles" | "cq"
  | "runsAds" | "detectedTechnologies" | "excludedTechnologies" | "technologies"
  | "hasEmail" | "emailVerified" | "emailQuality" | "emailType" | "minEmailConfidence" | "segFirewall"
  | "hasEnrichmentData" | "hasNotionUrl" | "aiAnalysisStatus" | "cf";

type GroupId = "Company" | "Person" | "Fit" | "Website" | "Email" | "Data";

interface FieldDef {
  id: FieldId;
  label: string;
  group: GroupId;
  icon: LucideIcon;
  keys: Array<keyof EnrichmentFilters>;
  /** Shown only while it holds a value (old saved filters); never offered in the picker. */
  legacy?: boolean;
  /** Can hold several rows (custom questions / custom fields). */
  multi?: boolean;
}

const FIELDS: FieldDef[] = [
  { id: "industries", label: "Industry", group: "Company", icon: Briefcase, keys: ["industries"] },
  { id: "employees", label: "Employees", group: "Company", icon: Users, keys: ["minEmployeeCount", "maxEmployeeCount"] },
  { id: "companySizes", label: "Size band (legacy)", group: "Company", icon: Users, keys: ["companySizes"], legacy: true },
  { id: "countries", label: "Country", group: "Company", icon: Globe2, keys: ["countries"] },
  { id: "cities", label: "City", group: "Company", icon: MapPin, keys: ["cities"] },
  { id: "revenueModels", label: "Revenue model", group: "Company", icon: TrendingUp, keys: ["revenueModels"] },
  { id: "isB2b", label: "Sells to", group: "Company", icon: Building2, keys: ["isB2b"] },
  { id: "seniorities", label: "Seniority", group: "Person", icon: Layers, keys: ["seniorities"] },
  { id: "departments", label: "Department", group: "Person", icon: UserCheck, keys: ["departments"] },
  { id: "icp", label: "ICP score", group: "Fit", icon: Target, keys: ["icpProductId", "minIcpScore", "maxIcpScore"] },
  { id: "dm", label: "Decision-maker fit", group: "Fit", icon: UserCheck, keys: ["minDmScore", "maxDmScore"] },
  { id: "hasOutboundMotion", label: "Outbound motion", group: "Fit", icon: Megaphone, keys: ["hasOutboundMotion"] },
  { id: "hiringSalesRoles", label: "Hiring sales roles", group: "Fit", icon: Sparkles, keys: ["hiringSalesRoles"] },
  { id: "cq", label: "Custom question", group: "Fit", icon: HelpCircle, keys: ["customQuestions"], multi: true },
  { id: "runsAds", label: "Paid ads", group: "Website", icon: Megaphone, keys: ["runsAds"] },
  { id: "detectedTechnologies", label: "Uses technology", group: "Website", icon: Cpu, keys: ["detectedTechnologies", "detectedTechMatchAll"] },
  { id: "excludedTechnologies", label: "Doesn't use technology", group: "Website", icon: Cpu, keys: ["excludedTechnologies"] },
  { id: "technologies", label: "Tech stack (legacy)", group: "Website", icon: Cpu, keys: ["technologies"], legacy: true },
  { id: "hasEmail", label: "Email address", group: "Email", icon: Mail, keys: ["hasEmail"] },
  { id: "emailQuality", label: "Email status", group: "Email", icon: MailCheck, keys: ["emailQuality"] },
  { id: "emailVerified", label: "Email verification", group: "Email", icon: MailCheck, keys: ["emailVerified"] },
  { id: "emailType", label: "Email type", group: "Email", icon: Mail, keys: ["emailType"] },
  { id: "minEmailConfidence", label: "Email confidence", group: "Email", icon: Hash, keys: ["minEmailConfidence"] },
  { id: "segFirewall", label: "Email firewall", group: "Email", icon: ShieldAlert, keys: ["segFirewall"] },
  { id: "hasEnrichmentData", label: "Enrichment data", group: "Data", icon: Database, keys: ["hasEnrichmentData"] },
  { id: "aiAnalysisStatus", label: "AI analysis", group: "Data", icon: Cpu, keys: ["aiAnalysisStatus"] },
  { id: "hasNotionUrl", label: "Notion page", group: "Data", icon: FileText, keys: ["hasNotionUrl"] },
  { id: "cf", label: "Custom field", group: "Data", icon: ListPlus, keys: ["customFieldConditions"], multi: true },
];

/** True when the panel is too narrow for one-line rows; the value then drops under the field. */
const NarrowContext = createContext(false);

const FIELD_BY_ID = Object.fromEntries(FIELDS.map((f) => [f.id, f])) as Record<FieldId, FieldDef>;
const GROUP_ORDER: GroupId[] = ["Company", "Person", "Fit", "Website", "Email", "Data"];

function isFieldActive(id: FieldId, f: EnrichmentFilters): boolean {
  switch (id) {
    case "industries": return !!f.industries?.length;
    case "employees": return f.minEmployeeCount !== undefined || f.maxEmployeeCount !== undefined;
    case "companySizes": return !!f.companySizes?.length;
    case "countries": return !!f.countries?.length;
    case "cities": return !!f.cities?.length;
    case "revenueModels": return !!f.revenueModels?.length;
    case "isB2b": return f.isB2b !== undefined;
    case "seniorities": return !!f.seniorities?.length;
    case "departments": return !!f.departments?.length;
    case "icp": return !!f.icpProductId;
    case "dm": return !!f.icpProductId && ((f.minDmScore ?? 0) > 0 || (f.maxDmScore ?? 100) < 100);
    case "hasOutboundMotion": return f.hasOutboundMotion !== undefined;
    case "hiringSalesRoles": return f.hiringSalesRoles !== undefined;
    case "cq": return !!f.customQuestions?.length;
    case "runsAds": return f.runsAds !== undefined;
    case "detectedTechnologies": return !!f.detectedTechnologies?.length;
    case "excludedTechnologies": return !!f.excludedTechnologies?.length;
    case "technologies": return !!f.technologies?.length;
    case "hasEmail": return f.hasEmail !== undefined;
    case "emailVerified": return f.emailVerified !== undefined;
    case "emailQuality": return !!f.emailQuality?.length;
    case "emailType": return !!f.emailType;
    case "minEmailConfidence": return (f.minEmailConfidence ?? 0) > 0;
    case "segFirewall": return !!f.segFirewall;
    case "hasEnrichmentData": return f.hasEnrichmentData !== undefined;
    case "aiAnalysisStatus": return !!f.aiAnalysisStatus;
    case "hasNotionUrl": return f.hasNotionUrl !== undefined;
    case "cf": return !!f.customFieldConditions?.length;
  }
}

/** Filters with every key of a field cleared. ICP also clears the DM range that depends on it. */
function clearField(id: FieldId, f: EnrichmentFilters): EnrichmentFilters {
  const next = { ...f };
  const keys = id === "icp" ? [...FIELD_BY_ID.icp.keys, ...FIELD_BY_ID.dm.keys] : FIELD_BY_ID[id].keys;
  for (const k of keys) delete next[k];
  return next;
}

const listSummary = (values: string[], fmt: (v: string) => string = (v) => v) =>
  values.length <= 2 ? values.map(fmt).join(", ") : `${values.slice(0, 2).map(fmt).join(", ")} +${values.length - 2}`;

interface AdvancedFiltersProps {
  filters: EnrichmentFilters;
  onChange: (filters: EnrichmentFilters) => void;
  className?: string;
  /** Expand the panel on mount (e.g. lead-list outreach flow where the filter IS the audience). */
  defaultOpen?: boolean;
  /** Hide specific fields' controls/chips — used by the smart-list builder,
   *  whose membership engine only evaluates a subset of the enrichment fields.
   *  A field left in here never renders and is excluded from the active count. */
  hiddenFields?: ReadonlyArray<keyof EnrichmentFilters>;
  /** Render only the filter rows, always open, with no "Filters" toggle (the host owns the trigger). */
  bare?: boolean;
}

export function AdvancedFilters({
  filters,
  onChange,
  className,
  defaultOpen = false,
  hiddenFields,
  bare = false,
}: AdvancedFiltersProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const { data: filterOptions, isLoading } = useFilterOptions();
  const { products } = useProducts();
  const { data: customFieldDefs } = useCustomFieldDefs();

  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const panelRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const el = panelRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < 680));
    ro.observe(el);
    return () => ro.disconnect();
  });

  const hidden = useMemo(() => new Set(hiddenFields ?? []), [hiddenFields]);

  // Deduped union of every product's custom analysis questions (answers are stored by question text)
  const customQuestionOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of products || []) {
      for (const q of p.analysis_questions || []) {
        const t = q?.trim();
        if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  }, [products]);

  const isFieldHidden = useCallback(
    (id: FieldId) => FIELD_BY_ID[id].keys.every((k) => hidden.has(k)),
    [hidden]
  );

  /** Can this field be added from the picker right now? */
  const isFieldAvailable = (id: FieldId): boolean => {
    if (isFieldHidden(id) || FIELD_BY_ID[id].legacy) return false;
    if (id === "icp") return (products?.length ?? 0) > 0;
    if (id === "cq") return customQuestionOptions.length > (filters.customQuestions?.length ?? 0);
    if (id === "cf") return (customFieldDefs?.length ?? 0) > (filters.customFieldConditions?.length ?? 0);
    return true;
  };

  // Rows the user added but has not given a value yet. They live only here,
  // the filter object has nothing for them until a value is picked.
  const [pending, setPending] = useState<FieldId[]>([]);
  // Order rows were added in, so a new row lands at the bottom (Clay-style).
  const [order, setOrder] = useState<FieldId[]>([]);
  const [justAdded, setJustAdded] = useState<FieldId | null>(null);

  const activeIds = useMemo(
    () => FIELDS.map((f) => f.id).filter((id) => !isFieldHidden(id) && isFieldActive(id, filters)),
    [filters, isFieldHidden]
  );

  const rowIds = useMemo(() => {
    const visible = new Set<FieldId>([...activeIds, ...pending.filter((id) => !isFieldHidden(id))]);
    const ordered = order.filter((id) => visible.has(id));
    for (const id of activeIds) if (!ordered.includes(id)) ordered.push(id);
    for (const id of pending) if (visible.has(id) && !ordered.includes(id)) ordered.push(id);
    return ordered;
  }, [activeIds, pending, order, isFieldHidden]);

  // A pending row that got a value is no longer pending.
  useEffect(() => {
    if (pending.some((id) => isFieldActive(id, filters))) {
      setPending((p) => p.filter((id) => !isFieldActive(id, filters)));
    }
  }, [filters, pending]);

  const conditionCount =
    activeIds.filter((id) => id !== "cq" && id !== "cf").length +
    (activeIds.includes("cq") ? filters.customQuestions!.length : 0) +
    (activeIds.includes("cf") ? filters.customFieldConditions!.length : 0);

  const set = (patch: Partial<EnrichmentFilters>) => onChange({ ...filtersRef.current, ...patch });

  const toggleIn = <K extends keyof EnrichmentFilters>(key: K, value: string) => {
    const current = (filtersRef.current[key] as string[] | undefined) ?? [];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    set({ [key]: next.length ? next : undefined } as Partial<EnrichmentFilters>);
  };

  const addField = (id: FieldId) => {
    setOrder((o) => (o.includes(id) ? o : [...o, id]));
    setJustAdded(id);
    const f = filtersRef.current;
    // Fields whose first value is obvious get it straight away.
    switch (id) {
      case "cq": {
        const used = new Set((f.customQuestions ?? []).map((c) => c.question));
        const q = customQuestionOptions.find((x) => !used.has(x));
        if (q) set({ customQuestions: [...(f.customQuestions ?? []), { question: q, minScore: 75 }] });
        return;
      }
      case "cf": {
        const used = new Set((f.customFieldConditions ?? []).map((c) => c.fieldKey));
        const def = (customFieldDefs ?? []).find((d) => !used.has(d.field_key));
        if (def) set({ customFieldConditions: [...(f.customFieldConditions ?? []), { fieldKey: def.field_key, operator: "has_value" }] });
        return;
      }
      case "isB2b": return set({ isB2b: true });
      case "runsAds": return set({ runsAds: true });
      case "hasEmail": return set({ hasEmail: true });
      case "emailVerified": return set({ emailVerified: true });
      case "hasOutboundMotion": return set({ hasOutboundMotion: true });
      case "hiringSalesRoles": return set({ hiringSalesRoles: true });
      case "hasEnrichmentData": return set({ hasEnrichmentData: true });
      case "hasNotionUrl": return set({ hasNotionUrl: true });
      case "minEmailConfidence": return set({ minEmailConfidence: 70 });
      case "dm": return set({ minDmScore: 50 });
      case "icp":
        if ((products?.length ?? 0) === 1) return set({ icpProductId: products![0].id, minIcpScore: 70 });
        break;
    }
    setPending((p) => (p.includes(id) ? p : [...p, id]));
  };

  const removeField = (id: FieldId) => {
    setPending((p) => p.filter((x) => x !== id));
    setOrder((o) => o.filter((x) => x !== id));
    if (isFieldActive(id, filtersRef.current)) onChange(clearField(id, filtersRef.current));
  };

  const replaceField = (from: FieldId, to: FieldId) => {
    if (from === to) return;
    setPending((p) => p.filter((x) => x !== from));
    setOrder((o) => o.map((x) => (x === from ? to : x)));
    const cleared = clearField(from, filtersRef.current);
    filtersRef.current = cleared;
    onChange(cleared);
    addField(to);
  };

  const clearAll = () => {
    setPending([]);
    setOrder([]);
    onChange({});
  };

  // ── Row value editors ──
  const renderRow = (id: FieldId, index: number): ReactNode[] => {
    const autoOpen = justAdded === id;
    const prefix = (i: number) => (i === 0 ? "Where" : "and");
    const fieldPicker = (
      <FieldPicker
        current={id}
        isAvailable={(fid) => fid === id || (isFieldAvailable(fid) && (FIELD_BY_ID[fid].multi || !rowIds.includes(fid)))}
        onPick={(to) => replaceField(id, to)}
        disabledReason={(fid) => (fid === "dm" && !filters.icpProductId ? "Add an ICP score first" : undefined)}
      />
    );
    const row = (key: string, i: number, op: ReactNode, value: ReactNode, onRemove: () => void, picker = fieldPicker) => (
      <RuleRow key={key} prefix={prefix(i)} field={picker} operator={op} value={value} onRemove={onRemove} />
    );
    const multi = (key: keyof EnrichmentFilters, options: Array<{ value: string; label: string }>, placeholder: string) => (
      <MultiValue
        options={options}
        selected={(filters[key] as string[] | undefined) ?? []}
        onToggle={(v) => toggleIn(key, v)}
        onClear={() => set({ [key]: undefined } as Partial<EnrichmentFilters>)}
        placeholder={placeholder}
        defaultOpen={autoOpen}
      />
    );
    const remove = () => removeField(id);

    switch (id) {
      case "industries":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("industries", (filterOptions?.industries ?? []).map((v) => ({ value: v, label: v })), "Pick industries"), remove)];
      case "countries":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("countries", (filterOptions?.countries ?? []).map((v) => ({ value: v, label: v })), "Pick countries"), remove)];
      case "cities":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("cities", (filterOptions?.cities ?? []).map((v) => ({ value: v, label: v })), "Pick cities"), remove)];
      case "revenueModels":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("revenueModels", REVENUE_MODEL_OPTIONS, "Pick revenue models"), remove)];
      case "companySizes":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("companySizes", COMPANY_SIZE_OPTIONS, "Legacy size bands"), remove)];
      case "seniorities":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("seniorities", (filterOptions?.seniorities ?? []).map((v) => ({ value: v, label: formatSeniority(v) })), "Pick seniority levels"), remove)];
      case "departments":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("departments", (filterOptions?.departments ?? []).map((v) => ({ value: v, label: formatDepartment(v) })), "Pick departments"), remove)];
      case "technologies":
        return [row(id, index, <OpLabel>is any of</OpLabel>, multi("technologies", (filters.technologies ?? []).map((v) => ({ value: v, label: v })), "Technologies"), remove)];
      case "excludedTechnologies":
        return [row(id, index, <OpLabel>none of</OpLabel>, multi("excludedTechnologies", (filterOptions?.detectedTechnologies ?? []).map((v) => ({ value: v, label: v })), "e.g. Meta Pixel"), remove)];
      case "detectedTechnologies":
        return [row(
          id,
          index,
          <OpSelect
            value={filters.detectedTechMatchAll ? "all" : "any"}
            options={[{ value: "any", label: "any of" }, { value: "all", label: "all of" }]}
            onChange={(v) => set({ detectedTechMatchAll: v === "all" ? true : undefined })}
          />,
          multi("detectedTechnologies", (filterOptions?.detectedTechnologies ?? []).map((v) => ({ value: v, label: v })), "e.g. HubSpot, TikTok Pixel"),
          remove
        )];
      case "employees":
      {
        const preset = EMPLOYEE_PRESETS.find((p) => p.min === filters.minEmployeeCount && p.max === filters.maxEmployeeCount);
        return [row(id, index, (
          <OpSelect
            value={preset?.label ?? "between"}
            options={[{ value: "between", label: "between" }, ...EMPLOYEE_PRESETS.map((p) => ({ value: p.label, label: `is ${p.label}` }))]}
            onChange={(v) => {
              const p = EMPLOYEE_PRESETS.find((x) => x.label === v);
              if (p) set({ minEmployeeCount: p.min, maxEmployeeCount: p.max });
            }}
          />
        ), (
          <EmployeeRange
            min={filters.minEmployeeCount}
            max={filters.maxEmployeeCount}
            onChange={(min, max) => set({ minEmployeeCount: min, maxEmployeeCount: max })}
            autoFocus={autoOpen}
          />
        ), remove)];
      }
      case "isB2b":
        return [row(id, index, <OpLabel>is</OpLabel>, (
          <Segmented
            value={filters.isB2b === false ? "b2c" : "b2b"}
            options={[{ value: "b2b", label: "Businesses (B2B)" }, { value: "b2c", label: "Consumers (B2C)" }]}
            onChange={(v) => set({ isB2b: v === "b2b" })}
          />
        ), remove)];
      case "runsAds":
      case "hasEmail":
      case "hasEnrichmentData":
      case "hasNotionUrl": {
        const labels: Record<string, [string, string]> = {
          runsAds: ["are running", "are not running"],
          hasEmail: ["exists", "is missing"],
          hasEnrichmentData: ["exists", "is missing"],
          hasNotionUrl: ["exists", "is missing"],
        };
        const val = filters[id] as boolean | undefined;
        return [row(id, index, (
          <OpSelect
            value={val === false ? "no" : "yes"}
            options={[{ value: "yes", label: labels[id][0] }, { value: "no", label: labels[id][1] }]}
            onChange={(v) => set({ [id]: v === "yes" } as Partial<EnrichmentFilters>)}
          />
        ), null, remove)];
      }
      case "emailVerified":
        return [row(id, index, <OpLabel>is verified</OpLabel>, null, remove)];
      case "hasOutboundMotion":
        return [row(id, index, <OpLabel>is detected</OpLabel>, null, remove)];
      case "hiringSalesRoles":
        return [row(id, index, <OpLabel>is true</OpLabel>, null, remove)];
      case "emailQuality":
        return [row(id, index, <OpLabel>is any of</OpLabel>, (
          <MultiValue
            options={EMAIL_QUALITY_OPTIONS.map((o) => ({ value: o.value, label: o.label, hint: o.description, dot: EMAIL_QUALITY_DOT[o.value] }))}
            selected={filters.emailQuality ?? []}
            onToggle={(v) => toggleIn("emailQuality", v)}
            onClear={() => set({ emailQuality: undefined })}
            placeholder="Pick statuses"
            defaultOpen={autoOpen}
            searchable={false}
          />
        ), remove)];
      case "emailType":
        return [row(id, index, <OpLabel>is</OpLabel>, (
          <Segmented
            value={filters.emailType ?? ""}
            options={EMAIL_TYPE_OPTIONS}
            onChange={(v) => set({ emailType: v as EmailType })}
          />
        ), remove)];
      case "segFirewall":
        return [row(id, index, <OpLabel>is</OpLabel>, (
          <ValueSelect
            value={filters.segFirewall}
            options={FIREWALL_OPTIONS}
            placeholder="Pick a state"
            onChange={(v) => set({ segFirewall: v as EnrichmentFilters["segFirewall"] })}
            defaultOpen={autoOpen}
          />
        ), remove)];
      case "aiAnalysisStatus":
        return [row(id, index, <OpLabel>is</OpLabel>, (
          <ValueSelect
            value={filters.aiAnalysisStatus}
            options={AI_STATUS_OPTIONS}
            placeholder="Pick a status"
            onChange={(v) => set({ aiAnalysisStatus: v as EnrichmentFilters["aiAnalysisStatus"] })}
            defaultOpen={autoOpen}
          />
        ), remove)];
      case "minEmailConfidence":
        return [row(id, index, <OpLabel>at least</OpLabel>, (
          <ScoreSlider
            value={[filters.minEmailConfidence ?? 0]}
            step={10}
            format={([a]) => `${a}%`}
            onCommit={([a]) => set({ minEmailConfidence: a > 0 ? a : undefined })}
          />
        ), remove)];
      case "icp":
        return [row(id, index, (
          <ValueSelect
            value={filters.icpProductId}
            options={(products ?? []).map((p) => ({ value: p.id, label: p.name }))}
            placeholder="for product…"
            onChange={(v) => set({ icpProductId: v, minDmScore: undefined, maxDmScore: undefined })}
            defaultOpen={autoOpen}
            prefix="for"
          />
        ), filters.icpProductId ? (
          <ScoreSlider
            value={[filters.minIcpScore ?? 0, filters.maxIcpScore ?? 100]}
            step={5}
            format={([a, b]) => (a === 0 && b === 100 ? "Any score" : `${a}–${b}`)}
            onCommit={([a, b]) => set({ minIcpScore: a > 0 ? a : undefined, maxIcpScore: b < 100 ? b : undefined })}
          />
        ) : <PendingHint>Pick a product to score against</PendingHint>, remove)];
      case "dm":
        return [row(id, index, <OpLabel>between</OpLabel>, (
          <ScoreSlider
            value={[filters.minDmScore ?? 0, filters.maxDmScore ?? 100]}
            step={5}
            format={([a, b]) => `${a}–${b}`}
            onCommit={([a, b]) => set({ minDmScore: a > 0 ? a : undefined, maxDmScore: b < 100 ? b : undefined })}
          />
        ), remove)];
      case "cq": {
        const conds = filters.customQuestions ?? [];
        return conds.map((cond, i) => {
          const update = (patch: Partial<{ question: string; minScore?: number }>) =>
            set({ customQuestions: conds.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
          const removeOne = () => {
            const list = conds.filter((_, j) => j !== i);
            set({ customQuestions: list.length ? list : undefined });
          };
          return row(
            `cq-${i}`,
            index + i,
            <ValueSelect
              value={cond.question}
              options={customQuestionOptions.map((q) => ({ value: q, label: q }))}
              placeholder="Pick a question"
              onChange={(v) => update({ question: v })}
              wide
            />,
            <OpSelect
              value={String(cond.minScore ?? 0)}
              options={[
                { value: "0", label: "any answer" },
                { value: "25", label: "scores ≥ 25" },
                { value: "50", label: "scores ≥ 50" },
                { value: "75", label: "scores ≥ 75" },
                { value: "90", label: "scores ≥ 90" },
              ]}
              onChange={(v) => update({ minScore: Number(v) > 0 ? Number(v) : undefined })}
            />,
            removeOne,
            i === 0 ? fieldPicker : <FieldChip id="cq" />
          );
        });
      }
      case "cf": {
        const conds = filters.customFieldConditions ?? [];
        const defs = customFieldDefs ?? [];
        return conds.map((cond, i) => {
          type CfPatch = Partial<{ fieldKey: string; operator: "equals" | "contains" | "has_value" | "is_empty"; value?: string }>;
          const update = (patch: CfPatch) =>
            set({ customFieldConditions: conds.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
          const removeOne = () => {
            const list = conds.filter((_, j) => j !== i);
            set({ customFieldConditions: list.length ? list : undefined });
          };
          const needsValue = cond.operator === "equals" || cond.operator === "contains";
          return (
            <RuleRow
              key={`cf-${i}`}
              prefix={prefix(index + i)}
              field={
                <ValueSelect
                  value={cond.fieldKey}
                  options={defs.map((d) => ({ value: d.field_key, label: d.display_name }))}
                  placeholder="Pick a field"
                  onChange={(v) => update({ fieldKey: v })}
                  icon={ListPlus}
                  className="w-full"
                />
              }
              operator={
                <OpSelect
                  value={cond.operator}
                  options={[
                    { value: "has_value", label: "has a value" },
                    { value: "is_empty", label: "is empty" },
                    { value: "equals", label: "is" },
                    { value: "contains", label: "contains" },
                  ]}
                  onChange={(v) => update({ operator: v as CfPatch["operator"] })}
                />
              }
              value={needsValue ? (
                <Input
                  value={cond.value || ""}
                  onChange={(e) => update({ value: e.target.value })}
                  placeholder="Type a value"
                  className="h-8 text-sm"
                />
              ) : null}
              onRemove={removeOne}
            />
          );
        });
      }
    }
  };

  const rows: ReactNode[] = [];
  for (const id of rowIds) rows.push(...renderRow(id, rows.length));

  // One-shot: let the newly added row open its value picker, then forget it.
  useEffect(() => {
    if (justAdded) {
      const t = setTimeout(() => setJustAdded(null), 50);
      return () => clearTimeout(t);
    }
  }, [justAdded]);

  const panel = (
    <NarrowContext.Provider value={narrow}>
    <div ref={panelRef} className="rounded-xl border bg-card shadow-sm">
      {isLoading ? (
        <div className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading filter values…
        </div>
      ) : (
        <>
          <div className="p-2">
            {rows.length > 0 ? (
              <div className="space-y-1">{rows}</div>
            ) : (
              <div className="flex items-center gap-3 px-2 py-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <ListFilter className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium">No filters yet</p>
                  <p className="text-xs text-muted-foreground">Add a filter to narrow this down by company, role, fit or email.</p>
                </div>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 border-t px-2 py-2">
            <AddFilterMenu
              isAvailable={(id) => isFieldAvailable(id) && (FIELD_BY_ID[id].multi || !rowIds.includes(id))}
              disabledReason={(id) => (id === "dm" && !filters.icpProductId ? "Add an ICP score first" : undefined)}
              onPick={addField}
            />
            <span className="flex-1" />
            {(rows.length > 0) && (
              <Button type="button" variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={clearAll}>
                Clear all
              </Button>
            )}
          </div>
        </>
      )}
    </div>
    </NarrowContext.Provider>
  );

  if (bare) return <div className={className}>{panel}</div>;

  return (
    <div className={cn("space-y-3", className)}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setIsOpen((o) => !o)}
        aria-expanded={isOpen}
        className={cn("gap-2", conditionCount > 0 && "border-foreground/30 bg-foreground/[0.03]")}
      >
        <ListFilter className="h-4 w-4" />
        Filters
        {conditionCount > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 text-[11px] font-semibold tabular-nums text-background">
            {conditionCount}
          </span>
        )}
        <ChevronDown className={cn("h-4 w-4 opacity-60 transition-transform", isOpen && "rotate-180")} />
      </Button>

      {isOpen ? panel : conditionCount > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeIds.map((id) => (
            <SummaryChip
              key={id}
              label={FIELD_BY_ID[id].label}
              value={summarize(id, filters, { products, customFieldDefs })}
              onOpen={() => setIsOpen(true)}
              onRemove={() => removeField(id)}
            />
          ))}
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={clearAll}>
            Clear all
          </Button>
        </div>
      )}
    </div>
  );
}

function summarize(
  id: FieldId,
  f: EnrichmentFilters,
  ctx: { products?: Array<{ id: string; name: string }>; customFieldDefs?: Array<{ field_key: string; display_name: string }> }
): string {
  switch (id) {
    case "industries": return listSummary(f.industries!);
    case "countries": return listSummary(f.countries!);
    case "cities": return listSummary(f.cities!);
    case "revenueModels": return listSummary(f.revenueModels!);
    case "companySizes": return listSummary(f.companySizes!);
    case "seniorities": return listSummary(f.seniorities!, formatSeniority);
    case "departments": return listSummary(f.departments!, formatDepartment);
    case "technologies": return listSummary(f.technologies!);
    case "detectedTechnologies": return (f.detectedTechMatchAll ? "all of " : "") + listSummary(f.detectedTechnologies!);
    case "excludedTechnologies": return listSummary(f.excludedTechnologies!);
    case "employees": {
      const { minEmployeeCount: a, maxEmployeeCount: b } = f;
      return a !== undefined && b !== undefined ? `${a.toLocaleString()}–${b.toLocaleString()}` : a !== undefined ? `${a.toLocaleString()}+` : `up to ${b!.toLocaleString()}`;
    }
    case "isB2b": return f.isB2b ? "B2B" : "B2C";
    case "icp": {
      const name = ctx.products?.find((p) => p.id === f.icpProductId)?.name ?? "Product";
      return f.minIcpScore || f.maxIcpScore ? `${name} ${f.minIcpScore ?? 0}–${f.maxIcpScore ?? 100}` : name;
    }
    case "dm": return `${f.minDmScore ?? 0}–${f.maxDmScore ?? 100}`;
    case "hasOutboundMotion": return "detected";
    case "hiringSalesRoles": return "yes";
    case "cq": return `${f.customQuestions!.length} condition${f.customQuestions!.length === 1 ? "" : "s"}`;
    case "cf": return `${f.customFieldConditions!.length} condition${f.customFieldConditions!.length === 1 ? "" : "s"}`;
    case "runsAds": return f.runsAds ? "running" : "not running";
    case "hasEmail": return f.hasEmail ? "exists" : "missing";
    case "hasEnrichmentData": return f.hasEnrichmentData ? "exists" : "missing";
    case "hasNotionUrl": return f.hasNotionUrl ? "exists" : "missing";
    case "emailVerified": return f.emailVerified ? "verified" : "not verified";
    case "emailQuality": return listSummary(f.emailQuality!, (v) => EMAIL_QUALITY_OPTIONS.find((o) => o.value === v)?.label ?? v);
    case "emailType": return EMAIL_TYPE_OPTIONS.find((o) => o.value === f.emailType)?.label ?? String(f.emailType);
    case "minEmailConfidence": return `≥ ${f.minEmailConfidence}%`;
    case "segFirewall": return FIREWALL_OPTIONS.find((o) => o.value === f.segFirewall)?.label ?? String(f.segFirewall);
    case "aiAnalysisStatus": return AI_STATUS_OPTIONS.find((o) => o.value === f.aiAnalysisStatus)?.label ?? String(f.aiAnalysisStatus);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Building blocks
// ─────────────────────────────────────────────────────────────────────────────

function RuleRow({
  prefix,
  field,
  operator,
  value,
  onRemove,
}: {
  prefix: string;
  field: ReactNode;
  operator: ReactNode;
  value: ReactNode;
  onRemove: () => void;
}) {
  const narrow = useContext(NarrowContext);
  return (
    <div
      className={cn(
        "group grid items-center gap-x-2 gap-y-1.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-muted/50",
        narrow
          ? "grid-cols-[40px_minmax(0,1fr)_auto_32px]"
          : "grid-cols-[44px_180px_auto_minmax(0,1fr)_32px]"
      )}
    >
      <span className="text-right text-xs font-medium text-muted-foreground">{prefix}</span>
      <div className="min-w-0">{field}</div>
      <div className="min-w-0">{operator}</div>
      {value != null ? (
        <div className={cn("min-w-0", narrow && "col-start-2 col-end-4 row-start-2")}>{value}</div>
      ) : !narrow ? <div /> : null}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove filter"
        className="col-start-[-2] row-start-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-background hover:text-destructive group-hover:text-muted-foreground"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

const controlBase =
  "inline-flex h-8 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-sm shadow-[0_1px_0_rgba(0,0,0,0.02)] transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=open]:border-foreground/30";

function OpLabel({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-8 items-center whitespace-nowrap rounded-md bg-muted/60 px-2.5 text-sm text-muted-foreground">
      {children}
    </span>
  );
}

function PendingHint({ children }: { children: ReactNode }) {
  return <span className="text-xs text-muted-foreground">{children}</span>;
}

function FieldChip({ id }: { id: FieldId }) {
  const def = FIELD_BY_ID[id];
  const Icon = def.icon;
  return (
    <span className={cn(controlBase, "w-full cursor-default text-muted-foreground hover:border-border")}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{def.label}</span>
    </span>
  );
}

function OpSelect({
  value,
  options,
  onChange,
}: {
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (v: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-auto gap-1.5 whitespace-nowrap rounded-md border-transparent bg-muted/60 px-2.5 text-sm text-muted-foreground shadow-none hover:text-foreground [&>svg]:h-3.5 [&>svg]:w-3.5">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ValueSelect({
  value,
  options,
  onChange,
  placeholder,
  defaultOpen,
  prefix,
  wide,
  icon: Icon,
  className,
}: {
  value?: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (v: string) => void;
  placeholder: string;
  defaultOpen?: boolean;
  prefix?: string;
  wide?: boolean;
  icon?: LucideIcon;
  className?: string;
}) {
  const [open, setOpen] = useState(!!defaultOpen && !value);
  return (
    <Select value={value} onValueChange={onChange} open={open} onOpenChange={setOpen}>
      <SelectTrigger
        className={cn(
          "h-8 gap-2 rounded-md px-2.5 text-sm shadow-none [&>svg]:h-3.5 [&>svg]:w-3.5",
          wide ? "w-full" : "w-full min-w-[120px] max-w-[240px]",
          className
        )}
      >
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
        {prefix && value && <span className="shrink-0 text-muted-foreground">{prefix}</span>}
        <span className="min-w-0 flex-1 truncate text-left">
          <SelectValue placeholder={<span className="text-muted-foreground">{placeholder}</span>} />
        </span>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Segmented({
  value,
  options,
  onChange,
}: {
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (v: string) => void;
}) {
  return (
    <div role="radiogroup" className="inline-flex h-8 items-center rounded-md border bg-muted/50 p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-full rounded-[5px] px-2.5 text-sm transition-all",
              active ? "bg-background font-medium text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Slider with one or two thumbs; commits only on release so it never floods queries. */
function ScoreSlider({
  value,
  step,
  format,
  onCommit,
}: {
  value: number[];
  step: number;
  format: (v: number[]) => string;
  onCommit: (v: number[]) => void;
}) {
  const [local, setLocal] = useState(value);
  const key = value.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setLocal(value), [key]);
  return (
    <div className="flex h-8 items-center gap-3 pl-1">
      <SliderPrimitive.Root
        value={local}
        onValueChange={setLocal}
        onValueCommit={onCommit}
        min={0}
        max={100}
        step={step}
        minStepsBetweenThumbs={1}
        className="relative flex h-5 min-w-[120px] flex-1 max-w-[260px] touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-foreground/75" />
        </SliderPrimitive.Track>
        {local.map((_, i) => (
          <SliderPrimitive.Thumb
            key={i}
            className="block h-4 w-4 rounded-full border border-foreground/20 bg-background shadow-md transition-shadow focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-foreground/10"
          />
        ))}
      </SliderPrimitive.Root>
      <span className="shrink-0 whitespace-nowrap rounded-md bg-muted/60 px-2 py-1 text-center text-xs font-medium tabular-nums">
        {format(local)}
      </span>
    </div>
  );
}

function EmployeeRange({
  min,
  max,
  onChange,
  autoFocus,
}: {
  min?: number;
  max?: number;
  onChange: (min?: number, max?: number) => void;
  autoFocus?: boolean;
}) {
  const parse = (raw: string) => (raw === "" ? undefined : Math.max(0, Math.trunc(Number(raw))));
  return (
    <div className="flex items-center gap-1.5">
        <Input
          type="number"
          min={0}
          value={min ?? ""}
          autoFocus={autoFocus}
          onChange={(e) => {
            const v = parse(e.target.value);
            onChange(v, v !== undefined && max !== undefined && max < v ? v : max);
          }}
          placeholder="Min"
          aria-label="Minimum employee count"
          className="h-8 w-20 text-sm tabular-nums"
        />
        <span className="text-xs text-muted-foreground">and</span>
        <Input
          type="number"
          min={0}
          value={max ?? ""}
          onChange={(e) => {
            const v = parse(e.target.value);
            onChange(v !== undefined && min !== undefined && min > v ? v : min, v);
          }}
          placeholder="Max"
          aria-label="Maximum employee count"
          className="h-8 w-20 text-sm tabular-nums"
        />
    </div>
  );
}

function FieldMenuList({
  current,
  isAvailable,
  disabledReason,
  onPick,
}: {
  current?: FieldId;
  isAvailable: (id: FieldId) => boolean;
  disabledReason: (id: FieldId) => string | undefined;
  onPick: (id: FieldId) => void;
}) {
  return (
    <Command>
      <CommandInput placeholder="Search filters…" />
      <CommandList className="max-h-[340px]">
        <CommandEmpty>No filter by that name.</CommandEmpty>
        {GROUP_ORDER.map((group) => {
          const items = FIELDS.filter((f) => f.group === group && isAvailable(f.id));
          if (!items.length) return null;
          return (
            <CommandGroup key={group} heading={group}>
              {items.map((f) => {
                const reason = disabledReason(f.id);
                const Icon = f.icon;
                return (
                  <CommandItem
                    key={f.id}
                    value={`${group} ${f.label}`}
                    disabled={!!reason}
                    onSelect={() => !reason && onPick(f.id)}
                    className="gap-2"
                  >
                    <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="flex-1 truncate">{f.label}</span>
                    {reason && <span className="text-[11px] text-muted-foreground">{reason}</span>}
                    {current === f.id && <Check className="h-3.5 w-3.5" />}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          );
        })}
      </CommandList>
    </Command>
  );
}

function AddFilterMenu(props: {
  isAvailable: (id: FieldId) => boolean;
  disabledReason: (id: FieldId) => string | undefined;
  onPick: (id: FieldId) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-2.5 font-medium">
          <Plus className="h-3.5 w-3.5" /> Add filter
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[280px] p-0">
        <FieldMenuList {...props} onPick={(id) => { setOpen(false); props.onPick(id); }} />
      </PopoverContent>
    </Popover>
  );
}

function FieldPicker({
  current,
  isAvailable,
  disabledReason,
  onPick,
}: {
  current: FieldId;
  isAvailable: (id: FieldId) => boolean;
  disabledReason: (id: FieldId) => string | undefined;
  onPick: (id: FieldId) => void;
}) {
  const [open, setOpen] = useState(false);
  const def = FIELD_BY_ID[current];
  const Icon = def.icon;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(controlBase, "w-full font-medium")}>
          <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-left">{def.label}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[280px] p-0">
        <FieldMenuList
          current={current}
          isAvailable={isAvailable}
          disabledReason={disabledReason}
          onPick={(id) => { setOpen(false); onPick(id); }}
        />
      </PopoverContent>
    </Popover>
  );
}

function MultiValue({
  options,
  selected,
  onToggle,
  onClear,
  placeholder,
  defaultOpen,
  searchable = true,
}: {
  options: Array<{ value: string; label: string; hint?: string; dot?: string }>;
  selected: string[];
  onToggle: (value: string) => void;
  onClear: () => void;
  placeholder: string;
  defaultOpen?: boolean;
  searchable?: boolean;
}) {
  const [open, setOpen] = useState(!!defaultOpen && selected.length === 0);
  const optionOf = (v: string) => options.find((o) => o.value === v);
  // Selected values first, so what you picked stays in view.
  const sorted = useMemo(
    () => [...options].sort((a, b) => Number(selected.includes(b.value)) - Number(selected.includes(a.value))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [options, open]
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={cn(controlBase, "w-full min-w-0 justify-between pl-1.5")}>
          {selected.length === 0 ? (
            <span className="truncate pl-1 text-muted-foreground">{placeholder}</span>
          ) : (
            <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
              {selected.slice(0, 3).map((v) => (
                <span key={v} className="inline-flex max-w-[160px] shrink-0 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs font-medium">
                  {optionOf(v)?.dot && <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", optionOf(v)!.dot)} />}
                  <span className="truncate">{optionOf(v)?.label ?? v}</span>
                </span>
              ))}
              {selected.length > 3 && (
                <span className="shrink-0 text-xs text-muted-foreground">+{selected.length - 3}</span>
              )}
            </span>
          )}
          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-[260px] max-w-[360px] p-0">
        <Command>
          {searchable && <CommandInput placeholder="Search…" />}
          <CommandList className="max-h-[280px]">
            <CommandEmpty>{options.length ? "No match." : "No values in your data yet."}</CommandEmpty>
            <CommandGroup>
              {sorted.map((o) => {
                const checked = selected.includes(o.value);
                return (
                  <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => onToggle(o.value)} className="gap-2">
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                        checked ? "border-foreground bg-foreground text-background" : "border-foreground/25"
                      )}
                    >
                      {checked && <Check className="h-3 w-3" />}
                    </span>
                    {o.dot && <span className={cn("h-2 w-2 shrink-0 rounded-full", o.dot)} />}
                    <span className="truncate">{o.label}</span>
                    {o.hint && <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{o.hint}</span>}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
          {selected.length > 0 && (
            <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
              <span>{selected.length} selected</span>
              <button type="button" onClick={onClear} className="font-medium text-foreground hover:underline">
                Clear
              </button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function SummaryChip({
  label,
  value,
  onOpen,
  onRemove,
}: {
  label: string;
  value: string;
  onOpen: () => void;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex h-7 items-center overflow-hidden rounded-md border bg-background text-xs shadow-sm">
      <button type="button" onClick={onOpen} className="flex h-full items-center gap-1 px-2 hover:bg-muted/60">
        <span className="text-muted-foreground">{label}</span>
        <span className="max-w-[220px] truncate font-medium">{value}</span>
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label} filter`}
        className="flex h-full items-center border-l px-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

export default AdvancedFilters;
