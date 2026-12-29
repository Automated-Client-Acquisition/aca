// Run: deno test supabase/functions/_shared/ai-reply-drafter_test.ts
import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { buildChatMessages, buildContactContext, fetchDrafterCompletion } from "./ai-reply-drafter.ts";
import { classifyReply } from "./reply-classifier.ts";
import { DEFAULT_FAST_TEXT_MODEL } from "./default-models.ts";

/** Stub fetch: answer each OpenRouter call from `reply(model)`, recording the models asked for. */
async function withStubbedFetch(
  reply: (model: string) => Response,
  run: () => Promise<void>,
): Promise<string[]> {
  const asked: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = ((_url: string, init?: RequestInit) => {
    const model = JSON.parse(String(init?.body)).model;
    asked.push(model);
    return Promise.resolve(reply(model));
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
  return asked;
}

const ok = () => new Response(JSON.stringify({ choices: [{ message: { content: "hi" } }] }), { status: 200 });
const opts = { openRouterApiKey: "test-key" };

Deno.test("retired model (404 'No endpoints found for') falls back to the default", async () => {
  let served = "";
  let status = 0;
  const asked = await withStubbedFetch(
    (model) => model === "stealth/space-bunny-alpha"
      ? new Response('{"error":{"message":"No endpoints found for stealth/space-bunny-alpha.","code":404}}', { status: 404 })
      : ok(),
    async () => {
      const r = await fetchDrafterCompletion({ model: "stealth/space-bunny-alpha", messages: [] }, opts);
      served = r.model;
      status = r.response.status;
    },
  );
  assertEquals(asked, ["stealth/space-bunny-alpha", DEFAULT_FAST_TEXT_MODEL]);
  assertEquals(served, DEFAULT_FAST_TEXT_MODEL);
  assertEquals(status, 200);
});

Deno.test("a different 404 (no image-input endpoint) is not treated as retired", async () => {
  let r: { response: Response; model: string } | undefined;
  const asked = await withStubbedFetch(
    () => new Response('{"error":{"message":"No endpoints found that support image input"}}', { status: 404 }),
    async () => {
      r = await fetchDrafterCompletion({ model: "some/text-only-model", messages: [] }, opts);
    },
  );
  assertEquals(asked, ["some/text-only-model"]);
  assertEquals(r!.model, "some/text-only-model");
  // The caller still reads the original error body.
  assertEquals((await r!.response.text()).includes("image input"), true);
});

Deno.test("the default model failing is not retried on itself", async () => {
  const asked = await withStubbedFetch(
    () => new Response('{"error":{"message":"No endpoints found for x"}}', { status: 404 }),
    async () => {
      await fetchDrafterCompletion({ model: DEFAULT_FAST_TEXT_MODEL, messages: [] }, opts);
    },
  );
  assertEquals(asked, [DEFAULT_FAST_TEXT_MODEL]);
});

Deno.test("buildChatMessages strips HTML/quotes, merges consecutive turns, and adds subject/CC metadata", () => {
  const msgs = buildChatMessages(
    [
      { sender_type: "automation", content_type: "text", email_subject: "2 calls on us", content: "Hey Garima, first email." },
      { sender_type: "automation", content_type: "html", email_subject: "Re: 2 calls on us", content: "Hi Garima,<br><br>Second email." },
      {
        sender_type: "contact",
        content_type: "html",
        email_subject: "Re: 2 calls on us",
        email_from: "person1@examplecompany13.test",
        email_cc: ["person2@examplecompany13.test"],
        content: `<html><body><div>Hi Justin,<br><br>I added Yogesh for it.</div><blockquote>On Wed Justin wrote: old text</blockquote></body></html>`,
      },
    ],
    "BASE PROMPT",
  );

  // Strict alternating roles: system -> user (synthetic) -> assistant (merged) -> user (cleaned + prompt)
  assertEquals(msgs.map((m) => m.role), ["system", "user", "assistant", "user"]);
  assertEquals(msgs[0].content.includes("EMAIL SUBJECT: 2 calls on us"), true);
  assertEquals(msgs[0].content.includes("CC ON LATEST REPLY: person2@examplecompany13.test"), true);
  assertEquals(msgs[2].content.includes("first email."), true);
  assertEquals(msgs[2].content.includes("Second email."), true);
  assertEquals(msgs[2].content.includes("<br>"), false);
  assertEquals(msgs[3].content.includes("I added Yogesh for it."), true);
  assertEquals(msgs[3].content.includes("old text"), false);
  assertEquals(msgs[3].content.includes("<html>"), false);
});

Deno.test("buildContactContext flags missing website content and includes home_page_text when present", () => {
  const withoutSite = buildContactContext({
    first_name: "Garima",
    last_name: "Walia",
    company: "Halkwinds",
    company_website: "examplecompany13.test",
    home_page_text: null,
    enrichment_data: {},
  });
  assertEquals(withoutSite.includes("Website: examplecompany13.test"), true);
  assertEquals(withoutSite.includes("Website Content: NOT AVAILABLE"), true);

  const withSite = buildContactContext({
    first_name: "Garima",
    company: "Halkwinds",
    home_page_text: "Custom mobile app development for fintech startups.",
    enrichment_data: {},
  });
  assertEquals(withSite.includes("Website Summary: Custom mobile app development"), true);
  assertEquals(withSite.includes("Website Content: NOT AVAILABLE"), false);
});

Deno.test("classifyReply filters marketing drips and phishing/RFP spam as auto_reply without LLM", async () => {
  const drip = await classifyReply(
    {
      from_email: "person3@examplecompany14.test",
      subject: "Checking in on your AC",
      body_text: "Did you get your heating or AC issue taken care of? If you no longer wish to receive these emails you may unsubscribe.",
    },
    "unused-key",
  );
  assertEquals(drip.intent, "auto_reply");

  const phishing = await classifyReply(
    {
      from_email: "person4@examplecompany15.test",
      subject: "Submission",
      body_text: "Hello, Kindly see the attached submission. PDF PASSCODE : 2026 Thank you.",
    },
    "unused-key",
  );
  assertEquals(phishing.intent, "auto_reply");

  const rfp = await classifyReply(
    {
      from_email: "person5@examplecompany16.test",
      subject: "Quotation",
      body_text: "Good Morning, Kindly review the project documentation provided and submit a formal quotation outlining your proposed pricing.",
    },
    "unused-key",
  );
  assertEquals(rfp.intent, "auto_reply");
});
