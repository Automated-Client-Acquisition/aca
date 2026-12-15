import type { ReactNode } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { AcquisitionHeader } from "@/components/marketing/AcquisitionBrand";
import "@/styles/onboarding-flow.css";

const stages = ["Your plan", "Workspace", "Trial"] as const;

export function OnboardingFrame({ children, backTo, backLabel, stage }: {
  children: ReactNode;
  backTo: string;
  backLabel: string;
  stage?: typeof stages[number];
}) {
  return (
    <div className="acq-brand aca-flow">
      <a className="acq-skip" href="#onboarding-main">Skip to content</a>
      <AcquisitionHeader>
        {stage && (
          <ol className="aca-flow__stages" aria-label="Workspace setup">
            {stages.map((label, index) => (
              <li key={label} aria-current={label === stage ? "step" : undefined}>
                {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
                {label}
              </li>
            ))}
          </ol>
        )}
        <Link to={backTo} className="aca-flow__back"><ArrowLeft size={16} aria-hidden="true" />{backLabel}</Link>
      </AcquisitionHeader>
      <main id="onboarding-main" className="acq-wrap aca-flow__main">{children}</main>
      <footer className="acq-wrap aca-flow__footer">
        <span>Automated Client Acquisition</span>
        <Link to="/privacy">Privacy</Link>
      </footer>
    </div>
  );
}
