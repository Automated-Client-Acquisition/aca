/**
 * Conversation Autopilot Module (Node.js port)
 *
 * Processes AI-driven automation rules for conversations based on intent
 * classification. Supports auto-reply, calendly sends, draft-for-approval,
 * smart snooze for OOO contacts, escalation, and conversation state tracking.
 *
 * Used by:
 *   - imap-poller worker (inline, on classified inbound)
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { parseOOOReturnDate } from './ooo-date-parser.js';
import { sanitizeAIOutput } from './sanitize.js';
import { DEFAULT_FAST_TEXT_MODEL } from './default-models.js';

// ============================================================================
// Types
// ============================================================================

export interface AutopilotConfig {
  enabled: boolean;
  rules: AutopilotRule[];
  require_approval: boolean;
  max_auto_replies: number;
  conversation_goal?: string;
  system_instructions?: string;
  use_knowledge_base?: boolean;
  knowledge_document_ids?: string[];
  use_tone_profile?: boolean;
  max_conversation_turns?: number;
  owner_user_id?: string;
  escalation_rules?: EscalationRule[];
  booking_timezone?: string;
  ghl_calendar_id?: string;
  /** Let the drafter offer 2 concrete call slots from `availability` (no calendar access). */
  propose_times?: boolean;
  /** Plain-text window the drafter may offer slots from, e.g. "Mon-Thu, 9-11am US Eastern". */
  availability?: string;
  /** Real person who closes. Drafts are signed with this name, with a one-line handover from the thread's sender. */
  closer_name?: string;
  /** Facts the drafter may state (price, terms). Anything not here it must not invent. */
  offer_facts?: string;
}

export interface AutopilotRule {
  intent: string;
  action: 'auto_reply' | 'send_calendly' | 'book_ghl_appointment' | 'auto_followup_after_return' | 'draft_for_approval' | 'escalate';
  message_template?: string;
  calendly_link?: string;
  confidence_threshold?: number;
}

export interface EscalationRule {
  condition: 'low_confidence' | 'hostile_sentiment' | 'explicit_request' | 'max_turns' | 'custom_keyword';
  threshold?: number;
  keywords?: string[];
}

export interface AutopilotConversationState {
  phase: 'greeting' | 'discovery' | 'qualification' | 'objection_handling' | 'closing' | 'post_meeting' | 'escalated';
  turn_count: number;
  last_autopilot_at: string;
  escalation_reason?: string;
  goal_progress?: string;
}

export interface ProcessAutopilotInput {
  conversationId: string;
  contactId: string;
  organizationId: string;
  intent: string;
  confidence: number;
  inboundMessageId: string;
  sequenceId?: string;
  campaignId?: string;
  leadMagnetCampaignId?: string;
  channel: string;
  mailboxId?: string;
  model?: string;
  messageContent?: string;
}

export interface ProcessAutopilotResult {
  action: string;
  queued: boolean;
  sent: boolean;
}

const DEFAULT_DRAFTER_MODEL = DEFAULT_FAST_TEXT_MODEL;
// Reasoning models (the org default qwen3.7-flash, grok) spend their thinking
// against max_tokens first, so a small cap returns empty content. Floor the
// budget and give the call room to think.
const DRAFTER_TIMEOUT_MS = 60_000;
const DRAFTER_MIN_MAX_TOKENS = 4000;

// ============================================================================
// Config Normalization
// ============================================================================

/**
 * Normalize a stored agent/autopilot config into a complete AutopilotConfig.
 *
 * Playbook-generated agent profiles persist { system_prompt, tone_traits,
 * escalation_triggers } rather than the AutopilotConfig the engine consumes
 * ({ enabled, rules[], conversation_goal, system_instructions, escalation_rules[] }).
 * Without `enabled`/`rules` the engine returns noAction. This bridges the schemas
 * (mirror of the edge _shared/conversation-autopilot.ts normalizeAgentConfig) and
 * synthesizes safe default rules (auto_reply honors require_approval → drafts).
 */
export function normalizeAgentConfig(raw: unknown): AutopilotConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;

  const config: AutopilotConfig = {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
    rules: Array.isArray(r.rules) ? (r.rules as AutopilotRule[]) : [],
    require_approval: typeof r.require_approval === 'boolean' ? r.require_approval : true,
    max_auto_replies: typeof r.max_auto_replies === 'number' ? r.max_auto_replies : 10,
    max_conversation_turns:
      typeof r.max_conversation_turns === 'number' ? r.max_conversation_turns : 10,
    conversation_goal:
      typeof r.conversation_goal === 'string' && r.conversation_goal ? r.conversation_goal : undefined,
    system_instructions:
      typeof r.system_instructions === 'string' && r.system_instructions
        ? r.system_instructions
        : (typeof r.system_prompt === 'string' && r.system_prompt ? r.system_prompt : undefined),
    use_knowledge_base: typeof r.use_knowledge_base === 'boolean' ? r.use_knowledge_base : undefined,
    knowledge_document_ids: Array.isArray(r.knowledge_document_ids)
      ? (r.knowledge_document_ids as string[])
      : undefined,
    use_tone_profile: typeof r.use_tone_profile === 'boolean' ? r.use_tone_profile : undefined,
    owner_user_id: typeof r.owner_user_id === 'string' ? r.owner_user_id : undefined,
    escalation_rules: Array.isArray(r.escalation_rules)
      ? (r.escalation_rules as EscalationRule[])
      : undefined,
    booking_timezone: typeof r.booking_timezone === 'string' ? r.booking_timezone : undefined,
    ghl_calendar_id: typeof r.ghl_calendar_id === 'string' ? r.ghl_calendar_id : undefined,
    propose_times: r.propose_times === true,
    availability: typeof r.availability === 'string' && r.availability ? r.availability : undefined,
    closer_name: typeof r.closer_name === 'string' && r.closer_name ? r.closer_name : undefined,
    offer_facts: typeof r.offer_facts === 'string' && r.offer_facts ? r.offer_facts : undefined,
  };

  if (
    (!config.escalation_rules || config.escalation_rules.length === 0) &&
    Array.isArray(r.escalation_triggers) &&
    r.escalation_triggers.length > 0
  ) {
    config.escalation_rules = [
      { condition: 'explicit_request' },
      { condition: 'max_turns' },
      { condition: 'custom_keyword', keywords: ['cancel', 'refund', 'lawsuit', 'legal', 'complaint'] },
    ];
  }

  const isProfiledAgent = !!(config.system_instructions || r.system_prompt || config.use_tone_profile);
  if (config.rules.length === 0 && isProfiledAgent) {
    config.rules = [
      { intent: 'interested', action: 'auto_reply' },
      { intent: 'neutral', action: 'auto_reply' },
      { intent: 'not_interested', action: 'auto_reply' },
      { intent: 'out_of_office', action: 'auto_followup_after_return' },
      { intent: 'meeting_booked', action: config.ghl_calendar_id ? 'book_ghl_appointment' : 'auto_reply' },
    ];
  }

  return config;
}

