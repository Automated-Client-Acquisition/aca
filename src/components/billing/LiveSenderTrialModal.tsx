import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, KeyRound, Loader2, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface LiveSenderTrialModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional provider name (e.g. "LinkedIn", "Instagram") to personalize copy. */
  providerLabel?: string;
  /** Path to return to after Stripe Checkout (default: "/settings?tab=senders"). */
  returnPath?: string;
}

/**
 * Unlocks the org's included managed Unipile sender seat via a $9 7-day Live
 * Sender Trial (billing_cycle_anchor +7d, then $67/mo or $490/yr). Protects
 * Unipile per-connected-account monthly COGS while giving serious users a full
 * week to launch live outreach and see real replies.
 */
export function LiveSenderTrialModal({
  open,
  onOpenChange,
  providerLabel,
  returnPath = "/settings?tab=senders",
}: LiveSenderTrialModalProps) {
  const { currentOrganization } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<"monthly" | "yearly">("monthly");
  const [loading, setLoading] = useState(false);

  async function handleStartLiveTrial() {
    if (!currentOrganization?.id || loading) return;
    setLoading(true);
    try {
      const origin = window.location.origin;
      const separator = returnPath.includes("?") ? "&" : "?";
      const { data, error } = await supabase.functions.invoke("create-trial-checkout", {
        body: {
          organizationId: currentOrganization.id,
          plan: selectedPlan,
          mode: "live_sender_trial",
          successUrl: `${origin}${returnPath}${separator}live_trial=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${origin}${returnPath}${separator}live_trial=canceled`,
        },
      });
      if (error) {
        const errBody =
          typeof error === "object" && "context" in error
            ? await (error as { context?: { json?: () => Promise<{ error?: string }> } }).context
                ?.json?.()
                .catch(() => null)
            : null;
        throw new Error(errBody?.error || error.message || "Could not open checkout");
      }
      if (data?.alreadyActive) {
        toast.success("Your plan is already active — you can connect your sender now.");
        onOpenChange(false);
        return;
      }
      if (data?.error) throw new Error(data.error as string);
      if (!data?.url) throw new Error("No checkout URL returned");
      window.location.href = data.url as string;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start live sender trial");
      setLoading(false);
    }
  }

  const targetChannel = providerLabel ? `your ${providerLabel} account` : "your live sender";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2">
            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/15">
              <Zap className="h-3 w-3 mr-1" />
              7-Day Live Trial · $9
            </Badge>
          </div>
          <DialogTitle className="text-xl">
            Connect {targetChannel} — $9 for 7 days
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            Go live with your dedicated LinkedIn, Instagram, WhatsApp, or Email sender for a full week — enough time to launch outreach and see real replies before your plan starts.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {/* What's included */}
          <div className="rounded-lg border bg-muted/30 p-3.5 space-y-2 text-sm">
            <div className="flex items-start gap-2.5">
              <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <span className="font-medium text-foreground">1 sender account included</span>{" "}
                <span className="text-muted-foreground">(normally $15/mo — zero API keys or setup)</span>
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <span className="font-medium text-foreground">7 full days live</span>{" "}
                <span className="text-muted-foreground">so connection requests and real replies land in your inbox</span>
              </span>
            </div>
            <div className="flex items-start gap-2.5">
              <Check className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <span className="font-medium text-foreground">1-click cancel anytime</span>{" "}
                <span className="text-muted-foreground">before day 7 and pay nothing else</span>
              </span>
            </div>
          </div>

          {/* Plan after 7 days */}
          <div className="space-y-2">
            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              After your 7-day live trial
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedPlan("monthly")}
                className={cn(
                  "rounded-lg border p-3 text-left transition-colors",
                  selectedPlan === "monthly"
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border hover:border-muted-foreground/40",
                )}
              >
                <div className="text-xs font-medium text-muted-foreground">Monthly</div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-lg font-bold">$67</span>
                  <span className="text-xs text-muted-foreground">/mo</span>
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">Starts in 7 days</div>
              </button>

              <button
                type="button"
                onClick={() => setSelectedPlan("yearly")}
                className={cn(
                  "rounded-lg border p-3 text-left transition-colors relative",
                  selectedPlan === "yearly"
                    ? "border-primary bg-primary/5 ring-1 ring-primary"
                    : "border-border hover:border-muted-foreground/40",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium text-muted-foreground">Yearly</span>
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-0">
                    Save 39%
                  </Badge>
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="text-lg font-bold">$490</span>
                  <span className="text-xs text-muted-foreground">/yr</span>
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">~$41/mo · Starts in 7 days</div>
              </button>
            </div>
          </div>

          <Button
            onClick={handleStartLiveTrial}
            disabled={loading}
            className="w-full h-11 text-sm font-semibold"
            size="lg"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Opening Stripe Checkout…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 mr-2" />
                Go live for $9 today
              </>
            )}
          </Button>

          <div className="flex items-center justify-between gap-3 pt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              $9 today · {selectedPlan === "yearly" ? "$490/yr" : "$67/mo"} in 7 days · Cancel in 1 click
            </span>
            <Link
              to="/settings?tab=api-keys"
              onClick={() => onOpenChange(false)}
              className="inline-flex items-center gap-1 text-foreground/80 hover:text-foreground underline underline-offset-2 shrink-0"
            >
              <KeyRound className="h-3 w-3" />
              Own Unipile key? Connect free
            </Link>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
