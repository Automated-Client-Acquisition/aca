import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  deliveryRetryDelayMinutes,
  isRetryableDeliveryFailure,
  MAX_DELIVERY_RETRIES,
  planEnrollmentRewind,
} from "./delivery-retry.ts";

const base = {
  category: "rate_limited",
  failedStep: 4,
  enrollmentStatus: "active",
  currentStep: 5,
  laterProgress: false,
  priorRetries: 0,
};

Deno.test("tenant rate limit rewinds to the failed step after a day", () => {
  assertEquals(planEnrollmentRewind(base), { action: "rewind", retries: 1, delayMinutes: 1440 });
});

Deno.test("final step that completed the enrollment is reopened", () => {
  const d = planEnrollmentRewind({ ...base, failedStep: 6, currentStep: 6, enrollmentStatus: "completed" });
  assertEquals(d.action, "rewind");
});

Deno.test("recipient-side failures are never retried", () => {
  for (const category of ["hard_bounce", "suppressed", "content_block", "reputation_block", "auth_error", "unknown", null]) {
    assertEquals(isRetryableDeliveryFailure(category), false, String(category));
    assertEquals(planEnrollmentRewind({ ...base, category }).action, "skip");
  }
});

Deno.test("stopped enrollments are left alone", () => {
  for (const enrollmentStatus of ["replied", "bounced", "stopped", "paused", "sender_disconnected"]) {
    assertEquals(planEnrollmentRewind({ ...base, enrollmentStatus }).action, "skip");
  }
});

Deno.test("no rewind once a later step went out", () => {
  assertEquals(planEnrollmentRewind({ ...base, laterProgress: true }), { action: "skip", reason: "later_step_sent" });
});

Deno.test("gives up after the retry cap", () => {
  assertEquals(
    planEnrollmentRewind({ ...base, priorRetries: MAX_DELIVERY_RETRIES }),
    { action: "give_up", retries: MAX_DELIVERY_RETRIES },
  );
});

Deno.test("soft bounces back off from 1h to a 12h ceiling", () => {
  assertEquals(deliveryRetryDelayMinutes("soft_bounce", 0), 60);
  assertEquals(deliveryRetryDelayMinutes("soft_bounce", 2), 240);
  assertEquals(deliveryRetryDelayMinutes("soft_bounce", 9), 720);
});
