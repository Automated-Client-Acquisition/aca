import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { isServiceRoleRequest } from '../_shared/org-access.ts';
import { collectLinkedInCreativeSignals, type LinkedInCreativeFindingInput } from '../_shared/linkedin-creative-signals.ts';

type Scan = { organization_id: string; urls: string[]; lease_id: string; full_scan: boolean };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  if (!isServiceRoleRequest(req)) return new Response(null, { status: 401 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data, error } = await sb.rpc('claim_linkedin_creative_scans');
  if (error) {
    console.error('Could not claim LinkedIn creative scans', error.code);
    return Response.json({ error: 'Could not claim scans' }, { status: 500 });
  }
  const results = await Promise.allSettled(((data ?? []) as Scan[]).map(async (scan) => {
    let findings: LinkedInCreativeFindingInput[] = [];
    let warning: string | null = null;
    let success = false;
    try {
      ({ findings, warning } = await collectLinkedInCreativeSignals(sb, scan.organization_id, scan.urls, scan.full_scan));
      success = true;
    } catch {
      console.error('LinkedIn creative scan failed', scan.organization_id);
      warning = 'LinkedIn data could not be checked. Try Run now after the cooldown.';
    }

    const { error: finishError } = await sb.rpc('finish_linkedin_creative_scan', {
      p_org: scan.organization_id,
      p_lease: scan.lease_id,
      p_full_scan: scan.full_scan,
      p_findings: findings,
      p_warning: warning,
      p_success: success,
    });
    if (finishError) throw new Error(finishError.code);
  }));
  const failed = results.filter((result) => result.status === 'rejected').length;
  if (failed) console.error('Could not save LinkedIn creative scans', failed);
  return Response.json({ claimed: results.length, failed }, { status: failed ? 500 : 200 });
});
