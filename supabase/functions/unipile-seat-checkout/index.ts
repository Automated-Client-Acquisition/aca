import { hostedOnlyResponse } from "../_shared/site-config.ts";
// ============================================================================
// unipile-seat-checkout
// ----------------------------------------------------------------------------
// Purchases or increments platform-managed Unipile sender seats ($15/mo each)
// on top of the 1 included seat per organization.
//
// - If the org already has an active unipile_seat_subscription_id in Stripe,
//   increments the subscription item quantity immediately (with proration)
//   so they don't have to re-enter their card.
// - Otherwise creates a Stripe Checkout session (reusing stripe_customer_id if
//   present) with adjustable quantity ($15/mo per seat).
// - action: "confirm" reconciles a completed Checkout session immediately upon
//   return to /settings?tab=senders.
// ============================================================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import Stripe from "npm:stripe@^17.0.0";
import { assertOrgAccess, unauthorized } from "../_shared/org-access.ts";
import { PUBLIC_SITE_URL } from "../_shared/site-config.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SEAT_PRICE_CENTS = 1500; // $15/mo per extra platform-managed Unipile sender seat

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

serve(async (req) => {
  const unavailable = hostedOnlyResponse("Managed sender billing");
  if (unavailable) return unavailable;
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) return json({ error: "Stripe is not configured" }, 500);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body = await req.json();
    const organizationId = typeof body?.organizationId === "string" ? body.organizationId.trim() : "";
    if (!organizationId) return json({ error: "organizationId is required" }, 400);

    try {
      await assertOrgAccess(req, supabase, organizationId);
    } catch (authErr) {
      return unauthorized(authErr, corsHeaders);
    }

    const stripe = new Stripe(stripeKey, {
      apiVersion: "2024-12-18.acacia" as Stripe.LatestApiVersion,
      httpClient: Stripe.createFetchHttpClient(),
    });

    // ── Action: confirm completed Checkout session immediately on return ───
    if (body?.action === "confirm") {
      const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim() : "";
      if (!sessionId) return json({ error: "sessionId is required" }, 400);

      const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ["subscription"],
      });

      if (
        session.metadata?.kind !== "unipile_seat" ||
        session.metadata?.organization_id !== organizationId
      ) {
        return json({ error: "Checkout session does not match this organization" }, 403);
      }

      if (session.payment_status !== "paid" && session.status !== "complete") {
        return json({ confirmed: false, status: session.status });
      }

      const sub = typeof session.subscription === "string"
        ? await stripe.subscriptions.retrieve(session.subscription)
        : session.subscription;

      const qty = Math.max(1, sub?.items?.data?.[0]?.quantity ?? Number(session.metadata?.seats || 1));
      const subId = sub?.id ?? (typeof session.subscription === "string" ? session.subscription : null);
      const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;

      const updatePayload: Record<string, unknown> = {
        extra_unipile_seats: qty,
        ...(subId ? { unipile_seat_subscription_id: subId } : {}),
        ...(customerId ? { stripe_customer_id: customerId } : {}),
      };

      const { error: updErr } = await supabase
        .from("organizations")
        .update(updatePayload)
        .eq("id", organizationId);
      if (updErr) throw updErr;

      return json({ confirmed: true, extraSeats: qty, allowedSeats: 1 + qty });
    }

    // ── Default action: add seats (upgrade existing sub or open Checkout) ──
    const quantity = Math.min(50, Math.max(1, Math.floor(Number(body?.quantity ?? 1) || 1)));

    const { data: org, error: orgErr } = await supabase
      .from("organizations")
      .select("id, name, stripe_customer_id, unipile_seat_subscription_id, extra_unipile_seats")
      .eq("id", organizationId)
      .maybeSingle();
    if (orgErr || !org) return json({ error: "Organization not found" }, 404);

    // If the org already has an active seat add-on subscription, increment its quantity directly.
    if (org.unipile_seat_subscription_id) {
      try {
        const existingSub = await stripe.subscriptions.retrieve(org.unipile_seat_subscription_id);
        if (existingSub.status === "active" || existingSub.status === "trialing") {
          const item = existingSub.items.data[0];
          if (item) {
            const newQty = (item.quantity ?? 0) + quantity;
            await stripe.subscriptions.update(existingSub.id, {
              items: [{ id: item.id, quantity: newQty }],
              proration_behavior: "create_prorations",
              metadata: {
                kind: "unipile_seat",
                organization_id: organizationId,
                seats: String(newQty),
              },
            });
            await supabase
              .from("organizations")
              .update({ extra_unipile_seats: newQty })
              .eq("id", organizationId);
            return json({
              upgradedImmediately: true,
              extraSeats: newQty,
              allowedSeats: 1 + newQty,
            });
          }
        }
      } catch (subErr) {
        console.warn("[unipile-seat-checkout] Existing seat subscription lookup failed, falling back to new checkout:", subErr);
      }
    }

    const origin = (
      typeof body?.origin === "string" && /^https?:\/\//.test(body.origin)
        ? body.origin
        : req.headers.get("origin") || PUBLIC_SITE_URL
    ).replace(/\/$/, "");

    const successUrl =
      typeof body?.successUrl === "string" && body.successUrl.startsWith("http")
        ? body.successUrl
        : `${origin}/settings?tab=senders&seat_checkout=success&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl =
      typeof body?.cancelUrl === "string" && body.cancelUrl.startsWith("http")
        ? body.cancelUrl
        : `${origin}/settings?tab=senders&seat_checkout=canceled`;

    const configuredPriceId = Deno.env.get("STRIPE_UNIPILE_SEAT_PRICE_ID")?.trim();
    const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = configuredPriceId
      ? {
          price: configuredPriceId,
          quantity,
          adjustable_quantity: { enabled: true, minimum: 1, maximum: 50 },
        }
      : {
          price_data: {
            currency: "usd",
            unit_amount: SEAT_PRICE_CENTS,
            recurring: { interval: "month" },
            product_data: {
              name: "ACA Extra Sender Seat",
              description: "Additional managed LinkedIn, Instagram, WhatsApp, or Telegram account (no API key needed)",
            },
          },
          quantity,
          adjustable_quantity: { enabled: true, minimum: 1, maximum: 50 },
        };

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: "subscription",
      line_items: [lineItem],
      success_url: successUrl,
      cancel_url: cancelUrl,
      allow_promotion_codes: true,
      metadata: {
        kind: "unipile_seat",
        organization_id: organizationId,
        seats: String(quantity),
      },
      subscription_data: {
        metadata: {
          kind: "unipile_seat",
          organization_id: organizationId,
          seats: String(quantity),
        },
      },
    };

    if (org.stripe_customer_id) {
      sessionParams.customer = org.stripe_customer_id;
    }

    const session = await stripe.checkout.sessions.create(sessionParams);
    return json({ url: session.url, sessionId: session.id });
  } catch (error) {
    console.error("[unipile-seat-checkout] Error:", error);
    return json(
      { error: error instanceof Error ? error.message : "Could not start seat checkout" },
      500,
    );
  }
});