// ============================================================================
// Main Export
// ============================================================================

export async function processAutopilot(
  supabase: SupabaseClient,
  input: ProcessAutopilotInput,
  openRouterApiKey: string,
): Promise<ProcessAutopilotResult> {
  const noAction: ProcessAutopilotResult = { action: 'none', queued: false, sent: false };

  let config: AutopilotConfig | null = null;

  // Helper: load config from an agent profile (single source of truth when attached).
  const loadProfileConfig = async (profileId: string): Promise<AutopilotConfig | null> => {
    const { data: profile } = await supabase
      .from('ai_agent_profiles')
      .select('config')
      .eq('id', profileId)
      .eq('organization_id', input.organizationId)
      .single();
    return profile?.config ? normalizeAgentConfig(profile.config) : null;
  };

  if (input.sequenceId) {
    const { data: sequence } = await supabase
      .from('email_sequences')
      .select('autopilot_config, agent_profile_id')
      .eq('id', input.sequenceId)
      .eq('organization_id', input.organizationId)
      .single();
    if (sequence?.agent_profile_id) {
      config = await loadProfileConfig(sequence.agent_profile_id);
    }
    if (!config && sequence?.autopilot_config) {
      config = normalizeAgentConfig(sequence.autopilot_config);
      // Sequences default to autopilot_config = {} which normalizes to a config
      // with no rules: that is "no agent", not an agent that does nothing.
      if (!config.rules.length) config = null;
    }
    // No agent on this sequence: use the org's default agent, so a reply to any
    // sequence still gets handled. Without this, sequences created without an
    // agent left every positive reply sitting unanswered.
    if (!config) {
      const { data: defaultProfile } = await supabase
        .from('ai_agent_profiles')
        .select('id')
        .eq('organization_id', input.organizationId)
        .eq('is_default', true)
        .limit(1)
        .maybeSingle();
      if (defaultProfile?.id) config = await loadProfileConfig(defaultProfile.id);
    }
    if (!config) return noAction;
  } else if (input.campaignId) {
    const { data: campaign } = await supabase
      .from('linkedin_campaigns')
      .select('autopilot_config, agent_profile_id')
      .eq('id', input.campaignId)
      .eq('organization_id', input.organizationId)
      .single();
    if (campaign?.agent_profile_id) {
      config = await loadProfileConfig(campaign.agent_profile_id);
    }
    if (!config && campaign?.autopilot_config) {
      config = normalizeAgentConfig(campaign.autopilot_config);
    }
    if (!config) return noAction;
  } else {
    const { data: conversation } = await supabase
      .from('crm_conversations')
      .select('ai_enabled, metadata, agent_profile_id')
      .eq('id', input.conversationId)
      .eq('organization_id', input.organizationId)
      .single();
    if (!conversation?.ai_enabled) return noAction;
    if (conversation.agent_profile_id) {
      config = await loadProfileConfig(conversation.agent_profile_id);
    }
    if (!config) {
      const convConfig = (conversation.metadata as any)?.autopilot_config;
      if (convConfig) config = normalizeAgentConfig(convConfig);
    }
    if (!config?.enabled) return noAction;
  }

  if (!config || !config.enabled) return noAction;

  // Stop conditions: auto_reply and do_not_contact intents should not be processed
  if (input.intent === 'auto_reply') {
    console.log(`[Autopilot] Auto-reply detected for conversation ${input.conversationId} — stopping`);
    return noAction;
  }
  if (input.intent === 'do_not_contact') {
    console.log(`[Autopilot] Do-not-contact intent for conversation ${input.conversationId} — stopping`);
    await supabase
      .from('crm_contacts')
      .update({ status: 'do_not_contact' })
      .eq('id', input.contactId)
      .eq('organization_id', input.organizationId);
    return noAction;
  }

  // Find matching rule — fall back chain:
  // 1. Exact intent match
  // 2. If 'meeting_booked', try 'interested' (booking is a subset of interest)
  // 3. Fall back to 'neutral'
  const matchingRule = config.rules.find((r) => r.intent === input.intent)
    || (input.intent === 'meeting_booked' ? config.rules.find((r) => r.intent === 'interested') : undefined)
    || config.rules.find((r) => r.intent === 'neutral');
  if (!matchingRule) return noAction;

  // Check per-rule confidence threshold
  if (matchingRule.confidence_threshold != null && input.confidence < matchingRule.confidence_threshold) {
    console.log(
      `[Autopilot] Confidence ${input.confidence} below rule threshold ${matchingRule.confidence_threshold} for intent "${input.intent}" — skipping`,
    );
    return noAction;
  }

  // Check auto-reply limit — bypass if there's a pending GHL booking
  const { count } = await supabase
    .from('crm_messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', input.conversationId)
    .eq('sender_type', 'ai');
  const aiMsgCount = count || 0;
  let hasPendingBookingBypass = false;
  if (config.ghl_calendar_id && aiMsgCount >= config.max_auto_replies) {
    const { data: convCheck } = await supabase
      .from('crm_conversations')
      .select('metadata')
      .eq('id', input.conversationId)
      .single();
    hasPendingBookingBypass = !!convCheck?.metadata?.pending_ghl_booking;
    if (hasPendingBookingBypass) {
      console.log(`[Autopilot] Max auto-replies reached (${aiMsgCount}/${config.max_auto_replies}) but pending GHL booking — continuing`);
    }
  }
  if (aiMsgCount >= config.max_auto_replies && !hasPendingBookingBypass) return noAction;

  // Load conversation state
  let autopilotState: AutopilotConversationState | null = null;
  try {
    const { data: conv } = await supabase
      .from('crm_conversations')
      .select('autopilot_state')
      .eq('id', input.conversationId)
      .single();
    if (conv?.autopilot_state) {
      autopilotState = conv.autopilot_state as AutopilotConversationState;
    }
  } catch { /* non-fatal */ }

  // Already escalated — stop autopilot, user was already notified
  if (autopilotState?.phase === 'escalated') {
    console.log(`[Autopilot] Conversation ${input.conversationId} already escalated — skipping`);
    return noAction;
  }

  // Check escalation before dispatching — but skip for goal-completing actions
  // (booking, calendly). The contact is trying to schedule, which is the conversation
  // goal — don't escalate just because we hit max turns or low confidence.
  const isGoalCompletingAction = matchingRule.action === 'book_ghl_appointment' || matchingRule.action === 'send_calendly';
  if (shouldEscalate(config, input, autopilotState) && !isGoalCompletingAction) {
    const reason = buildEscalationReason(config, input, autopilotState);
    try {
      await updateConversationState(supabase, input.conversationId, autopilotState, 'escalated', reason);
    } catch { /* non-fatal */ }
    await queueForApproval(supabase, input, config, '', 'escalate', false, reason);
    return { action: 'escalate', queued: true, sent: false };
  } else if (shouldEscalate(config, input, autopilotState) && isGoalCompletingAction) {
    console.log(
      `[Autopilot] Escalation would trigger but skipping — goal-completing action "${matchingRule.action}" takes priority`,
    );
  }

  // Handle explicit escalate action
  if (matchingRule.action === 'escalate') {
    const ruleReason = `rule_match:${input.intent}`;
    try {
      await updateConversationState(supabase, input.conversationId, autopilotState, 'escalated', ruleReason);
    } catch { /* non-fatal */ }
    await queueForApproval(supabase, input, config, '', 'escalate', false, ruleReason);
    return { action: 'escalate', queued: true, sent: false };
  }

  let result: ProcessAutopilotResult;

  switch (matchingRule.action) {
    case 'auto_reply':
      result = await handleAutoReply(supabase, input, config, matchingRule, openRouterApiKey, autopilotState);
      break;
    case 'send_calendly':
      result = await handleSendCalendly(supabase, input, config, matchingRule, openRouterApiKey, autopilotState);
      break;
    case 'book_ghl_appointment':
      // GHL booking requires the Deno edge function — queue for approval so it gets picked up
      result = await handleDraftForApproval(supabase, input, config, openRouterApiKey, autopilotState);
      break;
    case 'auto_followup_after_return':
      result = await handleAutoFollowupAfterReturn(supabase, input);
      return result; // No state update for OOO snooze
    case 'draft_for_approval':
      result = await handleDraftForApproval(supabase, input, config, openRouterApiKey, autopilotState);
      break;
    default:
      return noAction;
  }

  // Update conversation state after action
  if (result.queued || result.sent) {
    try {
      await updateConversationState(supabase, input.conversationId, autopilotState);
    } catch { /* non-fatal */ }
  }

  return result;
}

