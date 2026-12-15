import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Check } from "lucide-react";
import { OnboardingWelcome } from "@/components/onboarding/OnboardingWelcome";
import { OnboardingQuickSetup } from "@/components/onboarding/OnboardingQuickSetup";
import { OnboardingQuickWin } from "@/components/onboarding/OnboardingQuickWin";
import { OnboardingOutboundWin } from "@/components/onboarding/OnboardingOutboundWin";
import { useOnboardingState, type OnboardingStep } from "@/hooks/useOnboardingState";
import { loadPendingSignalSelection, type PendingSignalSelection } from "@/lib/signalSelection";
import "@/styles/onboarding-account.css";

const STEP_ORDER: OnboardingStep[] = [
  "welcome",
  "setup",
  "quick-win",
  "success",
];

const HEADER_STAGES = [
  { id: "welcome", label: "Welcome" },
  { id: "setup", label: "Connect keys" },
  { id: "quick-win", label: "First step" },
] as const;

export default function Onboarding() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { currentStep, updateStep, completeOnboarding, isCompleted } = useOnboardingState();

  const [pendingSelection] = useState<PendingSignalSelection | null>(() => loadPendingSignalSelection());
  const [isStartingOutbound, setIsStartingOutbound] = useState(false);

  const rawStep = searchParams.get("step") || currentStep || "welcome";
  const step = mapLegacyStep(rawStep as string);
  const activeIdx = Math.max(0, HEADER_STAGES.findIndex((s) => s.id === step));

  useEffect(() => {
    if (isCompleted) {
      navigate("/campaigns");
    }
  }, [isCompleted, navigate]);

  const goToStep = (newStep: OnboardingStep) => {
    setSearchParams({ step: newStep });
    updateStep.mutate(newStep);
  };

  const handleNext = async () => {
    const currentIndex = STEP_ORDER.indexOf(step);
    if (currentIndex < STEP_ORDER.length - 1) {
      const nextStep = STEP_ORDER[currentIndex + 1];
      if (nextStep === "success") {
        await completeOnboarding.mutateAsync();
        navigate("/campaigns");
      } else {
        goToStep(nextStep);
      }
    }
  };

  const handleBack = () => {
    const currentIndex = STEP_ORDER.indexOf(step);
    if (currentIndex > 0) {
      goToStep(STEP_ORDER[currentIndex - 1]);
    }
  };

  const handleSkipSetup = () => {
    goToStep("quick-win");
  };

  const handleSkipAll = async () => {
    await completeOnboarding.mutateAsync();
    navigate("/campaigns");
  };

  const handleStartOutbound = async () => {
    setIsStartingOutbound(true);
    try {
      await completeOnboarding.mutateAsync();
      navigate("/campaigns/new?source=public-signals");
    } catch {
      setIsStartingOutbound(false);
    }
  };

  return (
    <div className="gs-shell">
      <div className="gs-nav-wrap">
        <header className="gs-header">
          <div className="gs-header__inner">
            <Link to="/campaigns" className="gs-brand" aria-label="ACA workspace">
              <img src="/logo.svg" alt="ACA" width="76" height="28" />
            </Link>

            <nav className="gs-stepper" aria-label="Workspace onboarding steps">
              {HEADER_STAGES.map((stage, idx) => {
                const done = idx < activeIdx;
                const current = idx === activeIdx;
                return (
                  <div
                    key={stage.id}
                    className={`gs-step${done ? " is-done" : ""}${current ? " is-current" : ""}`}
                  >
                    <span className="gs-step__num">
                      {done ? <Check size={11} strokeWidth={2.8} /> : idx + 1}
                    </span>
                    <span className="gs-step__lbl">{stage.label}</span>
                  </div>
                );
              })}
            </nav>

            <div className="gs-header__right">
              <button
                type="button"
                className="gs-back-pill"
                onClick={handleSkipAll}
                style={{ cursor: "pointer" }}
              >
                <span>Skip to workspace</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>
      </div>

      <main className="gs-main">
        {step === "welcome" && (
          <OnboardingWelcome onNext={handleNext} onSkipAll={handleSkipAll} />
        )}
        {step === "setup" && (
          <div className="gs-bezel gs-bezel--ready">
            <div className="gs-card">
              <OnboardingQuickSetup
                onNext={handleNext}
                onBack={handleBack}
                onSkip={handleSkipSetup}
              />
            </div>
          </div>
        )}
        {step === "quick-win" && (
          <div className="gs-bezel gs-bezel--ready">
            <div className="gs-card">
              {pendingSelection ? (
                <OnboardingOutboundWin
                  selection={pendingSelection}
                  onStartCampaign={handleStartOutbound}
                  onSkip={handleNext}
                  onBack={handleBack}
                  isStarting={isStartingOutbound}
                />
              ) : (
                <OnboardingQuickWin onNext={handleNext} onBack={handleBack} />
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function mapLegacyStep(step: string): OnboardingStep {
  const legacyToNew: Record<string, OnboardingStep> = {
    welcome: "welcome",
    llm: "setup",
    media: "setup",
    voice: "setup",
    storage: "setup",
    research: "setup",
    publishing: "setup",
    setup: "setup",
    "quick-win": "quick-win",
    success: "success",
  };
  return legacyToNew[step] || "welcome";
}
