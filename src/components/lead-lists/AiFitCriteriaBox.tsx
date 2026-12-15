import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Check,
  CircleHelp,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useICPs } from "@/hooks/useICPs";
import { useProducts } from "@/hooks/useProducts";
import {
  icpToCriteriaText,
  productToCriteriaText,
  type AiFitValue,
} from "@/lib/fit-criteria";
import { cn } from "@/lib/utils";

type Verdict = "match" | "no_match" | "unknown";

interface PreviewLead {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  verdict: Verdict | null;
  score: number | null;
  reason: string | null;
  missing: string[];
}

interface FitSummary {
  total: number;
  checked: number;
  matched: number;
  notMatched: number;
  unknown: number;
}

const EXAMPLES = [
  "Marketing decision makers at B2B companies with 2-200 employees",
  "Founders or owners of recruitment agencies, 5-50 staff, UK or US",
  "Heads of sales at SaaS companies with 50-500 employees",
];

/**
 * "Who should this reach?" — plain-language fit criteria for a campaign,
 * sequence, "If ICP fit" step or entry trigger. Start from a product/service
 * or saved ICP in the library (prefilled, editable) or just type.
 * AI reads a sample of the audience and shows who matches and why; after
 * launch, every lead is checked from the data it already has before it is
 * enrolled.
 */
