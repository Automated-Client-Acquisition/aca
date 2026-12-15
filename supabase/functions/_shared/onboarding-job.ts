/**
 * Which onboarding job a request is about: the provisioning token from
 * /get-started (before sign-in), or a signed-in user's JWT (their workspace's
 * latest job). Used by provisioning-status and onboarding-message.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { verifyProvisioningToken } from './provisioning-token.ts';

export type OnboardingJobRef = { jobId: string | null; orgId: string } | { error: string; status: number };

export async function resolveOnboardingJob(supabase: SupabaseClient, req: Request, body: Record<string, unknown>): Promise<OnboardingJobRef> {
  if (typeof body.provisioningToken === 'string' && body.provisioningToken) {
    try {
      const p = await verifyProvisioningToken(body.provisioningToken);
      return { jobId: p.jobId, orgId: p.organizationId };
    } catch {
      return { error: 'Your setup link expired. Sign in to see your workspace.', status: 401 };
    }
  }
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u } = await supabase.auth.getUser(jwt);
  if (!u?.user) return { error: 'Sign in to see your workspace.', status: 401 };
  const { data: row } = await supabase.from('users').select('organization_id, active_organization_id').eq('id', u.user.id).maybeSingle();
  const orgId = (row?.active_organization_id || row?.organization_id) as string | null;
  if (!orgId) return { error: 'No workspace', status: 404 };
  const { data: job } = await supabase.from('provisioning_jobs').select('id').eq('organization_id', orgId)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return { jobId: (job?.id as string) || null, orgId };
}
