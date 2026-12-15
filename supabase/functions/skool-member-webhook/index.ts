// Skool membership webhook.
//
// Called by Zapier (Skool "New Paid Member" / "Answered Membership Question"
// triggers -> Webhooks by Zapier POST). Records the member in skool_members
// and, if they already have an ACA account, marks their org active via
// apply_skool_membership(). Members who join Skool before signing up are
// picked up later by workspace provisioning and the sign-in claim.
//
// Auth: shared secret stored in Supabase Vault as 'skool_webhook_secret',
// sent as the `x-webhook-secret` header or a `?secret=` query param.
//
// Body (JSON or form-encoded), all optional except an email somewhere:
//   email      member email; if absent, the first email-looking value in the
//              payload is used (membership-question answers carry it there)
//   community  Skool group slug, e.g. "automated-client-acquisition-1172"
//   event      "joined" (default) | "left"

import { createClient } from "npm:@supabase/supabase-js@^2.39.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
};

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// Depth-first search for the first email-looking string in the payload.
function findEmail(value: unknown, depth = 0): string | null {
  if (depth > 5 || value == null) return null;
  if (typeof value === "string") return value.match(EMAIL_RE)?.[0] ?? null;
  if (Array.isArray(value)) {
    for (const v of value) {
      const hit = findEmail(v, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    // Prefer keys that are obviously the email before scanning the rest.
    for (const [k, v] of Object.entries(obj)) {
      if (/e-?mail/i.test(k)) {
        const hit = findEmail(v, depth + 1);
        if (hit) return hit;
      }
    }
    for (const v of Object.values(obj)) {
      const hit = findEmail(v, depth + 1);
      if (hit) return hit;
    }
  }
  return null;
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const type = req.headers.get("content-type") || "";
  const text = await req.text();
  if (!text) return {};
  if (type.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : { value: parsed };
  } catch {
    return { raw_text: text };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // The secret lives in Supabase Vault ('skool_webhook_secret'), not an env
  // var: the project is at the 100 edge-function-secret limit.
  const url = new URL(req.url);
  const provided = req.headers.get("x-webhook-secret") || url.searchParams.get("secret") || "";
  const { data: secretOk, error: secretError } = await supabase.rpc("check_skool_webhook_secret", { p_secret: provided });
  if (secretError) {
    console.error("[skool-member-webhook] secret check failed", secretError);
    return json({ error: "Webhook not configured" }, 500);
  }
  if (secretOk !== true) {
    return json({ error: "Unauthorized" }, 401);
  }

  const body = await readBody(req);
  const email = (typeof body.email === "string" && body.email.match(EMAIL_RE)?.[0]) || findEmail(body);
  if (!email) {
    console.warn("[skool-member-webhook] no email in payload", JSON.stringify(body).slice(0, 500));
    return json({ error: "No email found in payload" }, 422);
  }
  const normalized = email.trim().toLowerCase();
  const event = String(body.event || url.searchParams.get("event") || "joined").toLowerCase();
  const status = event === "left" || event === "churned" ? "churned" : "active";
  const community = String(body.community || url.searchParams.get("community") || "") || null;

  const { error: upsertError } = await supabase.from("skool_members").upsert({
    email: normalized,
    community_slug: community,
    status,
    source_event: event,
    updated_at: new Date().toISOString(),
    raw: body,
  }, { onConflict: "email" });
  if (upsertError) {
    console.error("[skool-member-webhook] upsert failed", upsertError);
    return json({ error: "Failed to record member" }, 500);
  }

  const { data: result, error: applyError } = await supabase.rpc("apply_skool_membership", { p_email: normalized });
  if (applyError) {
    console.error("[skool-member-webhook] apply failed", applyError);
    return json({ error: "Recorded, but failed to apply to workspace" }, 500);
  }

  console.log(`[skool-member-webhook] ${normalized} ${status} (${community ?? "?"}) -> ${result}`);
  return json({ success: true, email: normalized, status, result });
});
