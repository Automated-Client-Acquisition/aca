import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Opens Unipile's hosted sign-in for a new account (LinkedIn by default) in a
 * popup, the same call Settings → Senders makes for a new v2 account. When the
 * popup closes the account lists refetch.
 */
interface UseConnectUnipileAccountOptions {
  onLiveTrialRequired?: (provider: string) => void;
}

export function useConnectUnipileAccount(options?: UseConnectUnipileAccountOptions) {
  const { currentOrganization } = useAuth();
  const queryClient = useQueryClient();
  const [connecting, setConnecting] = useState(false);

  async function connect(provider = "LINKEDIN") {
    if (!currentOrganization?.id || connecting) return;
    setConnecting(true);
    try {
      const { data, error } = await supabase.functions.invoke("unipile-connect", {
        body: { organizationId: currentOrganization.id, provider, apiVersion: "v2" },
      });
      if (error) {
        const body = typeof error === "object" && "context" in error
          ? await (error as { context?: { json?: () => Promise<{ error?: string; code?: string }> } }).context?.json?.().catch(() => null)
          : null;
        if (body?.code === "LIVE_SENDER_TRIAL_REQUIRED" && options?.onLiveTrialRequired) {
          options.onLiveTrialRequired(provider);
          setConnecting(false);
          return;
        }
        throw new Error(body?.error || error.message || "Connection failed");
      }
      if (!data?.authUrl) throw new Error(data?.error || "No sign-in link came back");

      const width = 600;
      const height = 700;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;
      const popup = window.open(
        data.authUrl,
        "unipile-oauth",
        `width=${width},height=${height},left=${left},top=${top},toolbar=no,menubar=no,scrollbars=yes,resizable=yes`,
      );
      if (!popup) throw new Error("Your browser blocked the popup. Allow popups for this site and try again.");

      const timer = setInterval(() => {
        if (!popup.closed) return;
        clearInterval(timer);
        setConnecting(false);
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ["unipile-accounts"] });
        }, 1000);
      }, 500);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not connect the account");
      setConnecting(false);
    }
  }

  return { connect, connecting };
}
