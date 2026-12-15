export type OnboardingStep = "welcome" | "about" | "build" | "ready";
export interface OnboardingJob {
  jobId: string;
  organizationId: string;
  provisioningToken: string;
  tasksDone?: Record<string, string>;
  returningUser?: boolean;
}

export function isOnboardingJob(value: unknown): value is OnboardingJob {
  if (!value || typeof value !== "object") return false;
  const job = value as Record<string, unknown>;
  return ["jobId", "organizationId", "provisioningToken"].every(
    (key) => typeof job[key] === "string" && (job[key] as string).trim().length > 0,
  );
}

export function readOnboardingSession<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw || raw.length > 100_000) return null;
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value as T : null;
  } catch { return null; }
}

// Direct visits to /get-started ("Start Free Trial") land straight on account
// creation ("about") instead of forcing a detour through the anonymous sandbox.
// Visitors who explicitly ask for the preview (?step=welcome) or haven't
// started a job yet can still open the sandbox anytime.
export function resolveOnboardingStep({ urlStep, savedStep, hasJob, hasPreview, handoff }: {
  urlStep?: string | null; savedStep?: string | null;
  hasJob: boolean; hasPreview: boolean; handoff: boolean;
}): OnboardingStep {
  if (hasJob) return urlStep === "ready" || savedStep === "ready" ? "ready" : "build";
  if (urlStep === "welcome" || urlStep === "preview") return "welcome";
  if (handoff || hasPreview || urlStep === "about" || savedStep === "about") return "about";
  return "about";
}
