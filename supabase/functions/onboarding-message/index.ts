// ============================================================================
// onboarding-message
// ----------------------------------------------------------------------------
// The controls on the /get-started preview, so a message someone doesn't like
// is a click away from one they do:
//
//   { action: "rewrite", rowId, style: "shorter" | "direct" | "angle" }
//       Rewrites one lead's message.
//   { action: "offer", offer }
//       They corrected what they sell: saves it and rewrites all 25 messages
//       in the background (the screen polls provisioning-status meanwhile).
//
// Runs on ACA's OpenRouter key before the trial starts, so both are capped
// per job (REWRITE_CAP, OFFER_CAP).
//
// Auth: the provisioning token, or a signed-in user's JWT.
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import { resolveOnboardingJob } from "../_shared/onboarding-job.ts";
import {
  MESSAGE_COLS,
  REWRITE_STYLES,
  homepageSnippet,
  mergeBuildState,
  openrouterLlm,
  rewriteAllMessages,
  saveMessage,
  writeOneMessage,
  type WriterContext,
} from "../_shared/onboarding-leads.ts";

const REWRITE_CAP = 20;
const OFFER_CAP = 2;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>;
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const openrouterKey = Deno.env.get("OPENROUTER_API_KEY");
    if (!openrouterKey) return json({ error: "Rewrites are unavailable right now." }, 503);

    const ref = await resolveOnboardingJob(supabase, req, body);
    if ("error" in ref) return json({ error: ref.error }, ref.status);
    if (!ref.jobId) return json({ error: "No setup found for this workspace." }, 404);

    const { data: job } = await supabase.from("provisioning_jobs").select("status, build_state")
      .eq("id", ref.jobId).eq("organization_id", ref.orgId).maybeSingle();
    const state = (job?.build_state ?? {}) as Record<string, any>;
    const writer = state.writer as WriterContext | undefined;
    const listId = state.table_id as string | undefined;
    if (!writer || !listId) return json({ error: "Your messages aren't ready yet." }, 409);
    const llm = openrouterLlm(openrouterKey);

    if (body.action === "rewrite") {
      const style = String(body.style ?? "");
      if (!REWRITE_STYLES[style]) return json({ error: "Unknown rewrite." }, 400);
      const used = Number(state.rewrites) || 0;
      if (used >= REWRITE_CAP) return json({ error: "That's all the rewrites in the preview. Start your trial to keep editing.", rewrites_left: 0 }, 429);
      const rowId = Number(body.rowId);
      const { data: row } = await supabase.from("list_rows").select("id, data, cell_meta")
        .eq("list_id", listId).eq("id", rowId).maybeSingle();
      if (!row || !row.cell_meta?.[MESSAGE_COLS.why]) return json({ error: "That lead isn't in your preview." }, 404);
      await mergeBuildState(supabase, ref.jobId, { rewrites: used + 1 });

      const d = row.data as Record<string, unknown>;
      const { fields, problems } = await writeOneMessage(llm, writer, d, await homepageSnippet(d.company_url), {
        style,
        previous: { subject: String(d[MESSAGE_COLS.subject] ?? ""), opening_email: String(d[MESSAGE_COLS.email] ?? ""), linkedin_note: String(d[MESSAGE_COLS.linkedin] ?? "") },
      });
      await saveMessage(supabase, listId, rowId, fields, { quality: problems.length ? "flagged" : "ok", rewrite: style });
      return json({
        ok: true,
        row: { id: rowId, why: fields["Why they fit"], subject: fields.Subject, email: fields["Opening email"], linkedin_note: fields["LinkedIn note"], message_status: "found" },
        rewrites_left: REWRITE_CAP - used - 1,
      });
    }

    if (body.action === "offer") {
      const offer = String(body.offer ?? "").replace(/\s+/g, " ").trim();
      if (offer.length < 15) return json({ error: "Say a little more about what you sell." }, 400);
      if (offer.length > 800) return json({ error: "Keep it under 800 characters." }, 400);
      const used = Number(state.offer_fixes) || 0;
      if (used >= OFFER_CAP) return json({ error: "You've rewritten them twice already. Start your trial to keep editing.", offer_fixes_left: 0 }, 429);
      if (job?.status !== "done" || state.phase === "writing") return json({ error: "Your messages are still being written. Try again in a moment." }, 409);

      const next: WriterContext = { ...writer, offer, offer_edited: true };
      await mergeBuildState(supabase, ref.jobId, { writer: next, offer_fixes: used + 1, phase: "writing", featured: [] });

      // Mark the 25 as being rewritten, so the screen shows them coming back.
      const { data: rows } = await supabase.from("list_rows").select("id").eq("list_id", listId)
        .not(`cell_meta->${MESSAGE_COLS.why}`, "is", null);
      const at = new Date().toISOString();
      if (rows?.length) {
        await supabase.rpc("apply_list_cells", {
          p_list_id: listId,
          p_updates: rows.map((r: { id: number }) => ({ id: r.id, data: {}, meta: { [MESSAGE_COLS.why]: { status: "writing", at, by: "onboarding" } } })),
        });
      }

      const work = rewriteAllMessages(supabase, ref.jobId, listId, next, llm)
        .catch((e) => console.error("[onboarding-message] rewrite all failed:", e))
        .finally(() => mergeBuildState(supabase, ref.jobId!, { phase: "done" }));
      const edge = (globalThis as { EdgeRuntime?: { waitUntil: (p: Promise<unknown>) => void } }).EdgeRuntime;
      if (edge) edge.waitUntil(work); else await work;
      return json({ ok: true, offer_fixes_left: OFFER_CAP - used - 1 });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("[onboarding-message]", e);
    return json({ error: "Couldn't rewrite that one. Try again." }, 500);
  }
});
