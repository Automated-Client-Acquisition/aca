import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSetupStatus } from "./useSetupStatus";
import { useOnboardingState } from "./useOnboardingState";
import { useClaudeConnection } from "./useSetupProgress";

export interface ChecklistItem {
  id: string;
  label: string;
  description: string;
  link: string;
  isRequired: boolean;
  isCompleted: boolean;
  category: "setup" | "content" | "outreach" | "integration";
}

export interface ActivationChecklist {
  items: ChecklistItem[];
  completedCount: number;
  totalCount: number;
  requiredCompletedCount: number;
  requiredTotalCount: number;
  progress: number; // 0-100
  isActivated: boolean; // All required items complete
  isDismissed: boolean;
  isLoading: boolean;
  /** Whether the onboarding wizard itself has been completed */
  onboardingCompleted: boolean;
  /** Mutation to dismiss the checklist */
  dismissChecklist: { mutate: () => void };
}

export function useActivationChecklist(): ActivationChecklist {
  const { currentOrganization } = useAuth();
  const setupStatus = useSetupStatus();
  const { data: claude } = useClaudeConnection();
  const claudeConnected = !!claude?.mcp || !!claude?.cli;
  const { checklistDismissed, isLoading: onboardingLoading, isCompleted: onboardingCompleted, dismissChecklist } = useOnboardingState();

  // Check for outreach-related items (Unipile, mailboxes, leads)
  const { data: outreachStatus, isLoading: outreachLoading } = useQuery({
    queryKey: ["activation-outreach", currentOrganization?.id],
    queryFn: async () => {
      if (!currentOrganization) return null;

      // The checklist only needs existence, never an exact total. These bounded
      // probes avoid counting large tenant tables on every application page.
      // Leads count wherever they are: a table or list (the onboarding table a
      // signup lands on has 100), the CRM, or the older leads table. Checking
      // only "leads" left this unticked for every new signup.
      const [unipile, mailbox, leads, lists, contacts] = await Promise.all([
        supabase
          .from("unipile_accounts")
          .select("id")
          .eq("organization_id", currentOrganization.id)
          .eq("status", "active")
          .limit(1),
        supabase
          .from("email_mailboxes")
          .select("id")
          .eq("organization_id", currentOrganization.id)
          .neq("status", "disconnected")
          .limit(1),
        supabase
          .from("leads")
          .select("id")
          .eq("organization_id", currentOrganization.id)
          .limit(1),
        supabase
          .from("lead_lists")
          .select("id")
          .eq("organization_id", currentOrganization.id)
          .gt("lead_count", 0)
          .limit(1),
        supabase
          .from("crm_contacts")
          .select("id")
          .eq("organization_id", currentOrganization.id)
          .limit(1),
      ]);

      const firstError = unipile.error ?? mailbox.error ?? leads.error ?? lists.error ?? contacts.error;
      if (firstError) throw firstError;

      return {
        hasUnipile: (unipile.data?.length ?? 0) > 0,
        hasMailbox: (mailbox.data?.length ?? 0) > 0,
        hasLeads: [leads, lists, contacts].some((r) => (r.data?.length ?? 0) > 0),
      };
    },
    enabled: !!currentOrganization,
    staleTime: 30000,
  });

  const isLoading =
    setupStatus.isLoading ||
    onboardingLoading ||
    outreachLoading;

  return useMemo(() => {
    // The checklist focuses on the few steps a new user actually has to
    // take to start landing replies. Onboarding (/get-started) already
    // built the ICP / sequences / blueprint / campaign / agent / strategy
    // doc. We surface only the gates that block real outbound activity.
    const items: ChecklistItem[] = [
      // The AI work runs in Claude on the customer's own subscription, through
      // the MCP connector or the aca CLI. That is the setup step, not an AI key.
      {
        id: "claude",
        label: "Run ACA from Claude",
        description: "Connect the Claude app or Claude Code. The AI runs on your own Claude subscription.",
        link: "/setup?step=claude",
        isRequired: false,
        isCompleted: claudeConnected,
        category: "setup",
      },
      // OUTREACH FIRST. The AI key used to sit here marked "required", which
      // was not true: generation and campaign messaging fall back to the
      // platform key (see _shared/llm-client.ts), and the onboarding wizard
      // builds every asset without one. Leading with "go get an API key"
      // told a brand-new agency owner to do homework before anything worked,
      // when in fact the only thing gated on their own key is the always-on
      // reply agent. It now sits last, and is honestly labelled as an upgrade.
      {
        id: "unipile",
        label: "Connect LinkedIn",
        description: "Pair your LinkedIn account so your campaign can enroll prospects",
        link: "/setup?step=senders",
        isRequired: false,
        isCompleted: outreachStatus?.hasUnipile ?? false,
        category: "outreach",
      },
      {
        id: "mailbox",
        label: "Connect an email mailbox",
        description: "SMTP / Microsoft 365 / ZapMail so your sequence can actually send",
        link: "/setup?step=inboxes",
        isRequired: false,
        isCompleted: outreachStatus?.hasMailbox ?? false,
        category: "outreach",
      },
      {
        id: "leads",
        label: "Import your first leads",
        description: "Drop in prospects to enroll in the campaign we built you",
        link: "/audiences",
        isRequired: false,
        isCompleted: outreachStatus?.hasLeads ?? false,
        category: "outreach",
      },
      // The BYO-key pitch, at the point where it is a benefit rather than a
      // chore: everything above already runs, so this reads as "unlock more,
      // at cost" instead of "do homework before you can start".
      {
        id: "openrouter",
        label: "AI key for the reply agent",
        description: "Only for the agent that answers your inbox while Claude is closed. Billed straight by the provider, with nothing added by us.",
        link: "/settings?tab=api-keys",
        isRequired: false,
        isCompleted: setupStatus.hasOpenRouter,
        category: "integration",
      },
      // OPTIONAL: only needed if you want to save generated images / video / files
      {
        id: "storage",
        label: "Configure Cloud Storage",
        description: "Only if you want to save generated images / video / files",
        link: "/settings?tab=storage",
        isRequired: false,
        isCompleted: setupStatus.hasStorage,
        category: "integration",
      },
    ];

    const completedCount = items.filter((i) => i.isCompleted).length;
    const totalCount = items.length;

    const requiredItems = items.filter((i) => i.isRequired);
    const requiredCompletedCount = requiredItems.filter(
      (i) => i.isCompleted
    ).length;
    const requiredTotalCount = requiredItems.length;

    const progress = Math.round((completedCount / totalCount) * 100);

    // Activation is "this workspace can actually send to someone": a channel
    // plus prospects. Deriving it from isRequired used to make it vacuously
    // true the moment nothing was marked required - and it was measuring
    // whether an API key existed, which is not the same as being able to run.
    const hasChannel = (outreachStatus?.hasUnipile ?? false) || (outreachStatus?.hasMailbox ?? false);
    const isActivated = hasChannel && (outreachStatus?.hasLeads ?? false);

    return {
      items,
      completedCount,
      totalCount,
      requiredCompletedCount,
      requiredTotalCount,
      progress,
      isActivated,
      isDismissed: checklistDismissed,
      isLoading,
      onboardingCompleted,
      dismissChecklist,
    };
  }, [
    setupStatus,
    claudeConnected,
    outreachStatus,
    checklistDismissed,
    isLoading,
    onboardingCompleted,
    dismissChecklist,
  ]);
}
