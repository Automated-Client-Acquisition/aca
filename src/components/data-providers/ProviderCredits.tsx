import { Coins } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDataProviderCredits, type ProviderBalance } from "@/hooks/useDataProviderCredits";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");

function resetLabel(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** "12.3K credits left", "Unlimited", or null when there is nothing to show. */
export function balanceText(b?: ProviderBalance): string | null {
  if (!b || !b.supported || b.error) return null;
  if (b.unlimited) return b.window?.remaining != null ? `Unlimited, ${compact.format(b.window.remaining)} in window` : "Unlimited";
  if (b.remaining == null) return null;
  return b.period ? `${compact.format(b.remaining)} ${b.unit} left (${b.period})` : `${compact.format(b.remaining)} ${b.unit} left`;
}

/** Low when under 10% of the plan, or under 50 when the plan size is unknown. */
function isLow(b: ProviderBalance) {
  if (b.unlimited || b.remaining == null) return false;
  return b.limit ? b.remaining / b.limit < 0.1 : b.remaining < 50;
}

/**
 * Credits left on one provider's key, as the provider reports it. Renders nothing while loading,
 * for providers without a balance API (Apollo), or when the org has no key for it.
 */
export function ProviderCredits({ provider, className, variant = "pill" }: { provider: string; className?: string; variant?: "pill" | "text" }) {
  const { data } = useDataProviderCredits();
  const b = data?.[provider];
  if (!b) return null;
  const text = b.error ? "Balance unavailable" : !b.supported ? "Balance not reported" : balanceText(b);
  if (!text) return null;
  const low = isLow(b);
  const reset = resetLabel(b.resets_at);

  const detail = (
    <div className="space-y-0.5 text-xs">
      {b.error ? <p>Couldn't read the balance: {b.error}</p> : !b.supported ? <p>This provider doesn't report a balance through its API.</p> : (
        <>
          {b.remaining != null && <p>{full.format(b.remaining)} {b.unit} left{b.limit ? ` of ${full.format(b.limit)}` : ""}{b.period ? ` in the rolling ${b.period} window` : ""}</p>}
          {b.unlimited && <p>Unlimited plan</p>}
          {b.used != null && <p>{full.format(b.used)} used this period</p>}
          {b.window && b.window.remaining != null && (
            <p>{b.window.label}: {full.format(b.window.remaining)}{b.window.limit ? ` of ${full.format(b.window.limit)}` : ""} left{resetLabel(b.window.resets_at) ? `, resets ${resetLabel(b.window.resets_at)}` : ""}</p>
          )}
          {reset && <p>{b.period ? "Window resets" : "Renews"} {reset}</p>}
          {b.plan && <p className="text-muted-foreground">Plan: {b.plan}</p>}
        </>
      )}
    </div>
  );

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums",
            variant === "pill" ? "rounded-full px-2 py-0.5 text-[11px] font-medium" : "text-xs",
            variant === "pill" && (low ? "bg-red-500/10 text-red-600 dark:text-red-400" : b.error || !b.supported ? "bg-muted text-muted-foreground" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"),
            variant === "text" && (low ? "text-red-600 dark:text-red-400" : "text-muted-foreground"),
            className,
          )}
        >
          <Coins className="h-3 w-3" />
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">{detail}</TooltipContent>
    </Tooltip>
  );
}
