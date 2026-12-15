// ============================================================================
// delivery-retry
// ----------------------------------------------------------------------------
// When a sequence email is handed to Microsoft 365, the sender logs it as sent
// and moves the enrollment to its next step straight away. If the message trace
// later shows Microsoft never delivered it for a reason on OUR side (the tenant
// hit its outbound limit, a temporary refusal), the lead silently lost that
// email: 407 leads on one tenant skipped steps this way (2026-11-17 to 11-23).
//
// This decides whether such a failure should put the enrollment back on the
// failed step, and when to try again. Recipient-side verdicts (dead address,
// suppression, spam, a receiver blocking our domain) are not retried here.
// ============================================================================

/** Failures where the recipient never saw the email and a later try can succeed. */
const RETRYABLE_CATEGORIES = new Set([
  "rate_limited", // e.g. 550 5.7.233 tenant external recipient limit
  "tenant_block", // Microsoft refused to relay for the tenant / user
  "soft_bounce", // 4xx / "try again later"
]);

/** Sender-side limits reset over a day, so retrying sooner just fails again. */
const DAILY_RESET_CATEGORIES = new Set(["rate_limited", "tenant_block"]);

/** Retries per step before the step is given up and recorded as undelivered. */
export const MAX_DELIVERY_RETRIES = 5;

export function isRetryableDeliveryFailure(category: string | null | undefined): boolean {
  return !!category && RETRYABLE_CATEGORIES.has(category);
}

/**
 * Minutes to wait before retrying a step that has already been retried
 * `priorRetries` times: 24h for tenant limits, 1h doubling to 12h otherwise.
 */
export function deliveryRetryDelayMinutes(category: string, priorRetries: number): number {
  if (DAILY_RESET_CATEGORIES.has(category)) return 24 * 60;
  return Math.min(60 * Math.pow(2, Math.max(0, priorRetries)), 12 * 60);
}

export type RewindDecision =
  | { action: "rewind"; retries: number; delayMinutes: number }
  | { action: "give_up"; retries: number }
  | { action: "skip"; reason: string };

/**
 * Decide what to do with an enrollment whose email for `failedStep` failed
 * delivery. `laterProgress` is true when a later step of the same enrollment
 * has already gone out (or drawn a recipient verdict), in which case rewinding
 * would resend old steps out of order.
 */
export function planEnrollmentRewind(args: {
  category: string | null | undefined;
  failedStep: number;
  enrollmentStatus: string;
  currentStep: number;
  laterProgress: boolean;
  priorRetries: number;
}): RewindDecision {
  const { category, failedStep, enrollmentStatus, currentStep, laterProgress, priorRetries } = args;
  if (!isRetryableDeliveryFailure(category)) return { action: "skip", reason: "not_retryable" };
  // Replied, bounced, stopped, paused by a conversation... never reactivate.
  if (enrollmentStatus !== "active" && enrollmentStatus !== "completed") {
    return { action: "skip", reason: `enrollment_${enrollmentStatus}` };
  }
  if (currentStep < failedStep) return { action: "skip", reason: "behind_failed_step" };
  if (laterProgress) return { action: "skip", reason: "later_step_sent" };
  if (priorRetries >= MAX_DELIVERY_RETRIES) return { action: "give_up", retries: priorRetries };
  return {
    action: "rewind",
    retries: priorRetries + 1,
    delayMinutes: deliveryRetryDelayMinutes(category!, priorRetries),
  };
}
