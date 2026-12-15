import test from "node:test";
import assert from "node:assert/strict";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { describeEmailEnrollmentResult, normalizeEmailEnrollmentResult, readEnrollmentFunctionError } from "./email-enrollment-result";

test("shows the reason enroll-leads gave instead of the generic non-2xx message", async () => {
  const reason = "sequenceId is required";
  const wrapped = new FunctionsHttpError(new Response(JSON.stringify({ error: reason }), { status: 400 }));
  assert.equal(wrapped.message, "Edge Function returned a non-2xx status code");
  assert.equal((await readEnrollmentFunctionError(wrapped)).message, reason);
});

test("asks for a retry when a gateway error has no JSON reason", async () => {
  const wrapped = new FunctionsHttpError(new Response("<html>Worker limit</html>", { status: 546 }));
  const { message } = await readEnrollmentFunctionError(wrapped);
  assert.match(message, /Please retry/);
  assert.doesNotMatch(message, /non-2xx/);
});

test("asks for a retry when the JSON body has no usable reason", async () => {
  const wrapped = new FunctionsHttpError(new Response(JSON.stringify({ error: "  " }), { status: 500 }));
  assert.match((await readEnrollmentFunctionError(wrapped)).message, /Please retry/);
});

test("keeps network errors as they are", async () => {
  const offline = new Error("Failed to send a request to the Edge Function");
  assert.equal(await readEnrollmentFunctionError(offline), offline);
});

test("enrolled leads waiting for a mailbox count as success and say sending will wait", () => {
  const outcome = describeEmailEnrollmentResult(normalizeEmailEnrollmentResult({ enrolled: 12, awaitingMailbox: 12 }));
  assert.equal(outcome.tone, "success");
  assert.equal(outcome.title, "12 leads enrolled in sequence");
  assert.match(outcome.description, /Sending starts automatically once a mailbox is ready/);
});

test("no waiting note when a mailbox is available", () => {
  const outcome = describeEmailEnrollmentResult(normalizeEmailEnrollmentResult({ enrolled: 12, awaitingMailbox: 0 }));
  assert.equal(outcome.description, "");
});
