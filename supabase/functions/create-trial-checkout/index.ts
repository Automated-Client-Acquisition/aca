import { hostedOnlyResponse } from "../_shared/site-config.ts";
// ============================================================================
// create-trial-checkout
// ----------------------------------------------------------------------------
// Starts the no-card 3-day sandbox or creates the Operator Checkout session.
// Eligible customers pay the one-time live-sender fee and renew after 7 days.
//
// Gated by the HMAC provisioning token issued by provision-playbook-workspace
// so the page can call this anonymously right after onboarding without
// exposing the service role key.
// ============================================================================

import { createClient } from "npm:@supabase/supabase-js@^2.39.0";
import Stripe from "npm:stripe@^17.0.0";
import { verifyProvisioningToken } from "../_shared/provisioning-token.ts";
import { APP_URL, hostedOnlyResponse } from "../_shared/site-config.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface Payload {
  // Path 1: anonymous onboarding flow (kept for backwards compat - unused
  // now that card collection moved in-app, but the endpoint still accepts it).
  provisioningToken?: string;
  // Path 2: authenticated in-app flow (from the trial banner). The caller
  // is a logged-in member of organizationId; we verify membership before
  // creating the Stripe Checkout session.
  organizationId?: string;
  plan?: "monthly" | "yearly";
  /** "live_sender_trial": $9 today for a 7-day full live trial that unlocks the
   *  included managed Unipile sender seat (7-day subscription trial, recurring
   *  Operator plan starts after 7 days). Protects Unipile per-seat monthly COGS. */
  mode?: "default" | "live_sender_trial";
  successUrl?: string;
  cancelUrl?: string;
  /**
   * - "create": open Stripe Checkout ($9 7-day Live Trial, or immediate billing if trial expired/canceled)
   * - "confirm": reconcile a completed Checkout session immediately on return
   * - "start_sandbox": activate the free 3-day no-card sandbox (pending_checkout -> trialing +3d)
   */
  action?: "create" | "confirm" | "start_sandbox";
  sessionId?: string;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// First-party operational telemetry: no card details, email, checkout URL,
// token or raw provider error. Never let a reporting failure block access.
async function activationEvent(db: ReturnType<typeof createClient>, orgId: string, eventType: string, detailCode?: string) {
  try {
    const { error } = await db.from("aca_activation_events").insert({
      organization_id: orgId, event_type: eventType, detail_code: detailCode ?? null,
    });
    if (error) console.warn("[create-trial-checkout] activation event failed", eventType, error.code);
  } catch {
    console.warn("[create-trial-checkout] activation event failed", eventType);
  }
}

