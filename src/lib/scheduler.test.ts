import test from "node:test";
import assert from "node:assert/strict";
import { linkedInTarget, withoutGhlTwins } from "./scheduler.ts";

// Same cases as findGhlTwins in supabase/functions/_shared/scheduler-api.test.ts, in the app's account shape.
type Acc = { id: string; type: string; platform: string; name: string; username?: string; metadata?: Record<string, unknown> };
const UNIPILE = "00000000-0000-4000-8000-000000000001";
const ghl = (id: string, platform: string, name: string): Acc => ({ id: `65aa_Loc1_${id}`, type: "social", platform, name });
// useNativeDestinations puts a label in `username`; matching must not read it as a handle.
const native = (target: string, name: string, account = UNIPILE): Acc => ({
  id: `unipile:${account}:${target}`,
  type: "social",
  platform: "linkedin",
  name,
  username: target === "profile" ? "Profile" : `Company page · ${name}`,
  metadata: { native: true, kind: target === "profile" ? "profile" : "page", provider: "unipile" },
});
const twins = (accounts: Acc[]) => Object.fromEntries(withoutGhlTwins(accounts).replacedBy);

test("linkedInTarget reads the page or profile out of GHL and native ids", () => {
  assert.equal(linkedInTarget("00123456_demo_10000003_page"), "10000003");
  assert.equal(linkedInTarget("00123456_demo_example_JS_profile"), "profile");
  assert.equal(linkedInTarget(`unipile:${UNIPILE}:10000003`), "10000003");
  assert.equal(linkedInTarget(`unipile:${UNIPILE}:profile`), "profile");
  assert.equal(linkedInTarget("00234567_demo_10000000000000005"), null);
});

test("a GHL LinkedIn page is replaced by the native page with the same page id, never by name", () => {
  const accounts = [
    native("100000001", "Automated Client Acquisition"),
    native("100000002", "Automated Client Acquisition"),
    ghl("100000001_page", "linkedin", "Automated Client Acquisition"),
    ghl("100000002_page", "linkedin", "Automated Client Acquisition"),
    ghl("999_page", "linkedin", "Automated Client Acquisition"),
  ];
  const { offered, replacedBy } = withoutGhlTwins(accounts);
  assert.deepEqual(Object.fromEntries(replacedBy), {
    "65aa_Loc1_100000001_page": `unipile:${UNIPILE}:100000001`,
    "65aa_Loc1_100000002_page": `unipile:${UNIPILE}:100000002`,
  });
  assert.deepEqual(
    offered.map((a) => a.id),
    [`unipile:${UNIPILE}:100000001`, `unipile:${UNIPILE}:100000002`, "65aa_Loc1_999_page"],
  );
});

test("a GHL LinkedIn profile is replaced by the one native profile with its name", () => {
  assert.deepEqual(twins([native("profile", "Alex Example"), ghl("example_JS_profile", "linkedin", "alex example ")]), {
    "65aa_Loc1_example_JS_profile": `unipile:${UNIPILE}:profile`,
  });
  const other = "00000000-0000-4000-8000-000000000002";
  assert.deepEqual(twins([native("profile", "Sam Lee"), native("profile", "Sam Lee", other), ghl("aa_profile", "linkedin", "Sam Lee")]), {});
  assert.deepEqual(twins([native("profile", "Sam Lee"), ghl("aa_profile", "linkedin", "Sam Lee"), ghl("bb_profile", "linkedin", "Sam Lee")]), {});
  assert.deepEqual(twins([native("10000003", "Sam Lee"), ghl("aa_profile", "linkedin", "Sam Lee")]), {});
  assert.deepEqual(twins([native("profile", "Acme"), ghl("10000003_page", "linkedin", "Acme")]), {});
});

test("Zernio twins still match on channel and handle or name; other accounts stay", () => {
  assert.deepEqual(
    twins([
      { id: "zernio:6aeb", type: "social", platform: "instagram", name: "Demo Studio", username: "@demo.studio", metadata: { native: true, provider: "zernio" } },
      ghl("10000000000000004", "instagram", "demo.studio"),
      ghl("000exampleaccount000001", "tiktok", "demo.studio"),
      ghl("10000003_page", "linkedin", "AI for Sales and Marketing"),
      { id: "f8abac64", type: "twitter", platform: "twitter", name: "Alex", username: "alex_example" },
    ]),
    { "65aa_Loc1_10000000000000004": "zernio:6aeb" },
  );
});
