import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

// One list for the three engines (campaigns, email sequences, workflows).
// The engines stay separate; this is the shared read and the shared "start
// people" door. See tasks/automations-unified-build.md.

export type AutomationKind = "campaign" | "sequence" | "workflow";
export type AutomationStatus = "live" | "paused" | "draft" | "done";
export type StartsWhen = "segment" | "signal" | "inbox" | "webhook" | "hand";
export type AutomationChannel = "linkedin" | "email" | "whatsapp" | "instagram" | "sms" | "telegram";

export interface Automation {
  kind: AutomationKind;
  id: string;
  name: string;
  status: AutomationStatus;
  raw_status: string;
  starts_when: StartsWhen[];
  steps: string[];
  channels: AutomationChannel[];
  in_it: number;
  total: number;
  /** null for workflows: they send nothing, so there is nothing to reply to. */
  replied: number | null;
  replied_7d: number | null;
  needs: string | null;
  created_at: string;
  updated_at: string;
}

export function automationHref(a: Pick<Automation, "kind" | "id">) {
  if (a.kind === "campaign") return `/campaigns/${a.id}`;
  if (a.kind === "sequence") return `/email/sequences/${a.id}`;
  return `/workflows/${a.id}`;
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

// These RPCs are newer than the generated types.
type Row = Record<string, unknown>;
type RpcFn = (fn: string, args: Row) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const rpc = (fn: string, args: Row) => (supabase as unknown as { rpc: RpcFn }).rpc(fn, args);

export function useAutomations() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["automations", currentOrganization?.id],
    queryFn: async (): Promise<Automation[]> => {
      const { data, error } = await rpc("list_automations", { p_organization_id: currentOrganization!.id });
      if (error) throw new Error(error.message);
      return ((data ?? []) as Row[]).map((r) => ({
        ...(r as unknown as Automation),
        starts_when: (r.starts_when as StartsWhen[] | null) ?? [],
        steps: (r.steps as string[] | null) ?? [],
        channels: (r.channels as AutomationChannel[] | null) ?? [],
        in_it: num(r.in_it),
        total: num(r.total),
        replied: r.replied == null ? null : Number(r.replied),
        replied_7d: r.replied_7d == null ? null : Number(r.replied_7d),
      }));
    },
    enabled: !!currentOrganization,
  });
}

// ---------------------------------------------------------------------------
// Starting people on a campaign. The preview and the start run the same
// server-side check (automation_campaign_skip_reasons), so the counts match.
// ---------------------------------------------------------------------------

export type CampaignSkipReason =
  | "not_found" | "already_here" | "suppressed" | "no_channel"
  | "excluded" | "in_other" | "filtered_out" | "awaiting_pipeline";

export interface CampaignStartPreview {
  total: number;
  checked: number;
  /** A very large segment is checked on a sample; the counts are scaled. */
  estimated: boolean;
  eligible: number;
  reasons: Partial<Record<CampaignSkipReason, number>>;
}

export interface StartSource {
  contactIds?: string[];
  listId?: string;
}

export function useCampaignStartPreview(campaignId: string | null, source: StartSource, enabled: boolean) {
  const { currentOrganization } = useAuth();
  const has = !!source.listId || !!source.contactIds?.length;
  return useQuery({
    queryKey: ["campaign-start-preview", currentOrganization?.id, campaignId, source.listId ?? null, source.contactIds ?? null],
    queryFn: async (): Promise<CampaignStartPreview> => {
      const res = await rpc("preview_campaign_start", {
        p_campaign_id: campaignId,
        p_contact_ids: source.listId ? null : source.contactIds,
        p_list_id: source.listId ?? null,
      });
      if (res.error) throw new Error(res.error.message);
      const data = res.data as Row | null;
      return {
        total: num(data?.total),
        checked: num(data?.checked),
        estimated: !!data?.estimated,
        eligible: num(data?.eligible),
        reasons: (data?.reasons as CampaignStartPreview["reasons"] | undefined) ?? {},
      };
    },
    enabled: enabled && !!currentOrganization && !!campaignId && has,
    staleTime: 0,
    retry: false,
  });
}

export interface CampaignStartResult {
  started: number;
  total: number;
  reasons: Partial<Record<CampaignSkipReason, number>>;
  following: boolean;
  /** The segment was too big to start inline; campaign-processor adds them. */
  queued: boolean;
}

export function useStartCampaignForPeople() {
  const qc = useQueryClient();
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async ({ campaignId, contactIds, listId, follow }: { campaignId: string; follow: boolean } & StartSource): Promise<CampaignStartResult> => {
      const res = await rpc("start_campaign_for_people", {
        p_campaign_id: campaignId,
        p_contact_ids: listId ? null : contactIds,
        p_list_id: listId ?? null,
        p_follow: follow,
      });
      if (res.error) throw new Error(res.error.message);
      const data = res.data as Row | null;
      return {
        started: num(data?.started),
        total: num(data?.total),
        reasons: (data?.reasons as CampaignStartPreview["reasons"] | undefined) ?? {},
        following: !!data?.following,
        queued: !!data?.queued,
      };
    },
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["automations", currentOrganization?.id] });
      qc.invalidateQueries({ queryKey: ["linkedin-campaigns", currentOrganization?.id] });
      qc.invalidateQueries({ queryKey: ["linkedin-campaign", currentOrganization?.id, v.campaignId] });
      qc.invalidateQueries({ queryKey: ["segment-links"] });
    },
    onError: (e: Error) => toast.error(`Couldn't start: ${e.message}`),
  });
}

/**
 * "Everyone who joins" for an email sequence: attach the segment and turn on
 * auto-enroll. People already in it are started separately (an enrollment job).
 */
export function useFollowSegmentWithSequence() {
  const qc = useQueryClient();
  const { currentOrganization } = useAuth();
  return useMutation({
    mutationFn: async ({ sequenceId, listId }: { sequenceId: string; listId: string }) => {
      const { data: seq, error } = await supabase
        .from("email_sequences")
        .select("lead_list_ids, lead_list_id")
        .eq("id", sequenceId)
        .eq("organization_id", currentOrganization!.id)
        .single();
      if (error) throw error;
      const lists = Array.from(new Set([...((seq?.lead_list_ids as string[] | null) ?? []), listId]));
      const { error: upErr } = await supabase
        .from("email_sequences")
        .update({ lead_list_ids: lists, auto_enroll_new_members: true, updated_at: new Date().toISOString() })
        .eq("id", sequenceId)
        .eq("organization_id", currentOrganization!.id);
      if (upErr) throw upErr;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["automations", currentOrganization?.id] });
      // ["email-sequences", org] also covers the single sequence (["email-sequences", org, id]).
      qc.invalidateQueries({ queryKey: ["email-sequences", currentOrganization?.id] });
      qc.invalidateQueries({ queryKey: ["segment-links"] });
    },
    onError: (e: Error) => toast.error(`Couldn't attach the segment: ${e.message}`),
  });
}
