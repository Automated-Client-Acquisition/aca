import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { ApiError } from './rest-api.ts';

const SCAN_SETTINGS = 'linkedin_creative_scan_settings';
const FINDINGS = 'linkedin_creative_findings';

function watchlistUrls(input: unknown): string[] {
  if (!Array.isArray(input) || input.length > 5) throw new ApiError('Enter up to five LinkedIn URLs', 400);
  const urls = input.map((value) => {
    if (typeof value !== 'string') throw new ApiError('Enter LinkedIn profile or company URLs', 400);
    const match = /^(?:https:\/\/)?(?:(?:www|[a-z]{2})\.)?linkedin\.com\/(in|company)\/([a-z0-9_%.-]+)\/?(?:[?#].*)?$/i.exec(value.trim());
    if (!match || ['.', '..'].includes(match[2]) || /%2e|%2f|%5c/i.test(match[2])) {
      throw new ApiError('Use a LinkedIn profile URL (/in/…) or company URL (/company/…)', 400);
    }
    return `https://www.linkedin.com/${match[1].toLowerCase()}/${match[2].toLowerCase()}/`;
  });
  return [...new Set(urls)];
}

export async function getLinkedInCreativeScan(sb: SupabaseClient, org: string) {
  const [{ data: row, error: settingsError }, { data: findings, error: findingsError }] = await Promise.all([
    sb.from(SCAN_SETTINGS).select('enabled,urls,next_run_at,last_run_at,last_error,owned_error,lease_until,lease_full_scan')
      .eq('organization_id', org).maybeSingle(),
    sb.from(FINDINGS).select('id,kind,title,url,reason,action,detected_at')
      .eq('organization_id', org).order('detected_at', { ascending: false }).limit(40),
  ]);
  if (settingsError || findingsError) throw new ApiError('Could not load the LinkedIn scan', 500);
  const enabled = row?.enabled ?? false;
  const running = enabled && !!row?.lease_full_scan && !!row.lease_until && Date.parse(row.lease_until) > Date.now();
  return {
    settings: {
      enabled,
      urls: row?.urls ?? [],
      next_run_at: enabled ? row?.next_run_at ?? null : null,
      last_run_at: row?.last_run_at ?? null,
      last_error: row?.last_error ?? row?.owned_error ?? null,
      running,
      queued: enabled && !running && !!row?.next_run_at && Date.parse(row.next_run_at) <= Date.now(),
    },
    findings: findings ?? [],
  };
}

export async function configureLinkedInCreativeScan(sb: SupabaseClient, org: string, input: Record<string, unknown>) {
  if (typeof input.enabled !== 'boolean') throw new ApiError('Choose whether to enable the LinkedIn scan', 400);
  const { error } = await sb.from(SCAN_SETTINGS)
    .upsert({ organization_id: org, enabled: input.enabled, urls: watchlistUrls(input.urls) }, { onConflict: 'organization_id' });
  if (error) throw new ApiError('Could not save LinkedIn scan settings', 500);
  return getLinkedInCreativeScan(sb, org);
}

export async function queueLinkedInCreativeScan(sb: SupabaseClient, org: string) {
  const { error, data } = await sb.rpc('queue_linkedin_creative_scan', { p_org: org });
  if (error) throw new ApiError('Could not queue the LinkedIn scan', 500);
  const status = await getLinkedInCreativeScan(sb, org);
  if (!status.settings.enabled) throw new ApiError('Enable the LinkedIn scan first', 409);
  if (!data && !status.settings.running && !status.settings.queued) {
    throw new ApiError('A scan ran recently. Run now is available once an hour.', 429);
  }
  return status;
}
