import { useState } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AIFilterSettings } from "@/components/email/AIFilterSettings";
import { FollowupRulesPanel } from "@/components/email/FollowupRulesPanel";
import { AgentSettingsPanel } from "@/components/autopilot/AgentSettingsPanel";
import { AgentProfileSelector } from "@/components/autopilot/AgentProfileSelector";
import { CreateAgentDialog } from "@/components/autopilot/CreateAgentDialog";
import { AgentEditConfirmDialog } from "@/components/autopilot/AgentEditConfirmDialog";
import { useFollowupRules } from "@/hooks/useFollowupRules";
import { useAgentProfiles, useUpdateAgentProfile } from "@/hooks/useAgentProfiles";
import {
  ChevronRight,
  StopCircle,
  Brain,
  GitBranch,
  Bot,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CampaignPowerSettings as CampaignPowerSettingsType, AutopilotConfig } from "@/types/email";

interface CampaignPowerSettingsProps {
  campaignId: string;
  settings: CampaignPowerSettingsType;
  onChange: (update: Partial<CampaignPowerSettingsType>) => void;
  stopOnReply: boolean;
  onStopOnReplyChange: (checked: boolean) => void;
  autopilotConfig?: AutopilotConfig | null;
  onAutopilotChange?: (config: AutopilotConfig) => void;
  agentProfileId?: string | null;
  onAgentProfileChange?: (profileId: string | null, config: AutopilotConfig) => void;
  className?: string;
  disabled?: boolean;
}

interface SettingsSection {
  id: string;
  label: string;
  hint: string;
  icon: React.ElementType;
  tile: string;
  badge?: string;
  content: React.ReactNode;
}

