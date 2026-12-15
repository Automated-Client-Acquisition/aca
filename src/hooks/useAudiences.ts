import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useContacts, type ContactsFilters, type CrmContact } from "@/hooks/crm/useContacts";
import { useFilteredContacts, useSmartListContacts } from "@/hooks/useSmartListContacts";
import { useLeadListMembers } from "@/hooks/useLeadListMembers";
import { useCrmCompanies, type CrmCompanyRow } from "@/hooks/useCrmCompanies";
import { useLeadLists, type LeadList, type SmartListFilterCriteria } from "@/hooks/useLeadLists";
import { mergeEnrichmentIntoCriteria } from "@/lib/smart-list-criteria";
import type { EnrichmentFilters } from "@/types/enrichment-filters";

/**
 * Audiences (tasks/one-gtm-system-plan.md, phase 1): everyone you know, as People and Companies,
 * sliced into segments. A segment is a lead_list: live when it is a saved filter (is_smart), fixed
 * when it is a picked set of people. Tables (source_type 'table') are workbenches, not segments.
 */

const PAGE = 100;

/** How many filter fields are set (an empty array or undefined does not count). */
export function countFilters(f: EnrichmentFilters): number {
  return Object.values(f).filter((v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0)).length;
}

/** Every segment the org has: lists and saved filters, never tables. Newest first. */
export function useSegments() {
  const { leadLists, isLoading } = useLeadLists();
  const segments = useMemo(
    () => leadLists
      .filter((l) => (l.source_type as string) !== "table" && l.status !== "archived")
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [leadLists],
  );
  return { segments, isLoading };
}

/** The page to fetch next, reset to 1 whenever the key (segment, search or filters) changes. */
function useKeyedPage(key: string): [number, (page: number) => void] {
  const [cursor, setCursor] = useState({ key, page: 1 });
  const setPage = useCallback((page: number) => setCursor({ key, page }), [key]);
  return [cursor.key === key ? cursor.page : 1, setPage];
}

/**
 * Keeps the pages loaded so far for one key, in order, so the grid can scroll through them. The grid
 * calls loadMore near the end; changing the key starts over without ever showing the old rows.
 */
function useAccumulated<T>(
  key: string,
  page: number,
  setPage: (page: number) => void,
  data: { rows: T[]; total: number } | undefined,
  fetching: boolean,
) {
  const [store, setStore] = useState<{ key: string; pages: Record<number, T[]>; total: number | null }>({ key, pages: {}, total: null });
  useEffect(() => {
    if (!data) return;
    setStore((s) => (s.key === key && s.pages[page] === data.rows && s.total === data.total
      ? s // nothing new: keep the same state so this can never loop
      : { key, total: data.total, pages: { ...(s.key === key ? s.pages : {}), [page]: data.rows } }));
  }, [data, key, page]);
  const mine = store.key === key;
  const rows = useMemo(() => {
    const out: T[] = [];
    if (!mine) return out;
    for (let p = 1; store.pages[p]; p++) out.push(...store.pages[p]);
    return out;
  }, [store, mine]);
  const total = mine ? store.total : null;
  const hasMore = total != null && rows.length > 0 && rows.length < total;
  return {
    rows,
    total,
    hasMore,
    loadingMore: fetching && rows.length > 0,
    loadMore: () => { if (!fetching && hasMore && store.pages[page]) setPage(page + 1); },
  };
}

/**
 * Filters on everyone, as segment criteria, or null when none of them is set. Everyone-with-filters
 * pages, counts and selects through the segment engine with these.
 */
export function audienceViewCriteria(filters: EnrichmentFilters): SmartListFilterCriteria | null {
  if (!countFilters(filters)) return null;
  const criteria = mergeEnrichmentIntoCriteria({}, filters);
  return Object.keys(criteria).length ? criteria : null;
}

/** Everyone, a saved segment, or an unsaved filter (a live segment while you edit who belongs in it). */
export type AudienceScope =
  | { kind: "all" }
  | { kind: "segment"; segment: LeadList }
  | { kind: "draft"; criteria: SmartListFilterCriteria };

