// ============================================================================
// skool-claim
// ----------------------------------------------------------------------------
// Lets a Skool community member who signed up to ACA with a different email
// unlock Pro without a card. Two steps, both from the /get-started trial step:
//
//   { action: "send",   email }        → emails a 6-digit code to the Skool email
//   { action: "verify", email, code }  → on a match, links the membership to the
//                                        caller's workspace (link_skool_member_to_org)
//
// The caller proves which workspace it is either with the provisioning token
// (email signup, not signed in yet) or a signed-in session (Google signup).
//
// "send" answers the same whether or not the email is a member, so this can't
// be used to find out who is in the community.
// ============================================================================

import { createClient } from "npm:@supabase/supabase-js@^2.39.0";
import { verifyProvisioningToken } from "../_shared/provisioning-token.ts";
import { fromAddress } from "../_shared/site-config.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

interface Payload {
  action: "send" | "verify";
  email: string;
  code?: string;
  provisioningToken?: string;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function hashCode(orgId: string, email: string, code: string): Promise<string> {
  const data = new TextEncoder().encode(`${orgId}:${email}:${code}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function sixDigits(): string {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(n[0] % 1_000_000).padStart(6, "0");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body: Payload = await req.json();
    const email = (body.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) return json({ error: "Enter the email you joined Skool with." }, 400);
    if (body.action !== "send" && body.action !== "verify") return json({ error: "Unknown action" }, 400);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Resolve the caller's workspace.
    let orgId: string | null = null;
    if (body.provisioningToken) {
      try {
        orgId = (await verifyProvisioningToken(body.provisioningToken)).organizationId;
      } catch {
        return json({ error: "This setup link has expired. Sign in to continue." }, 401);
      }
    } else {
      const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: caller } = jwt ? await supabase.auth.getUser(jwt) : { data: null };
      const userId = caller?.user?.id;
      if (!userId) return json({ error: "Sign in to continue." }, 401);
      const { data: row } = await supabase.from("users").select("organization_id").eq("id", userId).maybeSingle();
      orgId = row?.organization_id ?? null;
    }
    if (!orgId) return json({ error: "Workspace not found" }, 404);

    if (body.action === "send") {
      // 5 codes per workspace per hour, fail closed: this sends real email.
      const { data: allowed, error: rlErr } = await supabase.rpc("check_provisioning_rate_limit", {
        p_key: `skoolclaim:${orgId}`, p_limit: 5, p_window_seconds: 3600,
      });
      if (rlErr || allowed === false) return json({ error: "Too many codes requested. Try again in an hour." }, 429);

      const { data: member } = await supabase
        .from("skool_members")
        .select("status, claimed_organization_id")
        .eq("email", email)
        .maybeSingle();
      const eligible = member?.status === "active" && (!member.claimed_organization_id || member.claimed_organization_id === orgId);

      if (eligible) {
        const code = sixDigits();
        await supabase.from("skool_claim_codes").insert({
          organization_id: orgId,
          email,
          code_hash: await hashCode(orgId, email, code),
          expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
        });
        const apiKey = Deno.env.get("RESEND_API_KEY");
        if (!apiKey) {
          console.error("[skool-claim] RESEND_API_KEY missing");
          return json({ error: "Email is not configured - contact support." }, 500);
        }
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: fromAddress("noreply"),
            to: [email],
            subject: `Your ACA community code: ${code}`,
            html: `<p>Your code to unlock ACA Pro as a Skool community member:</p>
<p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p>
<p>It expires in 15 minutes. If you didn't ask for this, ignore this email.</p>`,
          }),
        });
        if (!res.ok) {
          console.error("[skool-claim] send failed", res.status, (await res.text()).slice(0, 200));
          return json({ error: "Could not send the code. Try again in a minute." }, 502);
        }
      } else {
        console.log(`[skool-claim] send for non-eligible email (org ${orgId})`);
      }
      // Same answer either way.
      return json({ sent: true });
    }

    // verify
    const code = (body.code || "").replace(/\D/g, "");
    if (code.length !== 6) return json({ error: "Enter the 6-digit code from the email." }, 400);

    const { data: row } = await supabase
      .from("skool_claim_codes")
      .select("id, code_hash, attempts, expires_at, consumed_at")
      .eq("organization_id", orgId)
      .eq("email", email)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!row || row.consumed_at || Date.parse(row.expires_at) < Date.now() || row.attempts >= MAX_ATTEMPTS) {
      return json({ error: "That code has expired. Send a new one." }, 400);
    }
    if ((await hashCode(orgId, email, code)) !== row.code_hash) {
      await supabase.from("skool_claim_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id);
      return json({ error: "That code doesn't match. Check the email and try again." }, 400);
    }
    await supabase.from("skool_claim_codes").update({ consumed_at: new Date().toISOString() }).eq("id", row.id);

    const { data: result, error: linkErr } = await supabase.rpc("link_skool_member_to_org", { p_email: email, p_org_id: orgId });
    if (linkErr) {
      console.error("[skool-claim] link failed", linkErr);
      return json({ error: "Could not link your membership. Contact support." }, 500);
    }
    if (result === "activated" || result === "already_active") return json({ activated: true });
    if (result === "claimed_elsewhere") return json({ error: "That Skool membership is already linked to another workspace." }, 409);
    if (result === "stripe_managed") return json({ error: "This workspace already has a paid subscription. Contact support to switch it to community access." }, 409);
    return json({ error: "We couldn't find an active community membership for that email." }, 404);
  } catch (e) {
    console.error("[skool-claim] error:", e);
    return json({ error: e instanceof Error ? e.message : "Unknown error" }, 500);
  }
});