// ============================================================================
// Escalation Logic
// ============================================================================

function shouldEscalate(
  config: AutopilotConfig,
  input: ProcessAutopilotInput,
  state: AutopilotConversationState | null,
): boolean {
  // Check max conversation turns
  if (config.max_conversation_turns && state) {
    if (state.turn_count >= config.max_conversation_turns) return true;
  }

  // Already escalated — handled by early return in processAutopilot
  if (state?.phase === 'escalated') return false;

  // Check escalation rules
  if (!config.escalation_rules?.length) return false;

  for (const rule of config.escalation_rules) {
    switch (rule.condition) {
      case 'low_confidence':
        if (input.confidence < (rule.threshold || 0.3)) return true;
        break;
      case 'hostile_sentiment':
        if (input.intent === 'do_not_contact') return true;
        break;
      case 'explicit_request':
        if (input.messageContent) {
          const explicitPattern = /\b(speak\s+(to|with)\s+(a\s+)?(human|person|manager|rep|representative|someone)|talk\s+to\s+(a\s+)?(human|person|manager|rep|representative|someone)|real\s+person|not\s+a\s+bot|stop\s+the\s+bot|human\s+please)\b/i;
          if (explicitPattern.test(input.messageContent)) return true;
        }
        break;
      case 'max_turns':
        if (state && rule.threshold && state.turn_count >= rule.threshold) return true;
        break;
      case 'custom_keyword':
        if (rule.keywords?.length && input.messageContent) {
          const lower = input.messageContent.toLowerCase();
          if (rule.keywords.some((kw) => lower.includes(kw.toLowerCase()))) return true;
        }
        break;
    }
  }

  return false;
}

