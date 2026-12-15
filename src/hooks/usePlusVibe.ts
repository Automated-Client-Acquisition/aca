import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface PlusVibeCampaignStats {
  leads: number | null;
  contacted: number | null;
  sent: number | null;
  opened: number | null;
  replied: number | null;
  positive: number | null;
  bounced: number | null;
  unsubscribed: number | null;
}

export interface PlusVibeCampaign {
  id: string;
  name: string;
  status: string;
  createdAt: string | null;
  stats: PlusVibeCampaignStats;
  linkedSequence: {
    id: string | null;
    name: string | null;
    lastSyncedAt: string;
    warnings: string[];
  } | null;
}

export interface PlusVibeAccount {
  id: string;
  email: string;
  status: string;
  warmupStatus: string | null;
  provider: string | null;
}

export interface PlusVibeSequencePreview {
  sequenceName: string;
  sequences: Array<{ step: number; wait_time: number; variations: Array<{ variation: string; subject: string; body: string }> }>;
  schedules?: Record<string, unknown>;
  warnings: string[];
}

/** Calls the plusvibe-campaigns function and unwraps { success, error }. */
async function callPlusVibe<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("plusvibe-campaigns", { body });
  if (error) {
    // Non-2xx: the function still returns { error } in the body.
    let message = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const parsed = ctx ? await ctx.json() : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  if (!data?.success) throw new Error(data?.error || "PlusVibe request failed");
  return data as T;
}

export function usePlusVibeCampaigns(connectionId: string | null | undefined) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["plusvibe-campaigns", currentOrganization?.id, connectionId],
    queryFn: () => callPlusVibe<{ campaigns: PlusVibeCampaign[]; startDate: string }>({ action: "list", connectionId }),
    enabled: !!currentOrganization && !!connectionId,
    staleTime: 60_000,
  });
}

export function usePlusVibeAccounts(connectionId: string | null | undefined, enabled = true) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["plusvibe-accounts", currentOrganization?.id, connectionId],
    queryFn: () => callPlusVibe<{ accounts: PlusVibeAccount[]; tags: Array<{ id: string; name: string }> }>({ action: "accounts", connectionId }),
    enabled: enabled && !!currentOrganization && !!connectionId,
    staleTime: 5 * 60_000,
  });
}

export function usePlusVibeSequencePreview(connectionId: string | null | undefined, sequenceId: string | null | undefined) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["plusvibe-sequence-preview", currentOrganization?.id, connectionId, sequenceId],
    queryFn: () => callPlusVibe<PlusVibeSequencePreview>({ action: "preview_sequence", connectionId, sequenceId }),
    enabled: !!currentOrganization && !!connectionId && !!sequenceId,
  });
}

export function useCreatePlusVibeCampaign() {
  const queryClient = useQueryClient();
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: (input: { connectionId: string; sequenceId: string; name?: string; emailAccountIds?: string[]; launch?: boolean }) =>
      callPlusVibe<{ campaignId: string; name: string; steps: number; warnings: string[]; launched: boolean; launchError: string | null }>({
        action: "create_from_sequence",
        ...input,
      }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ["plusvibe-campaigns", currentOrganization?.id, v.connectionId] });
      queryClient.invalidateQueries({ queryKey: ["email-tool-campaigns"] });
    },
  });
}

export function usePlusVibeCampaignAction() {
  const queryClient = useQueryClient();
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: (input: { connectionId: string; campaignId: string; action: "launch" | "pause" | "archive" | "sync_sequence" | "rename"; name?: string }) =>
      callPlusVibe<{ warnings?: string[]; steps?: number }>({ ...input }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ["plusvibe-campaigns", currentOrganization?.id, v.connectionId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Sending accounts (plusvibe-mailboxes)
// ---------------------------------------------------------------------------

export interface PlusVibeMailbox {
  id: string;
  email: string;
  status: string | null;
  warmupStatus: string | null;
  provider: string | null;
  dailyLimit: number | null;
  warmup: { sent: number | null; inboxPercent: number | null; spamPercent: number | null; promotionPercent: number | null };
  sending: { sent: number | null; replyRate: number | null; positiveReplyRate: number | null; bounceRate: number | null };
  acaMailbox: { id: string; connectionType: string | null } | null;
}

export interface AcaMailboxCandidate {
  id: string;
  email: string;
  name: string | null;
  connectionType: string | null;
  dailyLimit: number | null;
  hasCredentials: boolean;
  inPlusVibe: boolean;
}

async function callPlusVibeMailboxes<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("plusvibe-mailboxes", { body });
  if (error) {
    let message = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const parsed = ctx ? await ctx.json() : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      /* keep the generic message */
    }
    throw new Error(message);
  }
  if (!data?.success) throw new Error(data?.error || "PlusVibe request failed");
  return data as T;
}

export function usePlusVibeMailboxes(connectionId: string | null | undefined, days = 14) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["plusvibe-mailboxes", currentOrganization?.id, connectionId, days],
    queryFn: () => callPlusVibeMailboxes<{ accounts: PlusVibeMailbox[]; days: number }>({ action: "list", connectionId, days }),
    enabled: !!currentOrganization && !!connectionId,
    staleTime: 60_000,
  });
}

export function useAcaMailboxCandidates(connectionId: string | null | undefined, enabled: boolean) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["plusvibe-mailbox-candidates", currentOrganization?.id, connectionId],
    queryFn: () => callPlusVibeMailboxes<{ mailboxes: AcaMailboxCandidate[] }>({ action: "candidates", connectionId }),
    enabled: enabled && !!currentOrganization && !!connectionId,
  });
}

export function usePushMailboxesToPlusVibe() {
  const queryClient = useQueryClient();
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: (input: { connectionId: string; mailboxIds: string[]; enableWarmup: boolean; warmupDailyLimit?: number; dailyLimit?: number }) =>
      callPlusVibeMailboxes<{ submitted: number; skipped: Array<{ id: string; email: string; reason: string }>; notFound: number }>({
        action: "push",
        ...input,
      }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ["plusvibe-mailbox-candidates", currentOrganization?.id, v.connectionId] });
      queryClient.invalidateQueries({ queryKey: ["plusvibe-mailboxes", currentOrganization?.id, v.connectionId] });
    },
  });
}

export function useSetPlusVibeWarmup() {
  const queryClient = useQueryClient();
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: (input: { connectionId: string; accountIds: string[]; enable: boolean }) =>
      callPlusVibeMailboxes<{ updated: number }>({ action: "warmup", ...input }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: ["plusvibe-mailboxes", currentOrganization?.id, v.connectionId] });
    },
  });
}
