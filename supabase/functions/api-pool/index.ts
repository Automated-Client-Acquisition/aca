/**
 * REST resource: /v1/pool (retired)
 *
 *   POST /v1/pool/search
 *   POST /v1/pool/lists
 *   GET  /v1/pool/jobs/{id}
 *   POST /v1/pool/exports
 *   GET  /v1/pool/exports[/{id}]
 *
 * ACA no longer has a shared lead pool, and the query worker these routes
 * talked to is gone. Every route answers 410 Gone with a pointer to what
 * replaced it, so an integration fails with a reason instead of a 500 from a
 * fetch to a host that no longer resolves.
 *
 * No auth on purpose: the response is the same for every caller and touches no
 * data, so an unauthenticated client gets the same answer an authenticated one
 * would.
 */
import { corsHeaders, json } from '../_shared/rest-api.ts';

const RETIRED_MESSAGE =
  'The shared lead pool has been retired, so /v1/pool no longer runs searches, list builds or exports. ' +
  'Find people with Tables people search in the ACA app, or add your own contacts with POST /v1/contacts.';

Deno.serve((req: Request): Response => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }
  return json({ success: false, error: RETIRED_MESSAGE, code: 'GONE' }, 410);
});