function buildEscalationReason(
  config: AutopilotConfig,
  input: ProcessAutopilotInput,
  state: AutopilotConversationState | null,
): string {
  if (config.max_conversation_turns && state && state.turn_count >= config.max_conversation_turns) {
    return `max_turns_reached:${state.turn_count}`;
  }
  if (config.escalation_rules?.length) {
    for (const rule of config.escalation_rules) {
      if (rule.condition === 'low_confidence' && input.confidence < (rule.threshold || 0.3)) {
        return `low_confidence:${input.confidence}`;
      }
      if (rule.condition === 'hostile_sentiment' && input.intent === 'do_not_contact') {
        return `hostile_sentiment:${input.intent}`;
      }
      if (rule.condition === 'explicit_request' && input.messageContent) {
        const explicitPattern = /\b(speak\s+(to|with)\s+(a\s+)?(human|person|manager|rep|representative|someone)|talk\s+to\s+(a\s+)?(human|person|manager|rep|representative|someone)|real\s+person|not\s+a\s+bot|stop\s+the\s+bot|human\s+please)\b/i;
        if (explicitPattern.test(input.messageContent)) return `explicit_request:keyword_match`;
      }
      if (rule.condition === 'custom_keyword' && rule.keywords?.length && input.messageContent) {
        const lower = input.messageContent.toLowerCase();
        const matched = rule.keywords.find((kw) => lower.includes(kw.toLowerCase()));
        if (matched) return `custom_keyword:${matched}`;
      }
    }
  }
  return 'unknown';
}

// ============================================================================
// Conversation State Management
// ============================================================================

async function updateConversationState(
  supabase: SupabaseClient,
  conversationId: string,
  currentState: AutopilotConversationState | null,
  forcePhase?: AutopilotConversationState['phase'],
  escalationReason?: string,
): Promise<void> {
  const turnCount = (currentState?.turn_count || 0) + 1;
  const phase = forcePhase || inferPhase(currentState, turnCount);

  const newState: AutopilotConversationState = {
    phase,
    turn_count: turnCount,
    last_autopilot_at: new Date().toISOString(),
    escalation_reason: escalationReason || currentState?.escalation_reason,
    goal_progress: currentState?.goal_progress,
  };

  await supabase
    .from('crm_conversations')
    .update({ autopilot_state: newState })
    .eq('id', conversationId);
}

function inferPhase(
  currentState: AutopilotConversationState | null,
  turnCount: number,
): AutopilotConversationState['phase'] {
  if (!currentState) return 'greeting';
  if (currentState.phase === 'escalated') return 'escalated';
  if (currentState.phase === 'post_meeting') return 'post_meeting';

  // Simple phase progression based on turn count
  if (turnCount <= 1) return 'greeting';
  if (turnCount <= 3) return 'discovery';
  if (turnCount <= 5) return 'qualification';
  if (turnCount <= 8) return 'objection_handling';
  return 'closing';
}

// ============================================================================
// Action Handlers
// ============================================================================

async function handleAutoReply(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
  config: AutopilotConfig, rule: AutopilotRule, apiKey: string,
  state: AutopilotConversationState | null,
): Promise<ProcessAutopilotResult> {
  // Auto-escalate scheduling messages to calendly if configured
  if (input.messageContent) {
    const schedulingPattern = /\b(?:meet(?:ing)?|call|demo|catch up|hop on|schedule|calendar|book(?:ing)?|slot|available|availability|book\s+me\s+in|free\s+(?:at|on|this|next|tomorrow|today|monday|tuesday|wednesday|thursday|friday)|\d{1,2}\s*(?:am|pm|:\d{2}))\b/i;
    const isSchedulingIntent = input.intent === 'meeting_booked' || input.intent === 'interested';

    if (isSchedulingIntent || schedulingPattern.test(input.messageContent)) {
      const calendlyRule = config.rules.find((r: AutopilotRule) => r.action === 'send_calendly' && r.calendly_link);
      if (calendlyRule) {
        console.log('[Autopilot] Scheduling detected in auto_reply — redirecting to send_calendly');
        return handleSendCalendly(supabase, input, config, calendlyRule, apiKey, state);
      }
    }
  }

  const draft = rule.message_template || await generateAgentDraft(supabase, input, config, state, apiKey, input.model);
  if (!draft) return { action: 'auto_reply', queued: false, sent: false };
  if (await escalateIfFlagged(supabase, input, config, state, draft)) {
    return { action: 'escalate', queued: true, sent: false };
  }
  await queueForApproval(supabase, input, config, draft, 'auto_reply', !config.require_approval);
  return { action: 'auto_reply', queued: true, sent: false };
}