Deno.serve(async (req) => {
  const unavailable = hostedOnlyResponse("Managed sender billing");
  if (unavailable) return unavailable;
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const hostedOnly = hostedOnlyResponse("Checkout", corsHeaders);
  if (hostedOnly) return hostedOnly;


  let telemetry: { db: ReturnType<typeof createClient>; orgId: string; event: string } | null = null;
  try {
    const body: Payload = await req.json();
    const action = body.action || "create";
    if (action === "create" && body.plan !== "monthly" && body.plan !== "yearly") {
      return json({ error: "plan must be 'monthly' or 'yearly'" }, 400);
    }

    // Resolve the organization either from a provisioning token (anonymous
    // onboarding flow) or from a logged-in user with org membership.
    let organizationId: string;
    if (body.provisioningToken) {
      try {
        const payload = await verifyProvisioningToken(body.provisioningToken);
        organizationId = payload.organizationId;
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : "Invalid token" }, 401);
      }
    } else if (body.organizationId) {
      // Auth path. The user must be a member of organizationId.
      const authHeader = req.headers.get("Authorization");
      if (!authHeader) return json({ error: "Authorization header required" }, 401);

      const userClient = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!,
        { global: { headers: { Authorization: authHeader } } },
      );
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData?.user) return json({ error: "Not authenticated" }, 401);

      // Service-role lookup of membership.
      const svc = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      );
      const { data: member } = await svc
        .from("users")
        .select("organization_id")
        .eq("id", userData.user.id)
        .maybeSingle();
      let isMember = member?.organization_id === body.organizationId;
      if (!isMember) {
        const { data: orgMember } = await svc
          .from("organization_members")
          .select("id")
          .eq("user_id", userData.user.id)
          .eq("organization_id", body.organizationId)
          .maybeSingle();
        isMember = Boolean(orgMember);
      }
      if (!isMember) {
        return json({ error: "Not a member of this organization" }, 403);
      }
      organizationId = body.organizationId;
    } else {
      return json({ error: "Either provisioningToken or organizationId required" }, 400);
    }

    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    const monthlyPrice = Deno.env.get("STRIPE_PRICE_OPERATOR_MONTHLY");
    const yearlyPrice = Deno.env.get("STRIPE_PRICE_OPERATOR_YEARLY");
    if (!stripeKey) return json({ error: "Stripe not configured" }, 500);
    if (!monthlyPrice || !yearlyPrice) return json({ error: "Stripe price IDs not configured" }, 500);

    const stripe = new Stripe(stripeKey, { apiVersion: "2024-09-30.acacia" });

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: org } = await supabase
      .from("organizations")
      .select("id, name, stripe_customer_id, stripe_subscription_id, subscription_status, trial_ends_at, attribution")
      .eq("id", organizationId)
      .maybeSingle();
    if (!org) return json({ error: "Organization not found" }, 404);
    telemetry = { db: supabase, orgId: org.id, event: action === "create" ? "checkout_error" : action === "confirm" ? "checkout_confirm_error" : "sandbox_error" };

    if (action === "start_sandbox") {
      // Already active or has a Stripe subscription -> let them straight in.
      if (org.stripe_subscription_id || org.subscription_status === "active") {
        return json({ alreadyActive: true, started: true });
      }
      // If they already have an active unexpired sandbox trial, return it idempotently.
      const existingEndsAt = org.trial_ends_at ? new Date(org.trial_ends_at).getTime() : null;
      if (org.subscription_status === "trialing" && existingEndsAt && existingEndsAt > Date.now()) {
        return json({ started: true, trialEndsAt: org.trial_ends_at });
      }
      // Never grant a second free sandbox to an org whose trial expired or was canceled.
      if (org.subscription_status === "canceled" || (existingEndsAt !== null && existingEndsAt <= Date.now())) {
        return json({ error: "Your free sandbox trial has already been used.", trialAlreadyUsed: true }, 402);
      }

      const sandboxEndsAt = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
      const { error: sandboxErr } = await supabase
        .from("organizations")
        .update({
          subscription_status: "trialing",
          trial_ends_at: sandboxEndsAt,
        })
        .eq("id", org.id);
      if (sandboxErr) {
        await activationEvent(supabase, org.id, "sandbox_error", "workspace_update_failed");
        console.error("[create-trial-checkout] start_sandbox update failed:", sandboxErr);
        return json({ error: "Could not start your free sandbox - try again in a moment" }, 500);
      }
      await activationEvent(supabase, org.id, "sandbox_started");
      return json({ started: true, trialEndsAt: sandboxEndsAt });
    }

    if (action === "confirm") {
      if (!body.sessionId) return json({ error: "sessionId required" }, 400);
      const session = await stripe.checkout.sessions.retrieve(body.sessionId, { expand: ["subscription"] });
      // The session must belong to the org this caller proved it owns.
      if (session.metadata?.organization_id !== org.id) return json({ error: "Session does not match workspace" }, 403);
      if (session.status !== "complete" || !session.subscription) {
        return json({ confirmed: false, status: session.status });
      }
      const sub = session.subscription as Stripe.Subscription;
      if (session.metadata?.source === "live_sender_trial") {
        // Never activate an unpaid or mismatched Checkout session. A fully
        // discounted authorized promo can legitimately need no payment.
        if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
          return json({ confirmed: false, status: session.payment_status });
        }
        if (sub.metadata?.organization_id !== org.id || sub.metadata?.source !== "live_sender_trial") {
          return json({ error: "Subscription does not match workspace" }, 403);
        }
        if (org.stripe_subscription_id && org.stripe_subscription_id !== sub.id) {
          return json({ error: "Workspace already has another subscription" }, 409);
        }
        if (!org.stripe_subscription_id && org.subscription_status === "active") {
          return json({ error: "Workspace already has active access" }, 409);
        }
        if (sub.status !== "trialing" && sub.status !== "active") {
          return json({ confirmed: false, status: sub.status });
        }
      }
      const update: Record<string, unknown> = {
        stripe_customer_id: session.customer as string,
        stripe_subscription_id: sub.id,
        subscription_status: sub.status,
        trial_ends_at: sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null,
      };
      if (session.metadata?.plan_tier) {
        update.plan_tier = session.metadata.plan_tier;
      }
      let reconciliation = supabase.from("organizations").update(update).eq("id", org.id);
      if (session.metadata?.source === "live_sender_trial") {
        reconciliation = reconciliation.or(`stripe_subscription_id.is.null,stripe_subscription_id.eq.${sub.id}`);
      }
      const { error: updErr } = await reconciliation;
      if (updErr) {
        await activationEvent(supabase, org.id, "checkout_confirm_error", "workspace_update_failed");
        console.error("[create-trial-checkout] confirm update failed:", updErr);
        return json({ error: "Could not activate the trial yet - try again in a moment" }, 500);
      }
      await activationEvent(supabase, org.id, "checkout_confirmed", sub.status);
      return json({ confirmed: true, status: sub.status, trialEndsAt: update.trial_ends_at });
    }

    // Already has access (Skool member, comped, or an existing subscription):
    // never open a second checkout that would bill them.
    // ('trialing' without a Stripe sub is the old no-card trial: those orgs
    // still need this checkout to add a card, so they are not blocked here.)
    if (org.stripe_subscription_id || org.subscription_status === "active") {
      return json({ alreadyActive: true });
    }

    // Derive eligibility from the ORG, never from the request body - a client-supplied
    // trial length would let anyone grant themselves one.
    const priorTrialEndsAtMs = org.trial_ends_at ? new Date(org.trial_ends_at).getTime() : null;
    const hasExpiredTrial = priorTrialEndsAtMs !== null && priorTrialEndsAtMs <= Date.now();
    const wasCanceled = org.subscription_status === "canceled";
    // Never grant a second trial to an org whose trial already expired or
    // whose subscription was previously canceled — bill the plan immediately.
    const chargeImmediately = hasExpiredTrial || wasCanceled;

    // Unified single trial offer across the entire app:
    // - Active sandbox / fresh signup -> $9 today for a 7-day Live Trial
    //   (covers Unipile monthly per-account COGS and unlocks the included sender seat),
    //   then $67/mo or $490/yr starting on day 7.
    // - Expired trial or canceled org -> immediate billing ($67/mo or $490/yr today).
    const isLiveSenderTrial = !chargeImmediately;
    const trialDays = isLiveSenderTrial ? 7 : 0;

    const liveSenderTrialPrice = Deno.env.get("STRIPE_PRICE_LIVE_SENDER_TRIAL")?.trim();

    // Look up the email from any member so Stripe can prefill it.
    const { data: member } = await supabase
      .from("users")
      .select("email")
      .eq("organization_id", org.id)
      .limit(1)
      .maybeSingle();

    const priceId = body.plan === "monthly" ? monthlyPrice : yearlyPrice;
    const planTier = body.plan === "monthly" ? "operator_monthly" : "operator_yearly";

    const origin = req.headers.get("origin") || APP_URL;
    const successUrl = body.successUrl || `${origin}/get-started?step=ready&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = body.cancelUrl || `${origin}/get-started?step=billing&canceled=1`;

    // Stripe Checkout supports one-time prices on the first subscription invoice
    // during a recurring-price trial. A no-proration billing anchor with a
    // one-time line is rejected by Stripe. Charge the $9 line now, and begin
    // the recurring plan at the end of the actual seven-day trial.

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
      { price: priceId, quantity: 1 },
    ];
    if (isLiveSenderTrial) {
      lineItems.push(
        liveSenderTrialPrice
          ? { price: liveSenderTrialPrice, quantity: 1 }
          : {
              price_data: {
                currency: "usd",
                unit_amount: 900,
                product_data: {
                  name: "7-Day Live Sender Trial",
                  description:
                    "Unlocks 1 included managed sender seat (LinkedIn, Instagram, WhatsApp, or Email) for a full 7-day live trial.",
                },
              },
              quantity: 1,
            },
      );
    }

    const checkoutSource = chargeImmediately ? "direct_upgrade" : "live_sender_trial";
    const subSource = chargeImmediately ? "direct_upgrade" : "live_sender_trial";
    const trialShape = chargeImmediately ? "immediate_billing" : "live_sender_9_dollar_7d";

    await activationEvent(supabase, org.id, "checkout_attempted", trialShape);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: lineItems,
      subscription_data: {
        ...(isLiveSenderTrial
          ? { trial_period_days: trialDays }
          : {}),
        metadata: {
          organization_id: org.id,
          plan_tier: planTier,
          source: subSource,
          trial_shape: trialShape,
        },
      },
      customer: org.stripe_customer_id || undefined,
      customer_email: org.stripe_customer_id ? undefined : member?.email,
      payment_method_collection: "always",
      allow_promotion_codes: true,
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: {
        organization_id: org.id,
        plan_tier: planTier,
        source: checkoutSource,
        trial_shape: trialShape,
      },
    });

    await activationEvent(supabase, org.id, "checkout_created", trialShape);
    return json({ url: session.url, sessionId: session.id });
  } catch (e) {
    if (telemetry) await activationEvent(telemetry.db, telemetry.orgId, telemetry.event, "handler_exception");
    console.error("[create-trial-checkout] error:", e);
    return json({ error: e instanceof Error ? e.message : "Unknown error" }, 500);
  }
});
