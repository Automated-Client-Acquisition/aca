// Retired endpoint. Older clients must never trigger paid enrichment.
Deno.serve(() => Response.json(
  { ok: false, message: "Company enrichment has been retired." },
  { status: 410, headers: { "Access-Control-Allow-Origin": "*" } },
));