/**
 * The drafter answers "ESCALATE: <reason>" when the inbound isn't a prospect
 * buying (a "close file", an RFQ, someone pitching us, a question it has no
 * facts for). Route those to a human instead of drafting a reply.
 */
async function escalateIfFlagged(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
  config: AutopilotConfig, state: AutopilotConversationState | null, draft: string,
): Promise<boolean> {
  const m = draft.match(/^\s*ESCALATE\s*:?\s*(.*)$/is);
  if (!m) return false;
  const reason = `agent:${(m[1] || 'needs a human').trim().slice(0, 200)}`;
  try {
    await updateConversationState(supabase, input.conversationId, state, 'escalated', reason);
  } catch { /* non-fatal */ }
  await queueForApproval(supabase, input, config, '', 'escalate', false, reason);
  return true;
}

async function handleSendCalendly(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
  config: AutopilotConfig, rule: AutopilotRule, apiKey: string,
  state: AutopilotConversationState | null,
): Promise<ProcessAutopilotResult> {
  if (!rule.calendly_link) return { action: 'send_calendly', queued: false, sent: false };
  const draft = await generateCalendlyDraft(supabase, input, rule.calendly_link, apiKey, input.model);
  if (!draft) return { action: 'send_calendly', queued: false, sent: false };
  await queueForApproval(supabase, input, config, draft, 'send_calendly', !config.require_approval);
  return { action: 'send_calendly', queued: true, sent: false };
}

async function handleAutoFollowupAfterReturn(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
): Promise<ProcessAutopilotResult> {
  const { data: inboundMessage } = await supabase
    .from('crm_messages')
    .select('content')
    .eq('id', input.inboundMessageId)
    .single();
  const returnDate = parseOOOReturnDate(inboundMessage?.content || '');
  if (returnDate) {
    const { data: conv } = await supabase.from('crm_conversations').select('metadata').eq('id', input.conversationId).single();
    await supabase.from('crm_conversations').update({
      snoozed_until: returnDate.toISOString(),
      metadata: { ...((conv?.metadata as any) || {}), ooo_return_date: returnDate.toISOString(), ooo_detected_at: new Date().toISOString() },
    }).eq('id', input.conversationId);
  }
  return { action: 'auto_followup_after_return', queued: false, sent: false };
}

async function handleDraftForApproval(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
  config: AutopilotConfig, apiKey: string,
  state: AutopilotConversationState | null,
): Promise<ProcessAutopilotResult> {
  const draft = await generateAgentDraft(supabase, input, config, state, apiKey, input.model);
  if (!draft) return { action: 'draft_for_approval', queued: false, sent: false };
  if (await escalateIfFlagged(supabase, input, config, state, draft)) {
    return { action: 'escalate', queued: true, sent: false };
  }
  await queueForApproval(supabase, input, config, draft, 'draft_for_approval');
  return { action: 'draft_for_approval', queued: true, sent: false };
}

// ============================================================================
// LLM Draft Generation
// ============================================================================

async function generateAgentDraft(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
  config: AutopilotConfig, state: AutopilotConversationState | null,
  apiKey: string, model?: string,
): Promise<string | null> {
  // Fetch last 10 messages for context
  const { data: messages } = await supabase
    .from('crm_messages')
    .select('content, sender_type')
    .eq('conversation_id', input.conversationId)
    .order('created_at', { ascending: false })
    .limit(10);

  // Only the contact is "them": the AI agent's own replies (ai) and campaign sends
  // (automation) are our side too, same as _shared/ai-reply-drafter.ts formatThread.
  // Bodies are stored as raw HTML with the quoted thread underneath, so strip both;
  // a 300-char cut of the raw body used to drop the prospect's actual question.
  const turns: DraftTurn[] = (messages || [])
    .reverse()
    .map((m: any) => ({
      who: m.sender_type === 'contact' ? 'them' as const : 'us' as const,
      text: cleanMessageBody(m.content || '').slice(0, 1500),
    }))
    .filter((t) => t.text);

  const offTopic = await checkReplyMatchesOffer(apiKey, model, turns, config.offer_facts);
  if (offTopic) return offTopic;

  // Fetch full contact data
  const { data: contact } = await supabase
    .from('crm_contacts')
    .select('first_name, last_name, company, job_title, lead_score, tags, enrichment_data, company_website, company_id')
    .eq('id', input.contactId)
    .single();

  // The person whose name the thread went out under (cold-email persona).
  let threadSenderName = '';
  if (input.mailboxId) {
    const { data: mb } = await supabase
      .from('email_mailboxes')
      .select('first_name, display_name')
      .eq('id', input.mailboxId)
      .maybeSingle();
    threadSenderName = (mb?.first_name || mb?.display_name || '').trim().split(/\s+/)[0] || '';
  }

  // Their website, so the draft can name who we'd target instead of asking them.
  let websiteUrl: string = (contact as any)?.company_website || '';
  if (!websiteUrl && (contact as any)?.company_id) {
    const { data: co } = await supabase
      .from('crm_companies')
      .select('website_url, domain')
      .eq('id', (contact as any).company_id)
      .maybeSingle();
    websiteUrl = co?.website_url || co?.domain || '';
  }
  const websiteText = websiteUrl ? await fetchWebsiteText(websiteUrl) : '';

  const contactName = contact?.first_name || 'there';
  const contactLastName = contact?.last_name || '';
  const company = contact?.company || '';
  const jobTitle = contact?.job_title || '';
  const leadScore = contact?.lead_score;
  const tags = (contact?.tags as string[] | null) || [];
  const enrichmentData = contact?.enrichment_data as Record<string, any> | null;

  // Build contact context block
  let contactContext = `Contact: ${contactName}${contactLastName ? ` ${contactLastName}` : ''}`;
  if (jobTitle) contactContext += `\nTitle: ${jobTitle}`;
  if (company) contactContext += `\nCompany: ${company}`;
  if (leadScore != null) contactContext += `\nLead score: ${leadScore}`;
  if (tags.length) contactContext += `\nTags: ${tags.join(', ')}`;
  if (enrichmentData) {
    const bio = enrichmentData.bio || enrichmentData.headline || enrichmentData.summary;
    if (bio) contactContext += `\nBio: ${String(bio).slice(0, 200)}`;
  }

  // Optionally load knowledge base chunks
  let kbContext = '';
  if (config.use_knowledge_base && input.messageContent) {
    try {
      let query = supabase
        .from('knowledge_base_chunks')
        .select('content')
        .eq('organization_id', input.organizationId);

      // Filter to specific documents if configured
      if (config.knowledge_document_ids?.length) {
        query = query.in('document_id', config.knowledge_document_ids);
      }

      const { data: chunks } = await query
        .textSearch('content', input.messageContent.split(/\s+/).slice(0, 5).join(' & '), { type: 'plain' })
        .limit(3);
      if (chunks?.length) {
        kbContext = '\n\nKnowledge Base:\n' + chunks.map((c: any) => c.content.slice(0, 300)).join('\n---\n');
      }
    } catch { /* non-fatal — KB retrieval is optional */ }
  }

  // Optionally load tone profile
  let toneContext = '';
  if (config.use_tone_profile && config.owner_user_id) {
    try {
      const { data: toneProfile } = await supabase
        .from('inbox_user_tone_profiles')
        .select('tone_summary, writing_samples')
        .eq('user_id', config.owner_user_id)
        .single();
      if (toneProfile?.tone_summary) {
        toneContext = `\n\nTone Profile:\n${toneProfile.tone_summary}`;
      }
    } catch { /* non-fatal — tone profile is optional */ }
  }

  // Build conversation phase context
  let phaseContext = '';
  if (state) {
    phaseContext = `\n\nConversation Phase: ${state.phase} (turn ${state.turn_count})`;
    if (state.goal_progress) phaseContext += `\nGoal Progress: ${state.goal_progress}`;
  }

  const systemPrompt = buildAgentDraftPrompt({
    channel: input.channel, config, contactContext, phaseContext, toneContext, kbContext,
    websiteUrl, websiteText, threadSenderName, turns, today: new Date(),
  });

  return callLLM(apiKey, systemPrompt, 'Draft the reply.', model, 600);
}

