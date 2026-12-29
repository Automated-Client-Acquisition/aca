import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useAccountsWithLimits } from "@/hooks/useAccountsWithLimits";
import { useUnipileAccounts } from "@/hooks/useUnipileAccounts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  ExternalLink,
  Loader2,
  Mail,
  MessagesSquare,
  Minus,
  Plus,
} from "lucide-react";

const EXTRA_SEAT_PRICE_USD = 15;

export function AddonsSettings() {
  const { currentOrganization } = useAuth();
  const { data: accountsData } = useAccountsWithLimits();
  const { data: unipileData } = useUnipileAccounts();
  const [searchParams, setSearchParams] = useSearchParams();

  const [extraSeats, setExtraSeats] = useState(0);
  const [seatSubId, setSeatSubId] = useState<string | null>(null);
  const [hasStripeCustomer, setHasStripeCustomer] = useState(false);
  const [qty, setQty] = useState(1);
  const [buyingSeats, setBuyingSeats] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);

  const orgId = currentOrganization?.id ?? unipileData?.organizationId ?? null;
  const hasOwnV2Key = unipileData?.hasV2Key ?? false;
  const activeAccounts = (accountsData?.accounts || []).filter((a) => a.status !== "disconnected");
  const usedSeats = activeAccounts.length;
  const includedSeats = 1;
  const allowedSeats = includedSeats + extraSeats;

  async function loadSeatState(id: string) {
    const { data } = await supabase
      .from("organizations")
      .select("extra_unipile_seats, unipile_seat_subscription_id, stripe_customer_id")
      .eq("id", id)
      .maybeSingle();
    const row = data as {
      extra_unipile_seats?: number | null;
      unipile_seat_subscription_id?: string | null;
      stripe_customer_id?: string | null;
    } | null;
    setExtraSeats(Math.max(0, Number(row?.extra_unipile_seats ?? 0)));
    setSeatSubId(row?.unipile_seat_subscription_id ?? null);
    setHasStripeCustomer(Boolean(row?.stripe_customer_id));
  }

  useEffect(() => {
    if (orgId) void loadSeatState(orgId);
  }, [orgId]);

  const confirmFired = useRef(false);
  useEffect(() => {
    const seatCheckout = searchParams.get("seat_checkout");
    const sessionId = searchParams.get("session_id");
    if (!seatCheckout || !orgId || confirmFired.current) return;
    confirmFired.current = true;

    const clearParams = () => {
      searchParams.delete("seat_checkout");
      searchParams.delete("session_id");
      setSearchParams(searchParams, { replace: true });
    };

    if (seatCheckout === "canceled") {
      toast("Extra seat checkout was canceled.");
      clearParams();
      return;
    }

    if (seatCheckout === "success" && sessionId) {
      void (async () => {
        try {
          const { data, error } = await supabase.functions.invoke("unipile-seat-checkout", {
            body: { action: "confirm", organizationId: orgId, sessionId },
          });
          if (error) throw error;
          if (data?.confirmed) {
            setExtraSeats(Number(data.extraSeats ?? 0));
            toast.success("Extra sender seats unlocked! You can connect them in LinkedIn & social.");
          }
          await loadSeatState(orgId);
        } catch (err) {
          console.error("Failed to confirm seat checkout:", err);
          await loadSeatState(orgId);
        } finally {
          clearParams();
        }
      })();
    }
  }, [searchParams, setSearchParams, orgId]);

  async function handleBuySeats() {
    if (!orgId || buyingSeats) return;
    setBuyingSeats(true);
    try {
      const origin = window.location.origin;
      const { data, error } = await supabase.functions.invoke("unipile-seat-checkout", {
        body: {
          organizationId: orgId,
          quantity: qty,
          origin,
          successUrl: `${origin}/settings?tab=addons&seat_checkout=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${origin}/settings?tab=addons&seat_checkout=canceled`,
        },
      });
      if (error) {
        const errBody = typeof error === "object" && "context" in error
          ? await (error as { context?: { json?: () => Promise<{ error?: string }> } }).context?.json?.().catch(() => null)
          : null;
        throw new Error(errBody?.error || error.message || "Could not start seat checkout");
      }
      if (data?.upgradedImmediately) {
        setExtraSeats(Number(data.extraSeats ?? extraSeats + qty));
        toast.success(`Added ${qty} sender seat${qty === 1 ? "" : "s"} ($${qty * EXTRA_SEAT_PRICE_USD}/mo prorated).`);
        return;
      }
      if (data?.url) {
        window.location.href = data.url as string;
        return;
      }
      throw new Error(data?.error || "Could not open checkout");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add sender seats");
    } finally {
      setBuyingSeats(false);
    }
  }

  async function openBillingPortal() {
    if (!orgId || !hasStripeCustomer || openingPortal) return;
    setOpeningPortal(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-billing-portal", {
        body: {
          organizationId: orgId,
          returnUrl: `${window.location.origin}/settings?tab=addons`,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error as string);
      if (!data?.url) throw new Error("No portal URL returned");
      window.location.href = data.url as string;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't open Stripe portal");
      setOpeningPortal(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Add-ons</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Scale your sending volume with managed sender seats and email infrastructure. No third-party API keys required.
        </p>
      </div>

      {/* Managed LinkedIn & Social Sender Seats */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <MessagesSquare className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">LinkedIn &amp; Social Sender Seats</CardTitle>
                <CardDescription>
                  1 sender included with any plan or $9 7-day Live Trial · ${EXTRA_SEAT_PRICE_USD}/mo per additional sender
                </CardDescription>
              </div>
            </div>
            <Badge variant={usedSeats >= allowedSeats && !hasOwnV2Key ? "destructive" : "secondary"}>
              {hasOwnV2Key ? "BYOK Unipile key active" : `${usedSeats} of ${allowedSeats} seats used`}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600 shrink-0" />
              Connect LinkedIn, Instagram, WhatsApp, or Telegram in 1 click (no Unipile API key needed)
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600 shrink-0" />
              Run outbound DMs, post publishing, and automatic lead magnet delivery from each seat
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600 shrink-0" />
              Cancel or adjust seat count anytime in Stripe
            </li>
          </ul>

          {!hasOwnV2Key && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <div className="inline-flex items-center rounded-md border border-input bg-background">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => setQty((n) => Math.max(1, n - 1))}
                  disabled={qty <= 1 || buyingSeats}
                  aria-label="Decrease seats"
                >
                  <Minus className="h-4 w-4" />
                </Button>
                <span className="w-10 text-center text-sm font-semibold tabular-nums">{qty}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9"
                  onClick={() => setQty((n) => Math.min(50, n + 1))}
                  disabled={qty >= 50 || buyingSeats}
                  aria-label="Increase seats"
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>

              <Button onClick={() => void handleBuySeats()} disabled={!orgId || buyingSeats}>
                {buyingSeats ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    Add {qty} seat{qty === 1 ? "" : "s"} · ${qty * EXTRA_SEAT_PRICE_USD}/mo
                  </>
                )}
              </Button>

              {seatSubId && hasStripeCustomer && (
                <Button variant="outline" onClick={() => void openBillingPortal()} disabled={openingPortal}>
                  {openingPortal ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <ExternalLink className="h-4 w-4 mr-2" />
                  )}
                  Manage seats in Stripe
                </Button>
              )}
            </div>
          )}

          <div className="pt-1">
            <Link
              to="/settings?tab=senders"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              Manage connected accounts <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Managed Email Infrastructure (Microsoft 365) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base">Managed Email Infrastructure (Microsoft 365)</CardTitle>
                <CardDescription>
                  $12.50/mo per tenant · up to 100 sending inboxes (or bring your own)
                </CardDescription>
              </div>
            </div>
            <Badge variant="outline">Volume-ready</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600 shrink-0" />
              Up to 100 Microsoft 365 sending mailboxes per tenant for $12.50/mo
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600 shrink-0" />
              Automated DNS setup, sender rotation, and shared warmup ready
            </li>
            <li className="flex items-center gap-2">
              <Check className="h-4 w-4 text-emerald-600 shrink-0" />
              Or connect your own existing Gmail, Outlook, or SMTP mailboxes for free
            </li>
          </ul>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline">
              <Link to="/settings?tab=email-infra">
                Configure domains &amp; tenants <ArrowRight className="h-4 w-4 ml-2" />
              </Link>
            </Button>
            <Button asChild variant="ghost">
              <Link to="/settings?tab=mailboxes">View mailboxes</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
