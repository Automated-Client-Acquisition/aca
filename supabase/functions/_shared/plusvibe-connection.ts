/**
 * Picks the PlusVibe connection for a request that names none: the caller's
 * organization (from its JWT or aca_ token) must have exactly one. Lets the CLI,
 * n8n and the /v1 API omit connectionId in the common one-workspace case.
 */

import type { SupabaseClient } from 'npm:@supabase/supabase-js@^2.39.0';
import { authenticateRequest, AuthError } from './cli-auth.ts';
import { isServiceRoleRequest } from './org-access.ts';

export class ConnectionPickError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export const PLUSVIBE_CONNECTION_COLUMNS =
  'id, name, external_workspace_id, external_workspace_name, external_webhook_id, webhook_last_received_at, last_alert, error_message, created_at';

export async function callerOrgId(req: Request, supabase: SupabaseClient): Promise<string> {
  if (isServiceRoleRequest(req)) throw new ConnectionPickError('connectionId is required for service-role calls', 400);
  const caller = await authenticateRequest(req, supabase as unknown as Parameters<typeof authenticateRequest>[1]);
  return caller.organization_id;
}

export async function listPlusVibeConnections(supabase: SupabaseClient, orgId: string) {
  const { data, error } = await supabase
    .from('email_tool_connections')
    .select(PLUSVIBE_CONNECTION_COLUMNS)
    .eq('organization_id', orgId)
    .eq('tool_type', 'plusvibe')
    .order('created_at');
  if (error) throw new Error(`Could not read PlusVibe connections: ${error.message}`);
  return (data ?? []) as Array<Record<string, unknown>>;
}

/** connectionId as given, or the caller org's only PlusVibe connection. Throws AuthError or ConnectionPickError. */
export async function resolvePlusVibeConnectionId(
  req: Request,
  supabase: SupabaseClient,
  connectionId: unknown,
): Promise<string> {
  if (typeof connectionId === 'string' && connectionId) return connectionId;
  const list = await listPlusVibeConnections(supabase, await callerOrgId(req, supabase));
  if (!list.length) throw new ConnectionPickError('No PlusVibe connection. Connect PlusVibe in Settings > Integrations.', 404);
  if (list.length > 1) {
    throw new ConnectionPickError(
      `Several PlusVibe connections; pass connectionId (one of ${list.map((c) => c.id).join(', ')})`,
      400,
    );
  }
  return list[0].id as string;
}

export { AuthError };