export interface DraftTurn { who: 'us' | 'them'; text: string }

/** Their last message and the message of ours it answers. */
export function lastExchange(turns: DraftTurn[]): { ours: string; theirs: string } {
  const i = turns.map((t) => t.who).lastIndexOf('them');
  if (i < 0) return { ours: '', theirs: '' };
  const ours = [...turns.slice(0, i)].reverse().find((t) => t.who === 'us')?.text || '';
  return { ours, theirs: turns[i].text };
}

export function buildReplyCheckPrompt(ours: string, theirs: string, offerFacts: string): string {
  return `A prospect replied to our cold email. Decide what their reply says yes to or asks for, reading it together with our message it answers. A short "sure", "yes", "ok", "go ahead" or "send it" accepts whatever our message offered.

OUR MESSAGE:
"""${ours || '(none)'}"""

THEIR REPLY:
"""${theirs}"""

THE OFFER OUR REPLY AGENT CAN DELIVER:
"""${offerFacts}"""

Answer with JSON only: {"they_want": "<what they said yes to or asked for, in a few words>", "case": "A" | "B" | "C"}
A = they accepted or asked for something our message offered that is not the offer above (for example a rebuilt website, an audit, a video, a sample, a document, a link).
B = not interest in the offer above: stop or close the file, a request for a quote or proposal from us, pitching or fundraising, a forwarded document with no question, or a question the offer above doesn't answer.
C = they are interested in, or asking about, the offer above.`;
}

/**
 * Before drafting, settle what the prospect said yes to. The org default agent
 * answers every sequence without its own agent, so it sees replies to offers it
 * can't deliver ("Want me to send the rebuilt site?" "sure."). Folded into the
 * long drafting prompt, a flash model with reasoning off ignored that 5/5 and
 * pitched the agent's own offer with two call slots; this short check doesn't.
 * Returns an "ESCALATE: ..." line for cases A and B, or null to draft.
 */
async function checkReplyMatchesOffer(
  apiKey: string, model: string | undefined, turns: DraftTurn[], offerFacts: string | undefined,
): Promise<string | null> {
  const { ours, theirs } = lastExchange(turns);
  if (!theirs || !offerFacts) return null;
  const raw = await callLLM(apiKey, buildReplyCheckPrompt(ours, theirs, offerFacts), 'JSON only.', model, 200, 0);
  if (!raw) return null; // the drafter's own case rules still apply
  const m = raw.match(/\{[\s\S]*\}/);
  try {
    const v = JSON.parse(m ? m[0] : raw) as { they_want?: string; case?: string };
    const want = (v.they_want || '').trim().replace(/[.\s]+$/, '');
    if (v.case === 'A') return `ESCALATE: They said yes to ${want || 'something we offered'}, which the reply agent can't send. Send it to them.`;
    if (v.case === 'B') return `ESCALATE: ${want || 'Reply is not about the offer'}`;
  } catch {
    console.warn(`[Autopilot] Reply check returned non-JSON: ${raw.slice(0, 120)}`);
  }
  return null;
}