export function AiFitCriteriaBox({
  value,
  onChange,
  listIds,
  disabled,
  context = "campaign",
}: {
  value: AiFitValue;
  onChange: (next: AiFitValue) => void;
  listIds: string[];
  disabled?: boolean;
  /**
   * "step" = the sequence's "If ICP fit" branch: pass if they match.
   * "trigger" = an entry trigger's ICP check: people arrive one at a time,
   * so there is no audience to test on.
   */
  context?: "campaign" | "sequence" | "step" | "trigger";
}) {
  const isStep = context === "step";
  const isTrigger = context === "trigger";
  const gate = isStep || isTrigger;
  const { currentOrganization } = useAuth();
  const { icps } = useICPs();
  const { products } = useProducts();
  const [draft, setDraft] = useState(value?.text ?? "");
  const [showAll, setShowAll] = useState(false);
  const lastTested = useRef<string>("");

  // Keep the draft in sync when the saved value changes from outside
  // (campaign load, Clear).
  useEffect(() => {
    setDraft(value?.text ?? "");
  }, [value?.text]);

  const text = draft.trim();
  const listKey = listIds.join(",");

  const commit = (nextText: string, source?: { icp_id: string | null; product_id: string | null }) => {
    const t = nextText.trim();
    const from = source ?? { icp_id: value?.icp_id ?? null, product_id: value?.product_id ?? null };
    onChange(t ? { text: t, ...from } : undefined);
  };

  const preview = useMutation({
    mutationFn: async (criteria: string) => {
      const { data, error } = await supabase.functions.invoke("lead-fit-check", {
        body: {
          mode: "preview",
          organizationId: currentOrganization!.id,
          listIds,
          text: criteria,
          sampleSize: 12,
        },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error ?? error.message);
      }
      if (data?.error) throw new Error(data.error);
      return data as { leads: PreviewLead[]; summary: FitSummary };
    },
  });

  const runTest = (criteria = text) => {
    if (isTrigger || !criteria || listIds.length === 0 || !currentOrganization) return;
    lastTested.current = `${criteria}|${listKey}`;
    setShowAll(false);
    preview.mutate(criteria);
  };

  // A saved campaign opens with its counts so far, without spending a check.
  const saved = useQuery({
    queryKey: ["ai-fit-summary", currentOrganization?.id, listKey, value?.text],
    enabled:
      !gate && !!currentOrganization && listIds.length > 0 && !!value?.text && !preview.data,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("lead-fit-check", {
        body: {
          mode: "summary",
          organizationId: currentOrganization!.id,
          listIds,
          text: value!.text,
        },
      });
      if (error) throw error;
      return (data?.summary ?? null) as FitSummary | null;
    },
  });

  const pickSource = async (choice: string) => {
    const [kind, id] = choice.split(":");
    let next = "";
    if (kind === "icp") {
      const icp = icps?.find((i) => i.id === id);
      if (!icp) return;
      next = icpToCriteriaText(icp);
      onChange({ text: next, icp_id: icp.id, product_id: null });
    } else {
      const product = products?.find((p) => p.id === id);
      if (!product) return;
      // ICPs linked to this product describe its buyers better than the
      // product copy alone.
      const { data: links } = await supabase
        .from("product_icp_fit")
        .select("icp_id")
        .eq("product_id", product.id);
      const linked = (icps ?? []).filter((i) => links?.some((l) => l.icp_id === i.id));
      next = productToCriteriaText(product, linked);
      onChange({ text: next, product_id: product.id, icp_id: null });
    }
    setDraft(next);
    runTest(next);
  };
  const sourceValue = value?.product_id
    ? `product:${value.product_id}`
    : value?.icp_id
      ? `icp:${value.icp_id}`
      : "";
  const hasLibrary = (products?.length ?? 0) + (icps?.length ?? 0) > 0;

  const onBlur = () => {
    commit(draft);
    if (text && `${text}|${listKey}` !== lastTested.current && text.length >= 12) {
      runTest(text);
    }
  };

  const leads = useMemo(() => preview.data?.leads ?? [], [preview.data]);
  const sample = useMemo(() => {
    const counts = { match: 0, no_match: 0, unknown: 0 };
    for (const l of leads) if (l.verdict) counts[l.verdict]++;
    return counts;
  }, [leads]);
  const summary = preview.data?.summary ?? saved.data ?? null;
  const missingFields = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of leads)
      if (l.verdict === "unknown")
        for (const f of l.missing) m.set(f, (m.get(f) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
  }, [leads]);

  const visible = showAll ? leads : leads.slice(0, 5);
  const stale = !!preview.data && `${text}|${listKey}` !== lastTested.current;

  return (
    <div className="space-y-3 rounded-lg border p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-500" />
          <span className="text-sm font-semibold">
            {gate ? "Who should pass?" : "Who should this reach?"}
          </span>
          {!gate && <span className="text-xs text-muted-foreground">(optional)</span>}
        </div>
        {hasLibrary && (
          <Select
            value={sourceValue}
            onValueChange={(choice) => void pickSource(choice)}
            disabled={disabled}
          >
            <SelectTrigger
              className="h-8 w-full text-xs sm:w-60"
              aria-label="Start from your library"
            >
              <SelectValue placeholder="Start from a product or service…" />
            </SelectTrigger>
            <SelectContent>
              {(products?.length ?? 0) > 0 && (
                <SelectGroup>
                  <SelectLabel>Products & services</SelectLabel>
                  {products!.map((product) => (
                    <SelectItem key={product.id} value={`product:${product.id}`}>
                      {product.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
              {(icps?.length ?? 0) > 0 && (
                <SelectGroup>
                  <SelectLabel>Saved ICPs</SelectLabel>
                  {icps!.map((icp) => (
                    <SelectItem key={icp.id} value={`icp:${icp.id}`}>
                      {icp.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        )}
      </div>

      <Textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={onBlur}
        disabled={disabled}
        rows={draft.split("\n").length > 3 ? 6 : 3}
        maxLength={2000}
        placeholder="Describe them in your own words, e.g. Marketing decision makers at B2B companies with 2-200 employees"
        aria-label="Who should this reach"
        className="resize-y text-sm"
      />

      {!text && !disabled && (
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setDraft(ex);
                commit(ex, { icp_id: null, product_id: null });
                runTest(ex);
              }}
              className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {text && isTrigger && !disabled && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-xs text-muted-foreground"
          onClick={() => {
            setDraft("");
            onChange(undefined);
          }}
        >
          Clear
        </Button>
      )}

      {text && !isTrigger && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            disabled={disabled || preview.isPending || listIds.length === 0}
            onClick={() => {
              commit(draft);
              runTest(text);
            }}
          >
            {preview.isPending ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : preview.data ? (
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
            )}
            {preview.isPending
              ? "Reading lead profiles…"
              : preview.data
                ? stale
                  ? "Re-test with these changes"
                  : "Test another sample"
                : "Test on 12 leads"}
          </Button>
          {!disabled && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-xs text-muted-foreground"
              onClick={() => {
                setDraft("");
                onChange(undefined);
                preview.reset();
                lastTested.current = "";
              }}
            >
              Clear
            </Button>
          )}
          {listIds.length === 0 && (
            <span className="text-xs text-muted-foreground">
              Add an audience source to test it.
            </span>
          )}
        </div>
      )}

      {preview.isError && (
        <p role="alert" className="text-xs text-destructive">
          {(preview.error as Error).message}
        </p>
      )}

      {leads.length > 0 && (
        <div className={cn("space-y-2", stale && "opacity-60")}>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            AI read {leads.length} leads from your audience:{" "}
            <span className="font-medium text-foreground">
              {sample.match} match
            </span>
            {" · "}
            {sample.no_match} don't
            {sample.unknown > 0 && <> · {sample.unknown} need more info</>}
          </p>
          <ul className="divide-y rounded-md border">
            {visible.map((l) => (
              <li key={l.id} className="flex items-start gap-2.5 px-2.5 py-2">
                <VerdictIcon verdict={l.verdict} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs">
                    <span className="font-medium">{l.name}</span>
                    {(l.title || l.company) && (
                      <span className="text-muted-foreground">
                        {" · "}
                        {[l.title, l.company].filter(Boolean).join(" at ")}
                      </span>
                    )}
                  </p>
                  {l.reason && (
                    <p className="text-xs text-muted-foreground">{l.reason}</p>
                  )}
                </div>
                {l.score !== null && (
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {l.score}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {leads.length > 5 && (
            <Button
              type="button"
              variant="link"
              size="sm"
              className="h-auto p-0 text-xs"
              onClick={() => setShowAll((s) => !s)}
            >
              {showAll ? "Show fewer" : `Show all ${leads.length}`}
            </Button>
          )}
          {missingFields.length > 0 && (
            <p className="text-xs text-muted-foreground">
              "Need more info" leads are missing{" "}
              {missingFields.slice(0, 3).map((f, i) => (
                <span key={f}>
                  {i > 0 && ", "}
                  <Badge variant="outline" className="h-4 px-1 py-0 text-[10px] font-normal">
                    {f.replace(/_/g, " ")}
                  </Badge>
                </span>
              ))}
              .{" "}
              {isStep
                ? "They go down Fail unless that data is filled in before they reach this step, for example by an Analyze Contact step earlier in the sequence."
                : "They are not enrolled until that data exists. Running company analysis on the list fills it in, and they are re-checked after."}
            </p>
          )}
        </div>
      )}

      {!gate && value?.text && summary && summary.total > 0 && (
        <p className="text-xs text-muted-foreground">
          Across your audience:{" "}
          <span className="font-medium tabular-nums text-foreground">
            {summary.matched.toLocaleString()}
          </span>{" "}
          match so far, {summary.checked.toLocaleString()} of{" "}
          {summary.total.toLocaleString()} checked.{" "}
          {summary.checked < summary.total &&
            `The rest are checked automatically once the ${context} is live, a few hundred every couple of minutes.`}
        </p>
      )}

      {isStep && (
        <p className="text-xs text-muted-foreground">
          Leads that match go down <strong>Pass</strong>, everyone else down{" "}
          <strong>Fail</strong>. AI decides from the data each lead already has
          (title, company, size, bio). No product or score to set.
        </p>
      )}

      {isTrigger && (
        <p className="text-xs text-muted-foreground">
          AI checks each person against this when they trigger, from their
          title, company and bio. If that isn't enough to tell, ACA analyzes
          their company first. Still unclear goes to review.
        </p>
      )}

      {!gate && !value?.text && !text && (
        <p className="text-xs text-muted-foreground">
          AI checks each lead against this using the data it already has (title,
          company, size, bio) before enrolling it. Leave empty to enroll
          everyone in the audience.
        </p>
      )}
    </div>
  );
}

function VerdictIcon({ verdict }: { verdict: Verdict | null }) {
  if (verdict === "match")
    return (
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <Check className="h-3 w-3" aria-label="Matches" />
      </span>
    );
  if (verdict === "no_match")
    return (
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <X className="h-3 w-3" aria-label="Does not match" />
      </span>
    );
  return (
    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
      <CircleHelp className="h-3 w-3" aria-label="Needs more info" />
    </span>
  );
}
