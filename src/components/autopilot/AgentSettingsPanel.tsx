import { useId, useState } from "react";
import { Link } from "react-router-dom";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Bot,
  ChevronRight,
  FileText,
  GitBranch,
  Plus,
  Search,
  HelpCircle,
  ShieldAlert,
  Timer,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useCompletedKnowledgeDocuments } from "@/hooks/useKnowledgeBase";
import { useGHLCalendars } from "@/hooks/useGHLCalendars";
import { useGHLAccounts } from "@/hooks/useGHLAccounts";
import { normalizeAgentConfig } from "@/hooks/useAgentProfiles";
import type { AutopilotConfig, AutopilotRule, EscalationRule } from "@/types/email";
import { LEAD_INTENT_LABELS } from "@/types/classification";

const COMMON_TIMEZONES = [
  { value: "America/New_York", label: "Eastern Time (ET) — New York" },
  { value: "America/Chicago", label: "Central Time (CT) — Chicago" },
  { value: "America/Denver", label: "Mountain Time (MT) — Denver" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT) — Los Angeles" },
  { value: "America/Anchorage", label: "Alaska Time — Anchorage" },
  { value: "Pacific/Honolulu", label: "Hawaii Time — Honolulu" },
  { value: "America/Toronto", label: "Eastern Time — Toronto" },
  { value: "America/Vancouver", label: "Pacific Time — Vancouver" },
  { value: "Europe/London", label: "GMT/BST — London" },
  { value: "Europe/Paris", label: "CET/CEST — Paris" },
  { value: "Europe/Berlin", label: "CET/CEST — Berlin" },
  { value: "Europe/Amsterdam", label: "CET/CEST — Amsterdam" },
  { value: "Europe/Madrid", label: "CET/CEST — Madrid" },
  { value: "Europe/Rome", label: "CET/CEST — Rome" },
  { value: "Europe/Zurich", label: "CET/CEST — Zurich" },
  { value: "Europe/Stockholm", label: "CET/CEST — Stockholm" },
  { value: "Europe/Helsinki", label: "EET/EEST — Helsinki" },
  { value: "Europe/Athens", label: "EET/EEST — Athens" },
  { value: "Europe/Istanbul", label: "TRT — Istanbul" },
  { value: "Asia/Dubai", label: "GST — Dubai" },
  { value: "Asia/Kolkata", label: "IST — India" },
  { value: "Asia/Singapore", label: "SGT — Singapore" },
  { value: "Asia/Hong_Kong", label: "HKT — Hong Kong" },
  { value: "Asia/Tokyo", label: "JST — Tokyo" },
  { value: "Asia/Seoul", label: "KST — Seoul" },
  { value: "Australia/Sydney", label: "AEST/AEDT — Sydney" },
  { value: "Australia/Melbourne", label: "AEST/AEDT — Melbourne" },
  { value: "Pacific/Auckland", label: "NZST/NZDT — Auckland" },
  { value: "America/Sao_Paulo", label: "BRT — São Paulo" },
  { value: "America/Mexico_City", label: "CST — Mexico City" },
  { value: "Africa/Johannesburg", label: "SAST — Johannesburg" },
  { value: "Africa/Lagos", label: "WAT — Lagos" },
  { value: "UTC", label: "UTC — Coordinated Universal Time" },
];

interface AgentSettingsPanelProps {
  config: AutopilotConfig;
  onChange: (config: AutopilotConfig) => void;
  context: "email_sequence" | "linkedin_campaign" | "lead_magnet" | "conversation";
  className?: string;
}

interface SettingsSection {
  id: string;
  label: string;
  icon: React.ElementType;
  badge?: string;
  content: React.ReactNode;
}

function HandoffKeywordsInput({ keywords, onChange, ruleNumber }: {
  keywords: string[];
  onChange: (keywords: string[]) => void;
  ruleNumber: number;
}) {
  const savedText = keywords.join(", ");
  const [draft, setDraft] = useState({ text: savedText, savedText });

  return (
    <Input
      aria-label={`Keywords for handoff rule ${ruleNumber}`}
      placeholder="cancel, refund, complaint"
      value={draft.savedText === savedText ? draft.text : savedText}
      onChange={(event) => {
        const text = event.target.value;
        const nextKeywords = text.split(",").map((keyword) => keyword.trim()).filter(Boolean);
        setDraft({ text, savedText: nextKeywords.join(", ") });
        onChange(nextKeywords);
      }}
      onBlur={() => setDraft({ text: savedText, savedText })}
    />
  );
}