export interface AgentDraftPromptInput {
  channel: string;
  config: AutopilotConfig;
  contactContext: string;
  phaseContext: string;
  toneContext: string;
  kbContext: string;
  websiteUrl: string;
  websiteText: string;
  threadSenderName: string;
  /** Oldest first, bodies already cleaned. */
  turns: DraftTurn[];
  today: Date;
}

/**
 * The drafter's system prompt. Pure, so it can be tested against a real thread.
 *
 * The prospect's reply only means something next to the message it answers:
 * "sure" to "Want me to send the rebuilt site?" asks for the site. The prompt
 * makes the model settle what they said yes to before anything else, and to
 * escalate when that isn't the agent's offer. The org default agent answers
 * every sequence without its own agent, so it sees threads for offers it can't
 * deliver; before this, its pitch-and-two-slots rules won on every such reply.
 */
export function buildAgentDraftPrompt(p: AgentDraftPromptInput): string {
  const { config, contactContext, phaseContext, toneContext, kbContext, websiteUrl, websiteText, threadSenderName, turns, today } = p;

  const { ours: lastOurs, theirs: lastTheirs } = lastExchange(turns);
  const thread = turns.map((t) => `${t.who}: ${t.text}`).join('\n\n');

  let prompt = `You draft the next reply, on our side, in a cold outreach ${p.channel} thread.

THE CONVERSATION (oldest first; "us" is our side, "them" is the prospect):
${thread}`;

  if (lastTheirs) {
    prompt += `\n\nTheir reply:\n"""${lastTheirs}"""`;
    if (lastOurs) prompt += `\n\nIt answers our message:\n"""${lastOurs}"""`;
  }

  prompt += `\n\nWHAT WE CAN OFFER (the only thing you can deliver or talk about):\n${config.offer_facts || '(not given)'}`;

  prompt += `\n\nSTEP 1. Work out what their reply says yes to or asks for. Read it together with the message it answers: a short "sure", "yes", "ok", "go ahead" or "send it" accepts whatever that message offered.

STEP 2. Decide which case this is:
A. They accepted or asked for something our messages offered that is not the offer above (for example a rebuilt website or page, an audit or breakdown, a video, a sample, a document, a link). You don't have it and must not pitch something else instead. Reply with exactly "ESCALATE: They said yes to <what they accepted>. Send it to them." and nothing else.
B. Their reply is not interest in the offer above: they ask to stop or close the file, ask us for a quote or proposal, pitch us or fundraise, forward a document with no question, or ask something the facts above don't answer. Reply with exactly "ESCALATE: <one-line reason>" and nothing else.
C. They are interested in, or asking about, the offer above. Draft the reply following everything below.`;

  // Everything below applies to case C only.
  if (config.conversation_goal) prompt += `\n\nGOAL (case C): ${config.conversation_goal}`;
  if (config.system_instructions) prompt += `\n\nAGENT INSTRUCTIONS (case C):\n${config.system_instructions}`;
  prompt += `\n\n${contactContext}`;
  prompt += phaseContext;
  prompt += toneContext;
  prompt += kbContext;
  if (websiteText) {
    prompt += `\n\nTheir website (${websiteUrl}), for working out who their buyers are:\n${websiteText}`;
  }
  if (config.closer_name) {
    prompt += `\n\nSign the reply as ${config.closer_name}.`;
    if (threadSenderName && threadSenderName.toLowerCase() !== config.closer_name.toLowerCase()) {
      prompt += ` The thread so far went out under the name ${threadSenderName}; in your first reply in this thread, add one short line: "I'm ${config.closer_name}, I run the team ${threadSenderName} works with." Do not repeat it if the thread already has a reply from ${config.closer_name}.`;
    }
  }

  const todayLabel = today.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const nextDaysLabel = Array.from({ length: 7 }, (_, i) => new Date(today.getTime() + (i + 1) * 86_400_000))
    .map((d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }))
    .join(', ');

  const schedulingRule = config.propose_times && config.availability
    ? `5. To move to a call, offer exactly 2 concrete slots. Allowed window: ${config.availability}. Today is ${todayLabel}. The next days are: ${nextDaysLabel}. Pick the 2 earliest days from that list that fall inside the window (never a day outside it), give the time with its timezone, and say you'll send the invite to their address. Never claim a time is confirmed or booked; you are offering, they choose.`
    : `5. NEVER agree to specific meeting times, propose time slots, confirm availability, or promise to send calendar invites. You do NOT have calendar access. If the contact wants to schedule, say you'd love to find a time and that you'll have someone follow up with booking details shortly.`;

  prompt += `\n\nRULES FOR A CASE C DRAFT:
1. Start with "Hi <their first name>,". Reply to their last message, carry on from what we already said, and answer every question in it
2. Keep it short: 3 to 6 plain sentences, no bullet points, no subject line
3. Be direct and human, no hype, no em dashes
4. Do not fabricate facts or make commitments beyond the facts given above
${schedulingRule}
6. If their website is given, say in one sentence who you'd target for them, phrased as a yes/no check ("From your site, we'd go after X. Right?"). Never send them a questionnaire.
7. Return ONLY the reply text, no JSON, no explanation`;

  return prompt;
}

/** Strip HTML and the quoted thread from a stored email body. */
function stripHtml(raw: string): string {
  return raw
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#?[a-z0-9]+;/gi, ' ');
}

