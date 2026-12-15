import { useState } from "react";
import { Link } from "react-router-dom";
import { Rocket, Sparkles, Workflow, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEnrichmentProviders } from "@/hooks/useDataTables";

/** First actions for a prospect list generated during onboarding. */
export function OnboardingTableBanner({ listId, withEmail }: { listId: string; withEmail?: number }) {
  const storageKey = `aca:onboarding-banner:${listId}`;
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(storageKey) === "1"; } catch { return false; }
  });
  const { data: providers } = useEnrichmentProviders();
  const hasQuickEnrich = !!providers?.find((p) => p.id === "quickenrich")?.has_key;
  if (hidden) return null;

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-amber-50/70 px-4 py-2.5 text-sm dark:bg-amber-950/20">
      <Sparkles className="h-4 w-4 shrink-0 text-amber-600" />
      <p className="min-w-0 flex-1 text-foreground/80">
        <strong className="font-semibold text-foreground">Built from your website.</strong>{" "}
        Review your prospects, check your strategy, then connect the accounts you want to send from.{" "}
        {hasQuickEnrich
          ? "Press ▶ on Work email to find their emails, then send them to Ready to contact."
          : `${withEmail ? `${withEmail} have work email data indicated by the provider. ` : ""}Set up sending to connect your inboxes, LinkedIn and your own data keys.`}
      </p>
      <Button asChild variant="cta" size="sm" className="h-8">
        <Link to="/setup"><Rocket className="mr-1.5 h-3.5 w-3.5" />Set up sending</Link>
      </Button>
      <Button asChild variant="outline" size="sm" className="h-8">
        <Link to="/strategy">Your strategy</Link>
      </Button>
      <Button asChild variant="outline" size="sm" className="h-8">
        <Link to="/automations?kind=workflow"><Workflow className="mr-1.5 h-3.5 w-3.5" />Your workflow</Link>
      </Button>
      <button
        type="button"
        aria-label="Hide"
        className="rounded p-1 text-muted-foreground hover:bg-muted"
        onClick={() => { setHidden(true); try { localStorage.setItem(storageKey, "1"); } catch { /* optional */ } }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
