import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

interface DismissResult {
  ok: boolean;
  messages_dismissed: number;
  contact_cleared: boolean;
}

/**
 * "Not phishing" on the inbox banner. dismiss_phishing_warning() checks org
 * membership, marks the verdicts dismissed (the detector never re-flags them),
 * re-enables links, and removes the hacked-mailbox / phishing tag unless the
 * contact has another undismissed phish.
 */
export function useDismissPhishingWarning() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ conversationId }: { conversationId: string; contactId?: string | null }) => {
      const { data, error } = await supabase.rpc("dismiss_phishing_warning", {
        p_conversation_id: conversationId,
      });
      if (error) throw error;
      return data as unknown as DismissResult;
    },
    onSuccess: (_data, { conversationId, contactId }) => {
      queryClient.invalidateQueries({ queryKey: ["crm-conversations"] });
      queryClient.invalidateQueries({ queryKey: ["crm-conversations-infinite"] });
      queryClient.invalidateQueries({ queryKey: ["crm-conversations-favorites"] });
      // Inbox resolves a conversation that is not on the loaded page (contact deep links) through this one.
      queryClient.invalidateQueries({ queryKey: ["search-conversations"] });
      queryClient.invalidateQueries({ queryKey: ["crm-conversation", conversationId] });
      queryClient.invalidateQueries({ queryKey: ["crm-messages", conversationId] });
      queryClient.invalidateQueries({ queryKey: ["crm-messages-infinite", conversationId] });
      if (contactId) {
        queryClient.invalidateQueries({ queryKey: ["crm-contact", contactId] });
        queryClient.invalidateQueries({ queryKey: ["crm-contact-conversations", contactId] });
      }
    },
  });
}
