import { ArrowRight, Check, Database, Loader2, Mail, PenLine } from "lucide-react";
import { useOnboardingState } from "@/hooks/useOnboardingState";

interface OnboardingWelcomeProps {
  onNext: () => void;
  onSkipAll?: () => void;
}

export function OnboardingWelcome({ onNext, onSkipAll }: OnboardingWelcomeProps) {
  const { isLoading } = useOnboardingState();

  return (
    <div className="gs-bezel gs-bezel--ready">
      <div className="gs-card" style={{ textAlign: "center" }}>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <div className="gs-echo">
            <span className="gs-echo__pill">
              <span className="gs-echo__dot" aria-hidden="true" />
              Workspace setup · Under 2 minutes
            </span>
          </div>
        </div>

        <h1 className="gs-h1" style={{ marginBottom: 12 }}>
          Welcome to your <em>ACA workspace.</em>
        </h1>

        <p className="gs-lead" style={{ maxWidth: 540, margin: "0 auto 24px" }}>
          Connect your own AI keys and start running enrichment, outbound sequences, and inbound content from one place.
        </p>

        <ul className="gs-deliverables" style={{ textAlign: "left", marginBottom: 22 }}>
          <li>
            <span className="gs-deliverables__icon" aria-hidden="true">
              <Database size={15} />
            </span>
            <span className="gs-deliverables__txt">
              <strong>Enrich &amp; Qualify</strong>
              <span>5-key waterfall, ICP scoring, email verification, and firewall checks</span>
            </span>
          </li>
          <li>
            <span className="gs-deliverables__icon" aria-hidden="true">
              <Mail size={15} />
            </span>
            <span className="gs-deliverables__txt">
              <strong>Cold Email &amp; LinkedIn</strong>
              <span>M365 mailboxes, multi-channel flows, and instant stop-on-reply</span>
            </span>
          </li>
          <li>
            <span className="gs-deliverables__icon" aria-hidden="true">
              <PenLine size={15} />
            </span>
            <span className="gs-deliverables__txt">
              <strong>Content &amp; Lead Magnets</strong>
              <span>Turn one idea into posts, carousels, videos, and keyword auto-DMs</span>
            </span>
          </li>
        </ul>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "8px 18px",
            fontSize: 12.5,
            color: "var(--gs-muted)",
            marginBottom: 22,
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Check size={14} style={{ color: "var(--gs-emerald)" }} /> Bring your own keys at cost
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Check size={14} style={{ color: "var(--gs-emerald)" }} /> Zero credit markups
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <Check size={14} style={{ color: "var(--gs-emerald)" }} /> Unlimited seats &amp; leads
          </span>
        </div>

        <div className="gs-ready-actions" style={{ justifyContent: "center" }}>
          <button
            type="button"
            className="gs-btn gs-btn--primary"
            onClick={onNext}
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Loading…
              </>
            ) : (
              <>
                Connect my AI keys
                <ArrowRight size={16} />
              </>
            )}
          </button>
          {onSkipAll && (
            <button
              type="button"
              className="gs-btn gs-btn--outline"
              onClick={onSkipAll}
              disabled={isLoading}
            >
              Explore workspace first
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