export function CampaignPowerSettings({
  campaignId,
  settings,
  onChange,
  stopOnReply,
  onStopOnReplyChange,
  autopilotConfig,
  onAutopilotChange,
  agentProfileId,
  onAgentProfileChange,
  className,
  disabled = false,
}: CampaignPowerSettingsProps) {
  const { data: followupRules } = useFollowupRules(undefined, campaignId);
  const { data: agentProfiles, isLoading: profilesLoading, refetch: refetchProfiles } = useAgentProfiles();
  const updateAgentProfile = useUpdateAgentProfile();
  const [openSections, setOpenSections] = useState<Set<string>>(
    new Set(["stop_conditions"])
  );
  const [createAgentOpen, setCreateAgentOpen] = useState(false);
  const [editConfirmOpen, setEditConfirmOpen] = useState(false);
  const [pendingConfig, setPendingConfig] = useState<AutopilotConfig | null>(null);
  const [createFromConfig, setCreateFromConfig] = useState<AutopilotConfig | null>(null);

  const selectedAgentProfile = agentProfiles?.find((p) => p.id === agentProfileId);
  const effectiveConfig = selectedAgentProfile?.config ?? autopilotConfig ?? {
    enabled: false, rules: [], require_approval: true, max_auto_replies: 3,
  };
  const savedAgentUnavailable = !!agentProfileId && !selectedAgentProfile;

  const handleAutopilotChange = (config: AutopilotConfig) => {
    if (disabled || savedAgentUnavailable) return;
    if (agentProfileId) {
      setPendingConfig(config);
      setEditConfirmOpen(true);
    } else {
      onAutopilotChange?.(config);
    }
  };

  const handleUpdateAgent = () => {
    if (disabled || !pendingConfig || !agentProfileId) return;
    updateAgentProfile.mutate(
      { id: agentProfileId, config: pendingConfig },
      {
        onSuccess: () => {
          onAutopilotChange?.(pendingConfig);
          setPendingConfig(null);
          setEditConfirmOpen(false);
        },
      }
    );
  };

  const handleSaveAsNew = () => {
    if (disabled || !pendingConfig) return;
    setCreateFromConfig(pendingConfig);
    setEditConfirmOpen(false);
    setPendingConfig(null);
    setCreateAgentOpen(true);
  };

  const toggleSection = (id: string) => {
    const next = new Set(openSections);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setOpenSections(next);
  };

  const sections: SettingsSection[] = [
    {
      id: "stop_conditions",
      label: "Stop conditions",
      hint: "When to stop messaging a lead",
      icon: StopCircle,
      tile: "bg-red-500/10 text-red-600 dark:text-red-400",
      badge: [stopOnReply, settings.stop_on_auto_reply, settings.stop_company_on_reply].filter(Boolean).length + " of 3 on",
      content: (
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-4 rounded-lg border bg-background px-3.5 py-3">
            <div>
              <Label htmlFor={`campaign-${campaignId}-reply`} className="text-sm">Stop on reply</Label>
              <p className="text-xs text-muted-foreground">
                Stop sending when a lead replies.
              </p>
            </div>
            <Switch
              id={`campaign-${campaignId}-reply`}
              disabled={disabled}
              checked={stopOnReply}
              onCheckedChange={onStopOnReplyChange}
            />
          </div>
          <div className="flex items-start justify-between gap-4 rounded-lg border bg-background px-3.5 py-3">
            <div>
              <Label htmlFor={`campaign-${campaignId}-auto-reply`} className="text-sm">Stop on auto-reply</Label>
              <p className="text-xs text-muted-foreground">
                Stop on out-of-office or automatic replies.
              </p>
            </div>
            <Switch
              id={`campaign-${campaignId}-auto-reply`}
              disabled={disabled}
              checked={settings.stop_on_auto_reply}
              onCheckedChange={(checked) =>
                onChange({ stop_on_auto_reply: checked })
              }
            />
          </div>
          <div className="flex items-start justify-between gap-4 rounded-lg border bg-background px-3.5 py-3">
            <div>
              <Label htmlFor={`campaign-${campaignId}-company-reply`} className="text-sm">Stop company on reply</Label>
              <p className="text-xs text-muted-foreground">
                When one lead from a company replies, stop all leads from that
                company.
              </p>
            </div>
            <Switch
              id={`campaign-${campaignId}-company-reply`}
              disabled={disabled}
              checked={settings.stop_company_on_reply}
              onCheckedChange={(checked) =>
                onChange({ stop_company_on_reply: checked })
              }
            />
          </div>
        </div>
      ),
    },
    {
      id: "followup_rules",
      label: "Follow-up rules",
      hint: "Extra messages based on what leads do",
      icon: GitBranch,
      tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      badge:
        followupRules && followupRules.length > 0
          ? `${followupRules.length} rule${followupRules.length !== 1 ? "s" : ""}`
          : undefined,
      content: (
        <FollowupRulesPanel campaignId={campaignId} />
      ),
    },
    {
      id: "autopilot",
      label: "Autopilot",
      hint: "AI drafts or sends replies for you",
      icon: Bot,
      tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
      badge: savedAgentUnavailable ? profilesLoading ? "Loading" : "Unavailable" : effectiveConfig.enabled ? "On" : undefined,
      content: (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-4">
              <Label className="text-xs text-muted-foreground">Load from saved agent profile</Label>
              {agentProfileId && (
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                  onClick={() => onAgentProfileChange?.(null, effectiveConfig)}
                >
                  Clear
                </button>
              )}
            </div>
            <AgentProfileSelector
              selectedProfileId={agentProfileId ?? null}
              onSelect={(profile) => onAgentProfileChange?.(profile.id, profile.config)}
              onCreateNew={() => setCreateAgentOpen(true)}
            />
          </div>
          {savedAgentUnavailable ? (
            <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground" role="status">
              {profilesLoading ? "Loading the saved agent…" : "The saved agent is unavailable. Retry, choose another agent, or clear it to edit this campaign’s reply settings."}
              {!profilesLoading && <Button variant="outline" size="sm" className="mt-3" onClick={() => refetchProfiles()}>Retry agent</Button>}
            </div>
          ) : (
            <AgentSettingsPanel config={effectiveConfig} onChange={handleAutopilotChange} context="linkedin_campaign" />
          )}
        </div>
      ),
    },
    {
      id: "ai_filtering",
      label: "AI lead filtering",
      hint: "Skip leads unlikely to reply well",
      icon: Brain,
      tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
      badge:
        settings.ai_filter_unlikely_reply === "skip" ||
        settings.ai_filter_hostile === "skip"
          ? "Active"
          : undefined,
      content: (
        <AIFilterSettings
          settings={settings}
          onChange={(update) => onChange(update as Partial<CampaignPowerSettingsType>)}
        />
      ),
    },
  ];

  return (
    <>
      <div className={cn("space-y-3", className)}>
        {sections.map((section) => (
          <Collapsible
            key={section.id}
            className={cn(
              "overflow-hidden rounded-xl border transition-shadow",
              openSections.has(section.id) ? "bg-muted/20 shadow-sm" : "bg-card",
            )}
            open={openSections.has(section.id)}
            onOpenChange={() => toggleSection(section.id)}
          >
            <CollapsibleTrigger className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40">
              <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", section.tile)}>
                <section.icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{section.label}</span>
                <span className="block text-xs text-muted-foreground">{section.hint}</span>
              </span>
              {section.badge && (
                <Badge
                  variant="outline"
                  className={cn(
                    "shrink-0 rounded-full text-[10px] font-medium",
                    /^(On|Active)$|rule/.test(section.badge)
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : section.badge === "Unavailable"
                        ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400"
                        : "bg-background text-muted-foreground",
                  )}
                >
                  {section.badge}
                </Badge>
              )}
              <ChevronRight
                className={cn(
                  "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                  openSections.has(section.id) && "rotate-90"
                )}
              />
            </CollapsibleTrigger>
            <CollapsibleContent className="border-t px-4 py-4">
              <fieldset key={disabled ? "read-only" : "editable"} disabled={disabled} className="min-w-0">{section.content}</fieldset>
            </CollapsibleContent>
          </Collapsible>
        ))}
      </div>

      <CreateAgentDialog
        open={!disabled && createAgentOpen}
        onOpenChange={(open) => {
          setCreateAgentOpen(open);
          if (!open) setCreateFromConfig(null);
        }}
        onCreated={(profile) => onAgentProfileChange?.(profile.id, profile.config)}
        initialConfig={createFromConfig ?? undefined}
      />
      <AgentEditConfirmDialog
        open={!disabled && editConfirmOpen}
        onOpenChange={(open) => {
          setEditConfirmOpen(open);
          if (!open) setPendingConfig(null);
        }}
        agentName={selectedAgentProfile?.name || "Agent"}
        onUpdateAgent={handleUpdateAgent}
        onSaveAsNew={handleSaveAsNew}
        isPending={updateAgentProfile.isPending}
      />
    </>
  );
}