/**
 * People in a scope, with search and filters, loaded page by page. Each kind of scope uses the
 * query that is fast for it at volume:
 * - everyone: the People query (trigram search, exact counts)
 * - everyone with filters: the segment engine, the same SQL a saved segment runs (one index per
 *   filter), so what you see is exactly who a segment saved from it would hold
 * - a live segment: the segment's saved filter, plus what you filter on top
 * - a fixed segment: its members, newest first (pages a 157k list in ~60 ms)
 */
export function useAudiencePeople(scope: AudienceScope, search: string, filters: EnrichmentFilters, enabled = true, version = 0) {
  const segment = scope.kind === "segment" ? scope.segment : null;
  const draft = scope.kind === "draft" ? scope.criteria : null;
  const live = !!segment?.is_smart;
  const fixed = !!segment && !live;
  const term = search.trim() || undefined;
  const n = countFilters(filters);
  // version restarts paging after a change the cached pages can't see (people removed from a segment).
  const key = JSON.stringify([segment?.id ?? (draft ? ["draft", draft] : "all"), term, filters, version]);
  const [page, setPage] = useKeyedPage(key);

  const engine = draft ?? (segment ? null : audienceViewCriteria(filters));
  const everyone = !segment && !engine;
  const everyoneQ = useContacts(
    everyone ? ({ ...filters, search: term, page, pageSize: PAGE, sortBy: "last_activity_at", sortDirection: "desc" } as ContactsFilters) : undefined,
    { enabled: enabled && everyone },
  );
  const draftQ = useFilteredContacts(enabled && engine ? engine : null, {
    page, pageSize: PAGE, search: term, sortBy: "last_activity_at", sortDirection: "desc",
  });
  const liveQ = useSmartListContacts(enabled && live ? segment!.id : null, {
    page, pageSize: PAGE, search: term, sortBy: "last_activity_at", sortDirection: "desc",
    viewCriteria: n ? mergeEnrichmentIntoCriteria({}, filters) : undefined,
  });
  const membersQ = useLeadListMembers(enabled && fixed ? segment!.id : null, { page, pageSize: PAGE, search: term, enrichmentFilters: n ? filters : undefined });

  const q = fixed ? membersQ : live ? liveQ : engine ? draftQ : everyoneQ;
  // useLeadListMembers wraps its page in a new object each render, so depend on the cached rows
  // array and the total, never on the wrapper (that re-ran the effect below on every render).
  const memberRows = membersQ.data?.data;
  const memberTotal = membersQ.data?.total;
  const memberPlaceholder = !!membersQ.isPlaceholderData;
  const data = useMemo(() => {
    if (fixed) {
      if (!memberRows || memberPlaceholder) return undefined;
      // A member row carries the contact; "Added" here means added to this segment.
      const rows = memberRows.filter((m) => m.contact).map((m) => ({ ...m.contact, created_at: m.added_at }) as unknown as CrmContact);
      return { rows, total: memberTotal ?? 0 };
    }
    const d = live ? liveQ.data : engine ? draftQ.data : everyoneQ.data;
    return d ? { rows: d.data as CrmContact[], total: d.total } : undefined;
  }, [fixed, live, engine, memberRows, memberTotal, memberPlaceholder, liveQ.data, draftQ.data, everyoneQ.data]);
  const acc = useAccumulated<CrmContact>(key, page, setPage, data, q.isFetching);

  return {
    people: acc.rows,
    total: acc.total,
    hasMore: acc.hasMore,
    loadMore: acc.loadMore,
    loadingMore: acc.loadingMore,
    isLoading: (q.isLoading || (fixed && memberPlaceholder)) && !acc.rows.length,
    searchCapped: everyone && !!everyoneQ.data?.searchCapped,
    error: (q.error as Error | null) ?? null,
  };
}

