import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { normalizeDomain, type Competitor, type ContextSection, type LogEntry, type LogKind } from "@/lib/workspace-context";

// Workspace memory tables aren't in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string) => supabase.from(name as never) as any;

export function useWorkspaceContext() {
  const { currentOrganization, user } = useAuth();
  const orgId = currentOrganization?.id;
  const qc = useQueryClient();
  const key = ["workspace-context", orgId];

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const [sections, competitors] = await Promise.all([
        table("workspace_context_sections").select("id, slug, title, content, is_custom, updated_by_label, updated_at").eq("organization_id", orgId),
        table("workspace_competitors").select("id, domain, name, notes").eq("organization_id", orgId).order("created_at"),
      ]);
      if (sections.error) throw sections.error;
      if (competitors.error) throw competitors.error;
      return { sections: (sections.data ?? []) as ContextSection[], competitors: (competitors.data ?? []) as Competitor[] };
    },
    enabled: !!orgId,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: key });

  const saveSection = useMutation({
    mutationFn: async (input: { slug: string; title: string; content: string; isCustom: boolean }) => {
      const { error } = await table("workspace_context_sections").upsert(
        {
          organization_id: orgId,
          slug: input.slug,
          title: input.title,
          content: input.content.trim(),
          is_custom: input.isCustom,
          updated_by_label: "ACA app",
          updated_by_user_id: user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "organization_id,slug" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      invalidate();
      toast.success("Saved");
    },
    onError: (e: Error) => toast.error(`Couldn't save: ${e.message}`),
  });

  const removeSection = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await table("workspace_context_sections").delete().eq("id", id).eq("organization_id", orgId).eq("is_custom", true);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(`Couldn't remove: ${e.message}`),
  });

  const addCompetitor = useMutation({
    mutationFn: async (input: { domain: string; notes?: string }) => {
      const domain = normalizeDomain(input.domain);
      if (!domain) throw new Error(`"${input.domain}" is not a domain`);
      const { error } = await table("workspace_competitors").insert({ organization_id: orgId, domain, notes: input.notes?.trim() || null });
      if (error) throw new Error(error.code === "23505" ? `${domain} is already listed` : error.message);
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(e.message),
  });

  const removeCompetitor = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await table("workspace_competitors").delete().eq("id", id).eq("organization_id", orgId);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: Error) => toast.error(`Couldn't remove: ${e.message}`),
  });

  return { ...query, saveSection, removeSection, addCompetitor, removeCompetitor };
}

export function useWorkspaceLog(kind: LogKind | "all") {
  const { currentOrganization } = useAuth();
  const orgId = currentOrganization?.id;
  const qc = useQueryClient();
  const key = ["workspace-log", orgId, kind];

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      let q = table("workspace_log").select("id, kind, summary, tags, refs, created_by_label, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100);
      if (kind !== "all") q = q.eq("kind", kind);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as LogEntry[];
    },
    enabled: !!orgId,
  });

  const removeEntry = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await table("workspace_log").delete().eq("id", id).eq("organization_id", orgId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workspace-log", orgId] }),
    onError: (e: Error) => toast.error(`Couldn't delete: ${e.message}`),
  });

  return { ...query, removeEntry };
}
