// ============================================================================
// provisioning-status
// ----------------------------------------------------------------------------
// What the live "Building your workspace" screen on /get-started polls while
// generate-playbook-artifacts runs: the website summary, the ICP, the
// QuickEnrich match count, and the onboarding table's first 25 rows with the
// messages written so far.
//
// Auth: the provisioning token from /get-started (before sign-in), or a signed
// in user's JWT (their workspace's latest job). Read-only.
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import { resolveOnboardingJob } from "../_shared/onboarding-job.ts";
import { MESSAGE_COLS, ONBOARDING_MESSAGE_ROWS } from "../_shared/onboarding-leads.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const ROW_FIELDS = ["full_name", "first_name", "title", "company_name", "company_url", "industry", "employee_count", "city", "country_code", "employee_linkedin", "has_email", "buyer_fit_score"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const summaryOnly = body.summaryOnly === true;
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Which job: from the token, or the signed-in user's workspace.
    const ref = await resolveOnboardingJob(supabase, req, body);
    if ("error" in ref) return json({ error: ref.error }, ref.status);
    const { jobId, orgId } = ref;

    const { data: job } = jobId
      ? await supabase.from("provisioning_jobs").select("status, tasks_done, build_state, error").eq("id", jobId).eq("organization_id", orgId).maybeSingle()
      : { data: null };
    const state = (job?.build_state ?? {}) as Record<string, any>;
    const tasks = (job?.tasks_done ?? {}) as Record<string, string>;

    // ICP: the one onboarding wrote (oldest row in the workspace).
    const { data: icpRow } = await supabase.from("library_icps")
      .select("name, summary, pain_points, target_title_keywords, target_industries, target_locations")
      .eq("organization_id", orgId).order("created_at", { ascending: true }).limit(1).maybeSingle();
    const icpReady = tasks.icp === "done";

    // Table and its first rows.
    const tableId: string | null = state.table_id ?? null;
    let rows: Array<Record<string, unknown>> = [];
    let rowCount = 0;
    if (tableId) {
      const { data: list } = await supabase.from("lead_lists").select("lead_count").eq("id", tableId).eq("organization_id", orgId).maybeSingle();
      rowCount = Number(list?.lead_count) || 0;
      if (!summaryOnly) {
      const { data: r } = await supabase.from("list_rows").select("id, data, cell_meta").eq("list_id", tableId)
        .order("id", { ascending: true }).limit(ONBOARDING_MESSAGE_ROWS);
      rows = (r ?? []).map((x: any) => {
        const d = x.data ?? {};
        const out: Record<string, unknown> = { id: x.id };
        for (const f of ROW_FIELDS) out[f] = d[f] ?? null;
        out.why = d[MESSAGE_COLS.why] ?? null;
        out.fit_rationale_grounded = x.cell_meta?.[MESSAGE_COLS.why]?.fit_rationale_grounded === true;
        out.subject = d[MESSAGE_COLS.subject] ?? null;
        out.email = d[MESSAGE_COLS.email] ?? null;
        out.linkedin_note = d[MESSAGE_COLS.linkedin] ?? null;
        out.message_status = x.cell_meta?.[MESSAGE_COLS.why]?.status ?? null;
        return out;
      });
      }
    }

    // Once the build is over (job done, not rewriting), the target is what was
    // written: a row that failed, or whose save was lost, can't hold the
    // screen at "writing" forever.
    const written = rows.filter((r) => r.message_status === "found").length;
    const planned = Math.min(ONBOARDING_MESSAGE_ROWS, rowCount || rows.length);
    const buildOver = job?.status === "done" && state.phase !== "writing";
    const messagesTarget = summaryOnly ? 0 : buildOver ? written : planned;

    return json({
      ok: true,
      status: job?.status ?? null,
      phase: state.phase ?? (tasks.icp === "done" ? "searching" : "profiling"),
      tasks,
      // What they sell: their own words once they've corrected it.
      site: state.site ? { ...state.site, ...(state.writer?.offer_edited ? { description: state.writer.offer, edited: true } : {}) } : null,
      icp: icpReady && icpRow ? {
        name: icpRow.name,
        summary: typeof icpRow.summary === "string" ? icpRow.summary.replace(/\s*[—–]\s*/g, ", ").replace(/ +- +/g, ", ") : icpRow.summary,
        pains: (icpRow.pain_points ?? []).slice(0, 3),
        titles: state.icp_filters?.titles ?? icpRow.target_title_keywords ?? [],
        industries: state.icp_filters?.industries ?? icpRow.target_industries ?? [],
        sizes: state.icp_filters?.sizes ?? [],
        countries: state.icp_filters?.countries ?? icpRow.target_locations ?? [],
      } : null,
      search: tableId ? {
        total_matches: state.total_matches ?? null,
        relaxed: state.relaxed ?? [],
        with_email: state.with_email ?? null,
        candidates_scanned: state.candidates_scanned ?? state.candidates_reviewed ?? null,
        candidates_scored: state.candidates_scored ?? null,
        qualified_count: state.qualified_count ?? null,
        screening_incomplete: state.screening_incomplete === true,
      } : null,
      table: tableId ? {
        id: tableId,
        row_count: rowCount,
        rows,
        messages_done: written,
        messages_target: messagesTarget,
      } : null,
      // A finished job with no table means the starter list was used, whatever the phase says.
      fallback: state.phase === "fallback" || (job?.status === "done" && !tableId),
      workflow_id: state.workflow_id ?? null,
      gtm_plan: state.gtm_plan ? { ...state.gtm_plan, campaigns: (state.gtm_plan.campaigns || []).map(({ subject, opening, followup, ...c }: Record<string, unknown>) => c) } : null,
      gtm_plan_id: state.gtm_plan_id ?? null,
      gtm_status: state.gtm_status ?? null,
      // The strongest messages (ranked once all 25 are written), and what's left of the preview's rewrites.
      featured: !summaryOnly && Array.isArray(state.featured) ? state.featured : [],
      rewrites_left: Math.max(0, 20 - (Number(state.rewrites) || 0)),
      offer_fixes_left: Math.max(0, 2 - (Number(state.offer_fixes) || 0)),
      done: job?.status === "done",
    });
  } catch (e) {
    console.error("[provisioning-status]", e);
    return json({ error: e instanceof Error ? e.message : "Unknown error" }, 500);
  }
});