export function cleanMessageBody(raw: string): string {
  let t = stripHtml(raw);
  const cutMarkers = [
    /\n\s*On .{3,120}wrote:/i,
    /\bOn (Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? .{3,100}wrote:/i,
    /\bOn \d{1,2} [A-Z][a-z]+ \d{4}.{0,60}wrote:/,
    /-{3,}\s*Original Message\s*-{3,}/i,
    /\n\s*From:\s.+\n\s*(Sent|Date):/i,
    /\bFrom: .{3,80} Sent: /i,
    /\n\s*>/,
    /\bOn [^\n]{0,40}\d[^\n]{0,100}?\bwrote:/,
    /\bSent (from|via) my (iPhone|iPad|Android|phone)/i,
    /\bGet Outlook for (iOS|Android)/i,
  ];
  for (const re of cutMarkers) {
    const m = t.match(re);
    if (m && m.index !== undefined && m.index > 0) t = t.slice(0, m.index);
  }
  return t.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

/** Visible text of a homepage, capped, or '' on any failure. */
async function fetchWebsiteText(url: string): Promise<string> {
  const href = /^https?:\/\//i.test(url) ? url : `https://${url.replace(/^\/+/, '')}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_000);
  try {
    const res = await fetch(href, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ReplyAgent/1.0)' },
    });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('html')) return '';
    const html = (await res.text()).slice(0, 300_000);
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
    const desc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)/i)?.[1] || '';
    const body = stripHtml(html.replace(/<(nav|footer|noscript|svg)[\s\S]*?<\/\1>/gi, ' '));
    return `${title.trim()}\n${desc.trim()}\n${body}`.replace(/\s+/g, ' ').slice(0, 2500);
  } catch {
    return '';
  } finally {
    clearTimeout(timeout);
  }
}

async function generateCalendlyDraft(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
  calendlyLink: string, apiKey: string, model?: string,
): Promise<string | null> {
  const { data: messages } = await supabase
    .from('crm_messages')
    .select('content, sender_type')
    .eq('conversation_id', input.conversationId)
    .order('created_at', { ascending: false })
    .limit(3);

  const thread = (messages || [])
    .reverse()
    // Only the contact is "them" (see the agent draft thread above)
    .map((m: any) => `${m.sender_type === 'contact' ? 'them' : 'you'}: ${(m.content || '').slice(0, 200)}`)
    .join('\n');

  const { data: contact } = await supabase
    .from('crm_contacts')
    .select('first_name')
    .eq('id', input.contactId)
    .single();

  const systemPrompt = `Draft a brief reply that naturally invites the contact to book a meeting.

Contact: ${contact?.first_name || 'there'}
Calendly link: ${calendlyLink}

Recent conversation:
${thread}

RULES:
1. Naturally reference the scheduling link
2. Keep it to 2-3 sentences
3. Be warm and professional
4. Return ONLY the reply text`;

  return callLLM(apiKey, systemPrompt, 'Draft the calendly message.', model);
}

async function callLLM(
  apiKey: string, systemPrompt: string, userPrompt: string,
  model?: string, maxTokens?: number, temperature = 0.7,
): Promise<string | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DRAFTER_TIMEOUT_MS);
  try {
    const post = (withReasoningOff: boolean) => fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || DEFAULT_DRAFTER_MODEL,
        messages: [{ role: 'system', content: systemPrompt }, { role: 'user', content: userPrompt }],
        temperature,
        max_tokens: Math.max(maxTokens || 300, DRAFTER_MIN_MAX_TOKENS),
        // A short email reply needs no thinking pass. With reasoning on, the org
        // default (qwen3.7-flash) spent the whole budget thinking and returned
        // nothing (finish_reason=length), even at effort "low".
        ...(withReasoningOff && { reasoning: { enabled: false } }),
      }),
      signal: controller.signal,
    });
    let response = await post(true);
    // Models that can't turn reasoning off reject the param: retry without it.
    if (response.status === 400) response = await post(false);
    if (!response.ok) {
      console.error(`[Autopilot] Drafter HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
      return null;
    }
    const data = await response.json();
    const raw = data.choices?.[0]?.message?.content?.trim();
    if (!raw) console.error(`[Autopilot] Drafter returned empty content (finish_reason=${data.choices?.[0]?.finish_reason})`);
    return raw ? sanitizeAIOutput(raw) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// ============================================================================
// Queue Helper
// ============================================================================

async function queueForApproval(
  supabase: SupabaseClient, input: ProcessAutopilotInput,
  config: AutopilotConfig | null, draft: string, action: string,
  autoSend: boolean = false, escalationReason?: string,
): Promise<void> {
  const { error } = await supabase.from('inbox_autopilot_queue').insert({
    organization_id: input.organizationId,
    conversation_id: input.conversationId,
    contact_id: input.contactId,
    draft_message: draft,
    trigger_intent: input.intent,
    trigger_message_id: input.inboundMessageId,
    owner_user_id: config?.owner_user_id || null,
    status: 'pending',
    metadata: {
      action, channel: input.channel, auto_send: autoSend,
      sequence_id: input.sequenceId || null,
      campaign_id: input.campaignId || null,
      lead_magnet_campaign_id: input.leadMagnetCampaignId || null,
      mailbox_id: input.mailboxId || null,
      confidence: input.confidence,
      ...(action === 'escalate' && { escalated: true, escalation_reason: escalationReason }),
    },
  });
  if (error) {
    console.error('[Autopilot] Failed to queue draft:', error.message);
    throw new Error(`Failed to queue draft: ${error.message}`);
  }
}