/** Companies, with search, loaded page by page. */
export function useAudienceCompanies(search: string, enabled = true) {
  const key = search.trim();
  const [page, setPage] = useKeyedPage(key);
  const q = useCrmCompanies({ search: key, sortBy: "last_signal_at", sortDir: "desc", limit: PAGE, offset: (page - 1) * PAGE, enabled });
  const data = useMemo(() => (q.data ? { rows: q.data.rows, total: q.data.total } : undefined), [q.data]);
  const acc = useAccumulated<CrmCompanyRow>(key, page, setPage, data, q.isFetching);
  return {
    companies: acc.rows,
    total: acc.total,
    hasMore: acc.hasMore,
    loadMore: acc.loadMore,
    loadingMore: acc.loadingMore,
    isLoading: q.isLoading && !acc.rows.length,
    error: q.error,
  };
}

/**
 * What fills a segment and what runs on it, so a segment reads as a pipeline (Clay's model: a segment
 * is a live query, and automations, sequences and signals hang off people entering it).
 * - fed_by: LinkedIn watchers, scheduled imports, signals that drop who they find into it
 * - feeds: automations, email sequences and workflows that take its people
 * - excluded: automations that skip its people
 */
/** Everyone, for the rail: the planner's estimate, which is instant at any size. */
export function useEverybodyCounts() {
  const { currentOrganization } = useAuth();
  const org = currentOrganization?.id;
  return useQuery({
    queryKey: ["audience-counts", org],
    enabled: !!org,
    staleTime: 60_000,
    queryFn: async () => {
      const [p, c] = await Promise.all([
        supabase.from("crm_contacts").select("id", { count: "estimated", head: true }).eq("organization_id", org!),
        supabase.from("crm_companies").select("id", { count: "estimated", head: true }).eq("organization_id", org!),
      ]);
      return { people: p.count ?? null, companies: c.count ?? null };
    },
  });
}

export type SegmentLinkKind = "automation" | "sequence" | "workflow" | "signal" | "watcher" | "import" | "signal_rule";
export interface SegmentLink {
  role: "fed_by" | "feeds" | "excluded";
  kind: SegmentLinkKind;
  id: string;
  name: string;
  /** Running now (active, live, polling). */
  on: boolean;
  /** For feeds: new members join automatically, not just the people there when it started. */
  always?: boolean;
  detail?: string;
  href?: string;
}

const listsOf = (one: string | null, many: string[] | null) => [...new Set([one, ...(many ?? [])].filter(Boolean) as string[])];
const human = (s: string | null | undefined) => (s ?? "").replace(/_/g, " ");

