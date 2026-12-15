import test from "node:test";
import assert from "node:assert/strict";
import { linkedInTarget, withoutGhlTwins } from "./scheduler.ts";

// Same cases as findGhlTwins in supabase/functions/_shared/scheduler-api.test.ts, in the app's account shape.
type Acc = { id: string; type: string; platform: string; name: string; username?: string; metadata?: Record<string, unknown> };
const UNIPILE = "e9b18763-2669-4541-9ff2-7d9ec5cf9c77";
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
  assert.equal(linkedInTarget("67154d44_M6wn_80761922_page"), "80761922");
  assert.equal(linkedInTarget("67154d44_M6wn_amK0Qry_JS_profile"), "profile");
  assert.equal(linkedInTarget(`unipile:${UNIPILE}:80761922`), "80761922");
  assert.equal(linkedInTarget(`unipile:${UNIPILE}:profile`), "profile");
  assert.equal(linkedInTarget("65bf98_M6wn_17841461431051665"), null);
});

test("a GHL LinkedIn page is replaced by the native page with the same page id, never by name", () => {
  const accounts = [
    native("111887297", "Automated Client Acquisition"),
    native("136944060", "Automated Client Acquisition"),
    ghl("111887297_page", "linkedin", "Automated Client Acquisition"),
    ghl("136944060_page", "linkedin", "Automated Client Acquisition"),
    ghl("999_page", "linkedin", "Automated Client Acquisition"),
  ];
  const { offered, replacedBy } = withoutGhlTwins(accounts);
  assert.deepEqual(Object.fromEntries(replacedBy), {
    "65aa_Loc1_111887297_page": `unipile:${UNIPILE}:111887297`,
    "65aa_Loc1_136944060_page": `unipile:${UNIPILE}:136944060`,
  });
  assert.deepEqual(
    offered.map((a) => a.id),
    [`unipile:${UNIPILE}:111887297`, `unipile:${UNIPILE}:136944060`, "65aa_Loc1_999_page"],
  );
});

test("a GHL LinkedIn profile is replaced by the one native profile with its name", () => {
  assert.deepEqual(twins([native("profile", "Cedric Seguela"), ghl("amK0Qry_JS_profile", "linkedin", "cedric seguela ")]), {
    "65aa_Loc1_amK0Qry_JS_profile": `unipile:${UNIPILE}:profile`,
  });
  const other = "a0b1c2d3-0000-4000-8000-000000000000";
  assert.deepEqual(twins([native("profile", "Sam Lee"), native("profile", "Sam Lee", other), ghl("aa_profile", "linkedin", "Sam Lee")]), {});
  assert.deepEqual(twins([native("profile", "Sam Lee"), ghl("aa_profile", "linkedin", "Sam Lee"), ghl("bb_profile", "linkedin", "Sam Lee")]), {});
  assert.deepEqual(twins([native("80761922", "Sam Lee"), ghl("aa_profile", "linkedin", "Sam Lee")]), {});
  assert.deepEqual(twins([native("profile", "Acme"), ghl("80761922_page", "linkedin", "Acme")]), {});
});

test("Zernio twins still match on channel and handle or name; other accounts stay", () => {
  assert.deepEqual(
    twins([
      { id: "zernio:6aeb", type: "social", platform: "instagram", name: "Big Money Genius", username: "@big.moneygenius", metadata: { native: true, provider: "zernio" } },
      ghl("17841466648160611", "instagram", "big.moneygenius"),
      ghl("000EZBHa8fFbk0I0mIGucus7", "tiktok", "big.moneygenius"),
      ghl("80761922_page", "linkedin", "AI for Sales and Marketing"),
      { id: "f8abac64", type: "twitter", platform: "twitter", name: "Cedric", username: "flyingCedSeg" },
    ]),
    { "65aa_Loc1_17841466648160611": "zernio:6aeb" },
  );
});
