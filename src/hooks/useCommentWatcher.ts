import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/**
 * The "When someone comments a keyword" trigger watches posts through an internal
 * comment watcher (a unipile_campaigns row). The poller captures matching comments
 * into the workspace's commenters table, and each new row starts this workflow.
 */
export interface CommentWatcher {
  id: string;
  name: string;
  account_id: string | null;
  trigger_keywords: string;
  auto_add_posts: boolean;
  workflow_id: string | null;
  table_id: string | null;
  status: string;
}

const COLS = "id, name, account_id, trigger_keywords, auto_add_posts, workflow_id, table_id, status";

export function useCommentWatcher(watcherId: string | undefined) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["comment-watcher", currentOrganization?.id, watcherId],
    queryFn: async (): Promise<CommentWatcher | null> => {
      const { data, error } = await db.from("unipile_campaigns").select(COLS)
        .eq("id", watcherId).eq("organization_id", currentOrganization!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!currentOrganization && !!watcherId,
  });
}

/** Keywords of every watcher in the workspace, for the trigger's summary on the canvas. */
export function useCommentWatcherKeywords() {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["comment-watcher-keywords", currentOrganization?.id],
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await db.from("unipile_campaigns").select("id, trigger_keywords").eq("organization_id", currentOrganization!.id);
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((r: { id: string; trigger_keywords: string }) => [r.id, r.trigger_keywords]));
    },
    enabled: !!currentOrganization,
  });
}

export function useCreateCommentWatcher() {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ workflowId, name, accountId }: { workflowId: string; name: string; accountId: string | null }): Promise<CommentWatcher> => {
      const { data, error } = await db.from("unipile_campaigns").insert({
        organization_id: currentOrganization!.id, name: name.slice(0, 200), account_id: accountId,
        trigger_keywords: "", dm_template: "", status: "draft", workflow_id: workflowId, auto_add_posts: true,
      }).select(COLS).single();
      if (error) throw error;
      if (accountId) {
        await db.from("unipile_campaign_auto_accounts").insert({ campaign_id: data.id, account_id: accountId });
        await db.from("unipile_campaign_sender_accounts").insert({ campaign_id: data.id, account_id: accountId });
      }
      return data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comment-watcher-keywords"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't set up the trigger"),
  });
}

export function useUpdateCommentWatcher(watcherId: string | undefined) {
  const { currentOrganization } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Pick<CommentWatcher, "account_id" | "trigger_keywords" | "auto_add_posts">>) => {
      const { data, error } = await db.from("unipile_campaigns").update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", watcherId).eq("organization_id", currentOrganization!.id).select(COLS).single();
      if (error) throw error;
      const w = data as CommentWatcher;
      // One account watches and sends; "all my posts" follows that account's new posts.
      if ("account_id" in patch || "auto_add_posts" in patch) {
        await db.from("unipile_campaign_sender_accounts").delete().eq("campaign_id", w.id);
        await db.from("unipile_campaign_auto_accounts").delete().eq("campaign_id", w.id);
        if (w.account_id) {
          await db.from("unipile_campaign_sender_accounts").insert({ campaign_id: w.id, account_id: w.account_id });
          if (w.auto_add_posts) await db.from("unipile_campaign_auto_accounts").insert({ campaign_id: w.id, account_id: w.account_id });
        }
        if (w.account_id && w.auto_add_posts) {
          supabase.functions.invoke("unipile-auto-add-posts", { body: { campaignId: w.id } }).catch(() => undefined);
        }
      }
      return w;
    },
    onSuccess: (w) => {
      qc.setQueryData(["comment-watcher", currentOrganization?.id, w.id], w);
      qc.invalidateQueries({ queryKey: ["comment-watcher-keywords"] });
      qc.invalidateQueries({ queryKey: ["unipile-posts", w.id] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't save the trigger"),
  });
}

export interface Commenter {
  id: string;
  commenter_name: string | null;
  comment_text: string | null;
  matched_keyword: string | null;
  crm_contact_id: string | null;
  captured_at: string;
}

/** Recent commenters caught by a watcher, to test steps on. */
export function useCommenters(watcherId: string | undefined, enabled = true) {
  const { currentOrganization } = useAuth();
  return useQuery({
    queryKey: ["commenters", currentOrganization?.id, watcherId],
    queryFn: async (): Promise<Commenter[]> => {
      let q = db.from("unipile_leads").select("id, commenter_name, comment_text, matched_keyword, crm_contact_id, captured_at")
        .eq("organization_id", currentOrganization!.id).order("captured_at", { ascending: false }).limit(30);
      if (watcherId) q = q.eq("campaign_id", watcherId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!currentOrganization && enabled,
  });
}