export function useSegmentLinks() {
  const { currentOrganization } = useAuth();
  const org = currentOrganization?.id;
  return useQuery({
    queryKey: ["segment-links", org],
    enabled: !!org,
    staleTime: 30_000,
    queryFn: async (): Promise<Record<string, SegmentLink[]>> => {
      const from = (t: string) => supabase.from(t as never).select("*" as never).eq("organization_id" as never, org as never);
      const pick = async <T,>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> => {
        const { data, error } = await q;
        if (error) { console.warn("segment links", error); return []; }
        return (data ?? []) as T[];
      };
      const [seqs, camps, flows, packs, watchers, imports, rules] = await Promise.all([
        pick<{ id: string; name: string; status: string; lead_list_id: string | null; lead_list_ids: string[] | null; auto_enroll_new_members: boolean | null }>(
          supabase.from("email_sequences").select("id, name, status, lead_list_id, lead_list_ids, auto_enroll_new_members").eq("organization_id", org!)),
        pick<{ id: string; name: string; status: string; lead_list_id: string | null; lead_list_ids: string[] | null; exclusion_list_ids: string[] | null; auto_enroll_new_members: boolean | null; primary_channel: string | null }>(
          supabase.from("linkedin_campaigns").select("id, name, status, lead_list_id, lead_list_ids, exclusion_list_ids, auto_enroll_new_members, primary_channel").eq("organization_id", org!)),
        pick<{ id: string; name: string; status: string; trigger_list_id: string | null; trigger_type: string; archived_at: string | null }>(
          from("workflows").eq("trigger_type" as never, "list_member_added" as never)),
        pick<{ id: string; name: string; status: string; lead_list_id: string | null; smart_list_id: string | null; refresh_cadence: string | null; deleted_at: string | null }>(
          supabase.from("pack_subscriptions").select("id, name, status, lead_list_id, smart_list_id, refresh_cadence, deleted_at").eq("organization_id", org!).is("deleted_at", null)),
        pick<{ id: string; list_id: string; source_type: string; status: string; total_imported: number | null; source_url: string | null }>(
          supabase.from("lead_list_sources").select("id, list_id, source_type, status, total_imported, source_url").eq("organization_id", org!)),
        pick<{ id: string; name: string; target_list_id: string | null; frequency: string | null; is_active: boolean }>(
          supabase.from("apify_leads_import_schedules").select("id, name, target_list_id, frequency, is_active").eq("organization_id", org!)),
        pick<{ id: string; list_id: string; status: string; signal_types: string[] | null; total_enrolled: number | null }>(
          supabase.from("public_signal_auto_enroll_rules").select("id, list_id, status, signal_types, total_enrolled").eq("organization_id", org!)),
      ]);

      const out: Record<string, SegmentLink[]> = {};
      const add = (listId: string | null | undefined, link: SegmentLink) => { if (listId) (out[listId] ??= []).push(link); };

      for (const s of seqs) {
        if (s.status === "archived") continue;
        for (const l of listsOf(s.lead_list_id, s.lead_list_ids)) {
          add(l, { role: "feeds", kind: "sequence", id: s.id, name: s.name, on: s.status === "active", always: !!s.auto_enroll_new_members, detail: "Email sequence", href: `/email/sequences/${s.id}` });
        }
      }
      for (const c of camps) {
        if (c.status === "archived") continue;
        const on = c.status === "active";
        const detail = c.primary_channel ? `${human(c.primary_channel)} automation` : "Automation";
        for (const l of listsOf(c.lead_list_id, c.lead_list_ids)) add(l, { role: "feeds", kind: "automation", id: c.id, name: c.name, on, always: !!c.auto_enroll_new_members, detail, href: `/campaigns/${c.id}` });
        for (const l of c.exclusion_list_ids ?? []) add(l, { role: "excluded", kind: "automation", id: c.id, name: c.name, on, detail: "Skips these people", href: `/campaigns/${c.id}` });
      }
      for (const w of flows) {
        if (w.archived_at) continue;
        add(w.trigger_list_id, { role: "feeds", kind: "workflow", id: w.id, name: w.name, on: w.status === "live", always: true, detail: "Workflow, runs for each person who joins", href: `/workflows/${w.id}` });
      }
      for (const p of packs) {
        const on = p.status === "active";
        const detail = p.refresh_cadence ? `Signal, checks ${human(p.refresh_cadence)}` : "Signal";
        // A signal drops the people it finds into its discovered list, and owns a live segment of them.
        add(p.lead_list_id, { role: "fed_by", kind: "signal", id: p.id, name: p.name, on, detail, href: `/signals/${p.id}` });
        if (p.smart_list_id !== p.lead_list_id) add(p.smart_list_id, { role: "fed_by", kind: "signal", id: p.id, name: p.name, on, detail, href: `/signals/${p.id}` });
      }
      for (const w of watchers) {
        const what = w.source_type === "linkedin_creator" ? "LinkedIn creator watcher" : w.source_type === "linkedin_post" ? "LinkedIn post watcher" : human(w.source_type);
        add(w.list_id, { role: "fed_by", kind: "watcher", id: w.id, name: what, on: w.status === "active", detail: w.total_imported ? `${nf.format(w.total_imported)} added so far` : undefined });
      }
      for (const i of imports) {
        add(i.target_list_id, { role: "fed_by", kind: "import", id: i.id, name: i.name || "Scheduled import", on: i.is_active, detail: i.frequency ? `Imports ${human(i.frequency)}` : "Scheduled import" });
      }
      for (const r of rules) {
        add(r.list_id, { role: "fed_by", kind: "signal_rule", id: r.id, name: r.signal_types?.length ? `Public signals: ${r.signal_types.map(human).join(", ")}` : "Public signals", on: r.status === "active", detail: r.total_enrolled ? `${nf.format(r.total_enrolled)} added so far` : undefined, href: "/signals/public-records" });
      }
      return out;
    },
  });
}

const nf = new Intl.NumberFormat();