export function AgentSettingsPanel({
  config: rawConfig,
  onChange,
  context,
  className,
}: AgentSettingsPanelProps) {
  const isConversation = context === "conversation";
  const fieldId = useId();
  const config: AutopilotConfig = normalizeAgentConfig(rawConfig);
  const [openSections, setOpenSections] = useState<Set<string>>(
    () => new Set(isConversation ? ["agent_config", "intent_rules"] : ["agent_config"])
  );
  const [kbSearchQuery, setKbSearchQuery] = useState("");
  const { data: knowledgeDocuments } = useCompletedKnowledgeDocuments();
  const { data: ghlAccountsData } = useGHLAccounts();
  const ghlConnected = !!(ghlAccountsData?.success && !ghlAccountsData?.needsOAuth && !ghlAccountsData?.needsReconnect);
  const { data: ghlCalendars } = useGHLCalendars({ enabled: ghlConnected });

  const toggleSection = (id: string) => {
    const next = new Set(openSections);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setOpenSections(next);
  };

  const updateConfig = (update: Partial<AutopilotConfig>) => {
    onChange({ ...config, ...update });
  };

  const availableIntents = Object.keys(LEAD_INTENT_LABELS).filter(
    (intent) => intent !== "auto_reply" && intent !== "do_not_contact" &&
      !config.rules.some((rule) => rule.intent === intent)
  );

  const addRule = () => {
    const intent = isConversation ? availableIntents[0] : "interested";
    if (!intent) return;
    updateConfig({
      rules: [...config.rules, { intent, action: "draft_for_approval" }],
    });
  };

  const removeRule = (index: number) => {
    updateConfig({
      rules: config.rules.filter((_, i) => i !== index),
    });
  };

  const updateRule = (index: number, update: Partial<AutopilotRule>) => {
    const newRules = [...config.rules];
    newRules[index] = { ...newRules[index], ...update };
    updateConfig({ rules: newRules });
  };

  const addEscalationRule = () => {
    updateConfig({
      escalation_rules: [
        ...(config.escalation_rules || []),
        { condition: "low_confidence", threshold: 0.4 },
      ],
    });
  };

  const removeEscalationRule = (index: number) => {
    updateConfig({
      escalation_rules: (config.escalation_rules || []).filter((_, i) => i !== index),
    });
  };

  const updateEscalationRule = (index: number, update: Partial<EscalationRule>) => {
    const rules = [...(config.escalation_rules || [])];
    rules[index] = { ...rules[index], ...update };
    updateConfig({ escalation_rules: rules });
  };

  const actionOptions: { value: AutopilotRule["action"]; label: string; hint: string }[] = [
    { value: "draft_for_approval", label: "Draft for Approval", hint: "AI drafts a reply and queues it for your review" },
    { value: "auto_reply", label: "Auto Reply", hint: config.require_approval ? "AI drafts a reply, queued for your approval" : "AI generates and sends a reply automatically" },
    { value: "send_calendly", label: "Send Calendly Link", hint: config.require_approval ? "AI drafts a message with your link, queued for approval" : "AI sends a message with your Calendly link automatically" },
    { value: "book_ghl_appointment", label: "Book GHL Appointment", hint: "AI checks your GHL calendar availability, suggests times, and books when the contact confirms" },
    { value: "auto_followup_after_return", label: "Follow Up After OOO", hint: "Snoozes the conversation until the contact is back" },
    { value: "escalate", label: "Escalate to Human", hint: "Stops autopilot and flags the conversation for human attention" },
  ];

  const escalationConditionLabels: Record<EscalationRule["condition"], { label: string; description: string }> = {
    low_confidence: { label: "Low Confidence Score", description: "Escalate when AI classification confidence is below the threshold" },
    hostile_sentiment: { label: "Hostile Sentiment", description: "Escalate when the contact appears hostile or requests no contact" },
    explicit_request: { label: "Human Requested", description: "Escalate when the contact explicitly asks for a real person" },
    max_turns: { label: "Max Turns Reached", description: "Escalate when the conversation reaches the turn limit" },
    custom_keyword: { label: "Custom Keywords", description: "Escalate when specific keywords are detected in messages" },
  };

  const approvalSettings = (
    <>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <Label htmlFor={`${fieldId}-approval`} className="text-sm">
              {isConversation ? "Review replies before sending" : "Require Approval"}
            </Label>
            {!isConversation && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <HelpCircle className="h-3.5 w-3.5 text-muted-foreground shrink-0 cursor-help" />
                </TooltipTrigger>
                <TooltipContent side="top" className="max-w-[260px] text-xs">
                  When enabled, AI drafts are queued for your review before being sent. When off, the agent sends replies automatically — recommended only after testing.
                </TooltipContent>
              </Tooltip>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {isConversation
              ? config.require_approval ? "Replies go to your inbox for approval." : "Rules can send replies automatically."
              : config.require_approval ? "All AI-generated replies go to your approval queue before sending" : "AI replies are sent automatically without human review"}
          </p>
        </div>
        <Switch
          id={`${fieldId}-approval`}
          checked={config.require_approval}
          onCheckedChange={(checked) => updateConfig({ require_approval: checked })}
          className="shrink-0"
        />
      </div>

      {!config.require_approval && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-md bg-amber-500/10 border border-amber-500/20">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-amber-600 dark:text-amber-400">
            {isConversation
              ? "Auto Reply and Send Calendly can send messages automatically. Choose Draft for Approval on a rule to review those replies in the inbox."
              : "Auto Reply and Send Calendly actions will send messages without your review. Draft for Approval and Escalate always require review."}
          </p>
        </div>
      )}
    </>
  );

  const sections: SettingsSection[] = [
    {
      id: "agent_config",
      label: isConversation ? "Instructions and approval" : "Agent Configuration",
      icon: Bot,
      badge: isConversation ? undefined : config.enabled ? "On" : undefined,
      content: (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor={`${fieldId}-enabled`} className="text-sm">
                {isConversation ? "Enable this agent" : "Enable Autopilot"}
              </Label>
              <p className="text-xs text-muted-foreground">
                {isConversation
                  ? "The agent can respond where it’s assigned."
                  : `Activate AI auto-reply for this ${context === "email_sequence" ? "sequence" : context === "linkedin_campaign" ? "campaign" : "lead magnet"}`}
              </p>
            </div>
            <Switch
              id={`${fieldId}-enabled`}
              checked={config.enabled}
              onCheckedChange={(checked) => updateConfig({ enabled: checked })}
              className="shrink-0"
            />
          </div>

          {(config.enabled || isConversation) && (
            <>
              {isConversation && approvalSettings}
              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-goal`} className="text-sm">{isConversation ? "Conversation goal" : "Conversation Goal"}</Label>
                <Textarea
                  id={`${fieldId}-goal`}
                  rows={2}
                  placeholder="Book a demo meeting, qualify the lead, gather requirements..."
                  value={config.conversation_goal || ""}
                  onChange={(e) => updateConfig({ conversation_goal: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  What should the agent try to achieve in conversations?
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`${fieldId}-instructions`} className="text-sm">{isConversation ? "Reply instructions" : "System Instructions"}</Label>
                <Textarea
                  id={`${fieldId}-instructions`}
                  rows={3}
                  placeholder="Always mention our free trial. Never discuss pricing unless asked."
                  value={config.system_instructions || ""}
                  onChange={(e) => updateConfig({ system_instructions: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">
                  {isConversation ? "Set the tone, what to say and what to avoid." : "Custom rules and guidelines for the agent"}
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <Label className="text-sm">Knowledge Base</Label>
                    <p className="text-xs text-muted-foreground">
                      Ground agent responses in your company knowledge
                    </p>
                  </div>
                  <Switch
                    checked={config.use_knowledge_base || false}
                    onCheckedChange={(checked) => updateConfig({
                      use_knowledge_base: checked,
                      ...(!checked ? { knowledge_document_ids: undefined } : {}),
                    })}
                  />
                </div>

                {config.use_knowledge_base && (
                  <>
                    {!knowledgeDocuments || knowledgeDocuments.length === 0 ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        No knowledge documents uploaded yet. Upload documents in <Link to="/strategy/brand-kit" className="underline hover:text-amber-700 dark:hover:text-amber-300">Assets</Link>.
                      </p>
                    ) : (
                      <div className="space-y-2 rounded-lg border p-3 bg-muted/20">
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <div className="relative flex-1">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                            <Input
                              type="text"
                              placeholder="Search documents..."
                              value={kbSearchQuery}
                              onChange={(e) => setKbSearchQuery(e.target.value)}
                              className="pl-8 h-7 text-xs"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-[11px] px-2"
                              onClick={() => updateConfig({ knowledge_document_ids: knowledgeDocuments.map((d) => d.id) })}
                            >
                              All
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-[11px] px-2"
                              onClick={() => updateConfig({ knowledge_document_ids: [] })}
                              disabled={!config.knowledge_document_ids?.length}
                            >
                              Clear
                            </Button>
                          </div>
                        </div>

                        <p className="text-[11px] text-muted-foreground">
                          {config.knowledge_document_ids?.length
                            ? `${config.knowledge_document_ids.length} of ${knowledgeDocuments.length} documents selected`
                            : `All ${knowledgeDocuments.length} documents (no filter)`}
                        </p>

                        <div className="max-h-40 overflow-y-auto space-y-0.5">
                          {knowledgeDocuments
                            .filter((doc) =>
                              !kbSearchQuery ||
                              doc.name.toLowerCase().includes(kbSearchQuery.toLowerCase()) ||
                              doc.description?.toLowerCase().includes(kbSearchQuery.toLowerCase())
                            )
                            .map((doc) => {
                              const isChecked = config.knowledge_document_ids?.includes(doc.id) ?? false;
                              return (
                                <label
                                  key={doc.id}
                                  className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-muted/50 cursor-pointer"
                                >
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={(checked) => {
                                      const current = config.knowledge_document_ids || [];
                                      updateConfig({
                                        knowledge_document_ids: checked
                                          ? [...current, doc.id]
                                          : current.filter((id) => id !== doc.id),
                                      });
                                    }}
                                  />
                                  <FileText className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                                  <span className="text-xs truncate flex-1">{doc.name}</span>
                                  <span className="text-[10px] text-muted-foreground flex-shrink-0">
                                    {doc.chunk_count} chunks
                                  </span>
                                </label>
                              );
                            })}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Label className="text-sm">Tone Matching</Label>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <HelpCircle className="h-3.5 w-3.5 text-muted-foreground shrink-0 cursor-help" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[260px] text-xs">
                        Analyzes your last 20 sent messages to learn your writing style (formality, greetings, sentence length, emoji usage) and applies it to AI-generated replies so they sound like you.
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Match your writing style from past messages
                  </p>
                </div>
                <Switch
                  checked={config.use_tone_profile || false}
                  onCheckedChange={(checked) => updateConfig({ use_tone_profile: checked })}
                  className="shrink-0"
                />
              </div>

              {!isConversation && approvalSettings}

              {ghlConnected && (
                <div className="space-y-4 rounded-md border border-border/50 p-3">
                  <div className="space-y-1.5">
                    <Label className="text-sm">Booking Calendar</Label>
                    {!ghlCalendars || ghlCalendars.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No calendars found in your LeadConnector location. Create a calendar in GoHighLevel first.
                      </p>
                    ) : (
                      <Select
                        value={config.ghl_calendar_id || ""}
                        onValueChange={(v) => {
                          const calendarId = v || undefined;
                          const update: Partial<AutopilotConfig> = { ghl_calendar_id: calendarId };

                          if (calendarId) {
                            // Auto-add a booking rule if none exists
                            const hasBookingRule = config.rules.some((r) => r.action === 'book_ghl_appointment');
                            if (!hasBookingRule) {
                              update.rules = [
                                ...config.rules,
                                { intent: 'meeting_booked', action: 'book_ghl_appointment' as const, ghl_calendar_id: calendarId },
                              ];
                            } else {
                              // Update existing booking rule's calendar ID
                              update.rules = config.rules.map((r) =>
                                r.action === 'book_ghl_appointment' ? { ...r, ghl_calendar_id: calendarId } : r
                              );
                            }
                          } else {
                            // Calendar cleared — remove booking rules
                            update.rules = config.rules.filter((r) => r.action !== 'book_ghl_appointment');
                          }

                          updateConfig(update);
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs [&>span]:truncate">
                          <SelectValue placeholder="Select calendar for auto-booking..." />
                        </SelectTrigger>
                        <SelectContent>
                          {ghlCalendars.map((cal) => (
                            <SelectItem key={cal.calendar_id} value={cal.calendar_id}>
                              <span className="truncate">{cal.calendar_name}</span>
                              {cal.calendar_type && (
                                <span className="text-[10px] text-muted-foreground ml-1.5 shrink-0">
                                  ({cal.calendar_type})
                                </span>
                              )}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                    <p className="text-xs text-muted-foreground">
                      When a contact asks to schedule, the AI will automatically check availability and book into this calendar
                    </p>
                  </div>

                  {config.ghl_calendar_id && (
                    <div className="space-y-1.5">
                      <Label className="text-sm">Booking Timezone</Label>
                      <Select
                        value={config.booking_timezone || ""}
                        onValueChange={(v) => updateConfig({ booking_timezone: v })}
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Select timezone for calendar slots..." />
                        </SelectTrigger>
                        <SelectContent>
                          {COMMON_TIMEZONES.map((tz) => (
                            <SelectItem key={tz.value} value={tz.value}>
                              {tz.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        The AI will present available times in this timezone
                      </p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ),
    },
    {
      id: "limits",
      label: isConversation ? "Reply limits" : "Conversation Limits",
      icon: Timer,
      content: (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={`${fieldId}-max-replies`} className="text-sm">{isConversation ? "Maximum replies" : "Max Auto-Replies"}</Label>
            <Input
              id={`${fieldId}-max-replies`}
              type="number"
              min={1}
              max={20}
              value={config.max_auto_replies}
              onChange={(e) =>
                updateConfig({ max_auto_replies: parseInt(e.target.value) || 3 })
              }
              className="w-20"
            />
            <p className="text-xs text-muted-foreground">
              Stop autopilot after this many AI replies per conversation
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${fieldId}-max-turns`} className="text-sm">{isConversation ? "Hand off after this many turns" : "Max Conversation Turns"}</Label>
            <Input
              id={`${fieldId}-max-turns`}
              type="number"
              min={1}
              max={50}
              value={config.max_conversation_turns || 10}
              onChange={(e) =>
                updateConfig({ max_conversation_turns: parseInt(e.target.value) || 10 })
              }
              className="w-20"
            />
            <p className="text-xs text-muted-foreground">
              Agent escalates to human after this many back-and-forth exchanges
            </p>
          </div>
        </div>
      ),
    },
    {
      id: "intent_rules",
      label: isConversation ? "Reply rules" : "Intent Rules",
      icon: GitBranch,
      badge:
        config.rules.length > 0
          ? `${config.rules.length} rule${config.rules.length !== 1 ? "s" : ""}`
          : undefined,
      content: (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isConversation ? (
              <p className="text-sm text-muted-foreground">Choose what the agent does for each type of reply.</p>
            ) : <Label className="text-sm">Rules</Label>}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={isConversation ? undefined : "h-7 text-xs"}
              disabled={isConversation && !availableIntents.length}
              onClick={addRule}
            >
              <Plus className="h-3 w-3 mr-1" />
              {isConversation ? "Add reply rule" : "Add Rule"}
            </Button>
          </div>

          {config.rules.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <Bot className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-xs text-muted-foreground">
                No rules yet. Add a rule to define how AI handles each intent.
              </p>
            </div>
          )}

          {config.rules.map((rule, i) => (
            <div
              key={i}
              className={cn("flex items-start gap-2 rounded-lg border bg-muted/30", isConversation ? "p-3" : "p-2")}
            >
              <div className={cn("flex-1 min-w-0", isConversation ? "grid gap-2 sm:grid-cols-2" : "space-y-2")}>
                <Select
                  value={rule.intent}
                  onValueChange={(v) => updateRule(i, { intent: v })}
                >
                  <SelectTrigger aria-label={`Reply type for rule ${i + 1}`} className={isConversation ? "min-w-0" : "h-7 text-xs"}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(LEAD_INTENT_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value} disabled={isConversation && value !== rule.intent && !availableIntents.includes(value)}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={rule.action}
                  onValueChange={(v) =>
                    updateRule(i, { action: v as AutopilotRule["action"] })
                  }
                >
                  <SelectTrigger aria-label={`Action for rule ${i + 1}`} className={isConversation ? "min-w-0" : "h-7 text-xs"}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {actionOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className={cn("text-muted-foreground leading-tight", isConversation ? "col-span-full text-xs" : "text-[10px]")}>
                  {actionOptions.find((o) => o.value === rule.action)?.hint}
                </p>
                {rule.action === "send_calendly" && (
                  <Input
                    placeholder="https://calendly.com/..."
                    value={rule.calendly_link || ""}
                    onChange={(e) => updateRule(i, { calendly_link: e.target.value })}
                    aria-label={`Calendly link for rule ${i + 1}`}
                    className={isConversation ? "col-span-full" : "h-7 text-xs"}
                  />
                )}
                {rule.action === "book_ghl_appointment" && (
                  <div className="col-span-full space-y-1">
                    {!ghlConnected ? (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400">
                        Connect LeadConnector in{" "}
                        <Link to="/settings" className="underline hover:text-amber-700 dark:hover:text-amber-300">
                          Settings → Integrations
                        </Link>{" "}
                        to use this action
                      </p>
                    ) : !ghlCalendars || ghlCalendars.length === 0 ? (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400">
                        No calendars found in your GHL location. Create a calendar in GoHighLevel first.
                      </p>
                    ) : (
                      <Select
                        value={rule.ghl_calendar_id || ""}
                        onValueChange={(v) => updateRule(i, { ghl_calendar_id: v })}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue placeholder="Select GHL Calendar..." />
                        </SelectTrigger>
                        <SelectContent>
                          {ghlCalendars.map((cal) => (
                            <SelectItem key={cal.calendar_id} value={cal.calendar_id}>
                              <div className="flex items-center gap-2">
                                <span>{cal.calendar_name}</span>
                                {cal.calendar_type && (
                                  <span className="text-[10px] text-muted-foreground">
                                    ({cal.calendar_type})
                                  </span>
                                )}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove reply rule ${i + 1}`}
                className={cn("shrink-0 text-muted-foreground hover:text-destructive", !isConversation && "h-7 w-7")}
                onClick={() => removeRule(i)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "escalation",
      label: isConversation ? "Handoff rules" : "Escalation Settings",
      icon: ShieldAlert,
      badge:
        (config.escalation_rules?.length || 0) > 0
          ? `${config.escalation_rules!.length} rule${config.escalation_rules!.length !== 1 ? "s" : ""}`
          : undefined,
      content: (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {isConversation ? (
              <p className="text-sm text-muted-foreground">Choose when a person should take over.</p>
            ) : <Label className="text-sm">Escalation Rules</Label>}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={isConversation ? undefined : "h-7 text-xs"}
              onClick={addEscalationRule}
            >
              <Plus className="h-3 w-3 mr-1" />
              {isConversation ? "Add handoff rule" : "Add Escalation Rule"}
            </Button>
          </div>

          {(!config.escalation_rules || config.escalation_rules.length === 0) && (
            <div className="flex flex-col items-center gap-2 py-6 text-center">
              <ShieldAlert className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-xs text-muted-foreground">
                No escalation rules. The agent will hand off only when max conversation turns is reached.
              </p>
            </div>
          )}

          {(config.escalation_rules || []).map((rule, i) => (
            <div
              key={i}
              className={cn("flex items-start gap-2 rounded-lg border bg-muted/30", isConversation ? "p-3" : "p-2")}
            >
              <div className="flex-1 min-w-0 space-y-2">
                <Select
                  value={rule.condition}
                  onValueChange={(value) => {
                    const condition = value as EscalationRule["condition"];
                    const update: Partial<EscalationRule> = { condition };
                    if (isConversation) {
                      update.threshold = condition === "low_confidence" ? 0.4 : undefined;
                    }
                    updateEscalationRule(i, update);
                  }}
                >
                  <SelectTrigger aria-label={`Condition for handoff rule ${i + 1}`} className={isConversation ? "min-w-0" : "h-7 text-xs"}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(escalationConditionLabels).map(([value, { label }]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <p className={cn("text-muted-foreground leading-tight", isConversation ? "text-xs" : "text-[10px]")}>
                  {escalationConditionLabels[rule.condition]?.description}
                </p>

                {rule.condition === "low_confidence" && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs text-muted-foreground">Threshold</Label>
                      <span className="text-xs font-mono text-muted-foreground">
                        {(rule.threshold ?? 0.4).toFixed(2)}
                      </span>
                    </div>
                    <Slider
                      min={0.3}
                      max={0.8}
                      step={0.05}
                      value={[rule.threshold ?? 0.4]}
                      onValueChange={([v]) => updateEscalationRule(i, { threshold: v })}
                    />
                  </div>
                )}

                {isConversation && rule.condition === "max_turns" && (
                  <div className="space-y-1">
                    <Label htmlFor={`${fieldId}-handoff-turns-${i}`}>Turns before handoff</Label>
                    <Input
                      id={`${fieldId}-handoff-turns-${i}`}
                      type="number"
                      min={1}
                      max={50}
                      value={rule.threshold ?? config.max_conversation_turns ?? 10}
                      onChange={(event) => updateEscalationRule(i, { threshold: Number(event.target.value) || undefined })}
                      className="w-24"
                    />
                  </div>
                )}

                {rule.condition === "custom_keyword" && (isConversation ? (
                  <HandoffKeywordsInput
                    keywords={rule.keywords ?? []}
                    onChange={(keywords) => updateEscalationRule(i, { keywords })}
                    ruleNumber={i + 1}
                  />
                ) : (
                  <Input
                    placeholder="cancel, refund, lawsuit (comma-separated)"
                    value={(rule.keywords || []).join(", ")}
                    onChange={(e) =>
                      updateEscalationRule(i, {
                        keywords: e.target.value
                          .split(",")
                          .map((k) => k.trim())
                          .filter(Boolean),
                      })
                    }
                    className="h-7 text-xs"
                  />
                ))}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove handoff rule ${i + 1}`}
                className={cn("shrink-0 text-muted-foreground hover:text-destructive", !isConversation && "h-7 w-7")}
                onClick={() => removeEscalationRule(i)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      ),
    },
  ];

  const conversationSectionOrder = ["agent_config", "intent_rules", "escalation", "limits"];
  const visibleSections = isConversation
    ? [...sections].sort((a, b) => conversationSectionOrder.indexOf(a.id) - conversationSectionOrder.indexOf(b.id))
    : sections;

  return (
    <div className={cn(isConversation ? "space-y-3" : "space-y-1", className)}>
      {visibleSections.map((section) => (
        <Collapsible
          key={section.id}
          open={openSections.has(section.id)}
          onOpenChange={() => toggleSection(section.id)}
          className={isConversation ? "rounded-xl border bg-card" : undefined}
        >
          <CollapsibleTrigger className={cn("flex items-center gap-3 w-full rounded-lg hover:bg-muted/50 transition-colors text-left", isConversation ? "px-4 py-3" : "px-3 py-2.5")}>
            <ChevronRight
              className={cn(
                "h-4 w-4 text-muted-foreground transition-transform",
                openSections.has(section.id) && "rotate-90"
              )}
            />
            <section.icon className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium flex-1">{section.label}</span>
            {section.badge && (
              <Badge
                variant="secondary"
                className="text-[10px] font-normal"
              >
                {section.badge}
              </Badge>
            )}
          </CollapsibleTrigger>
          <CollapsibleContent className={isConversation ? "px-4 pb-4 pt-2" : "px-3 pb-4 pt-2"}>
            {section.content}
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}
