// Run: deno test supabase/functions/_shared/vc-referrals_test.ts
import { assert, assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { firmKey, investorsLabel, normDomain, seniorityOf } from "./vc-referrals.ts";
import { extractLinks, htmlToText, isBlockedUrl } from "./oxylabs-client.ts";

Deno.test("firmKey folds legal and generic suffixes into one firm", () => {
  assertEquals(firmKey("Index Ventures LLC"), "index");
  assertEquals(firmKey("Index Ventures"), firmKey("Index"));
  assertEquals(firmKey("Sequoia Capital"), "sequoia");
  assertEquals(firmKey("Andreessen Horowitz"), "andreessen horowitz");
  assertEquals(firmKey("The Venture Fund"), "venture");
});

Deno.test("seniorityOf puts principals and associates ahead of partners", () => {
  assertEquals(seniorityOf("Principal"), "principal");
  assertEquals(seniorityOf("Associate"), "associate");
  assertEquals(seniorityOf("Associate Partner"), "principal");
  assertEquals(seniorityOf("Managing Partner"), "partner");
  assertEquals(seniorityOf("Venture Partner"), "venture_partner");
  assertEquals(seniorityOf("Investment Analyst"), "analyst");
  assertEquals(seniorityOf("Head of Platform"), "other");
});

Deno.test("normDomain and investorsLabel", () => {
  assertEquals(normDomain("https://www.Acme.com/about?x=1"), "acme.com");
  // deno-lint-ignore no-explicit-any
  assertEquals(investorsLabel([{ name: "A", is_lead: true }, { name: "B", is_lead: false }] as any), "A (lead), B");
});

Deno.test("htmlToText and extractLinks read a logo grid", () => {
  const html = '<html><script>x()</script><body><h1>Our &amp; portfolio</h1><a href="/team">Team</a><a href="https://acme.com"><img alt="Acme"></a><a href="https://linkedin.com/in/x">LI</a></body></html>';
  assert(htmlToText(html).includes("Our & portfolio"));
  assert(!htmlToText(html).includes("x()"));
  assertEquals(extractLinks(html, "https://fund.vc/").map((l) => [l.href, l.text]), [
    ["https://fund.vc/team", "Team"], ["https://acme.com/", "Acme"], ["https://linkedin.com/in/x", "LI"],
  ]);
});

Deno.test("isBlockedUrl keeps LinkedIn and Crunchbase out", () => {
  assert(isBlockedUrl("https://www.linkedin.com/in/x"));
  assert(isBlockedUrl("https://news.crunchbase.com/x"));
  assert(!isBlockedUrl("https://techcrunch.com/x"));
});
