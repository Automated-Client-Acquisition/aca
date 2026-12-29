/**
 * Reply Classifier Module (shared)
 *
 * AI-powered classification of inbound email replies from sales sequences.
 * Uses fast regex pre-filters for auto-reply/unsubscribe detection,
 * then falls back to LLM (OpenRouter gpt-4o-mini) for nuanced intent.
 *
 * Flow:
 *   1. detectAutoReply() regex → auto_reply (no LLM)
 *   2. Unsubscribe keyword regex → unsubscribe (no LLM)
 *   3. Out-of-office keyword regex → out_of_office (no LLM)
 *   4. LLM classification via OpenRouter
 */

import { detectAutoReply } from './reply-processing.ts';
import { DEFAULT_FAST_TEXT_MODEL } from './default-models.ts';

// ============================================================================
// Types
// ============================================================================

export type LeadIntent =
  | 'interested'
  | 'not_interested'
  | 'out_of_office'
  | 'auto_reply'
  | 'meeting_booked'
  | 'do_not_contact'
  | 'neutral'
  | 'unsubscribe';

export interface ClassificationInput {
  from_email: string;
  subject: string;
  body_text: string;
  original_outbound_subject?: string;
  thread_context?: string;
}

export interface ClassificationResult {
  intent: LeadIntent;
  confidence: number;
  reasoning: string;
  needs_human_review: boolean;
}

// ============================================================================
// Constants
// ============================================================================

const DEFAULT_CLASSIFIER_MODEL = DEFAULT_FAST_TEXT_MODEL;
const CLASSIFIER_TIMEOUT_MS = 12_000;

// Unsubscribe detection is handled by the LLM only.
// Regex matching "unsubscribe" in the full body caused false positives
// when the word appeared in newsletter footers, forwarded emails, or
// quoted HTML (e.g. "unsubscribe from this mailing list").
// The LLM can distinguish "unsubscribe me" (lead's intent) from
// incidental footer text, so we let it handle all unsubscribe classification.

const OOO_PATTERNS = [
  /out of (?:the )?office/i,
  /out-of-office/i,
  /on (?:vacation|leave|holiday|PTO)/i,
  /i(?:'m| am) (?:currently )?(?:away|out|off)/i,
  /will be (?:back|returning) (?:on|in)/i,
  /away from (?:my )?(?:email|desk|computer)/i,
  /limited access to email/i,
  /currently unavailable/i,
];

// Only truly unambiguous interest signals — the LLM handles typos/creative text.
// These are a fast-path safety net, not the primary classifier.
const INTERESTED_PATTERNS = [
  /\bi'?m\s+int(?:e)?rested\b/i,                    // "I'm interested", "im intrested"
  /\blet'?s\s+(?:chat|talk|connect|meet|do it)\b/i,  // "let's chat", "lets talk"
  /\bsounds?\s+(?:good|great|awesome|perfect)\b/i,   // "sounds good", "sound great"
  /\bbook\s+(?:a\s+)?(?:time|slot|meeting|call|demo)\b/i,  // "book a call"
  /\bbook\s+me\s+in\b/i,                                 // "book me in" (general interest)
  /\byes\s*[,!.]?\s*(?:please|let'?s|that\s+works|i'?d\s+love)\b/i,  // "yes please", "yes, let's"
  /\bwhen\s+(?:are\s+you|can\s+(?:we|you))\b.*\b(?:free|available|meet)\b/i, // "when are you free"
  /\bsend\s+(?:me|over)\b.*\b(?:info|details|pricing)\b/i,  // "send me info"
  /\bi'?d\s+love\s+to\b/i,                           // "I'd love to"
  /\blooking\s+forward\b/i,                           // "looking forward to it"
];

// Scheduling/meeting confirmation patterns — these indicate a specific time has been
// proposed or confirmed. Classified as "meeting_booked" with high confidence.
const MEETING_BOOKED_PATTERNS = [
  /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm|AM|PM)?\s*(?:works?|is\s+(?:good|great|fine|perfect))\b/i,  // "Monday 3PM works", "Tuesday at 2pm is good"
  /\b\d{1,2}(?::\d{2})?\s*(?:am|pm|AM|PM)\s+(?:works?|is\s+(?:good|great|fine|perfect)|sounds?\s+(?:good|great|perfect))\b/i,  // "3pm works", "2:30 PM sounds good"
  /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm|AM|PM)?\s*(?:CET|CEST|EST|PST|CST|MST|GMT|UTC|ET|PT|CT|MT|IST|BST|AEST)\b/i,  // "Monday 3PM CET"
  /\b(?:that|this)\s+(?:time|slot)\s+(?:works?|is\s+(?:good|great|fine|perfect))\b/i,  // "that time works", "this slot is perfect"
  /\b(?:confirm|confirmed|confirming)\s+(?:the\s+)?(?:meeting|call|appointment|slot|time|demo)\b/i,  // "confirming the meeting"
  /\b(?:see|talk\s+to)\s+you\s+(?:on\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|then|there)\b/i,  // "see you Monday", "talk to you then"
  /\b(?:lock|locked)\s+(?:it\s+)?in\b/i,             // "lock it in", "locked in"
  /\b(?:i(?:'m|\s+am)\s+)?(?:available|free)\s+(?:at|on)\s+(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+(?:at\s+)?)?\d{1,2}/i,  // "I'm available at 3", "free on Monday at 2"
  /\bcan\s+(?:we\s+)?do\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i,  // "can we do Monday", "can do 3pm"
  /\b\d{1,2}(?::\d{2})?\s*(?:am|pm|AM|PM)?\s+(?:my\s+time|your\s+time|(?:paris|london|new\s+york|la|sf)\s+time)\b/i,  // "3PM Paris time", "2pm my time"
  /\bbook\s+me\s+in\s+for\s+\d{1,2}/i,                   // "book me in for 3PM", "book me in for 10"
];

// Automated marketing drips, newsletters, and common phishing/spam lures that
// are NOT genuine human replies to our outreach. Classified as `auto_reply` so
// autopilot never drafts a sales pitch to a newsletter or phishing email.
const UNSOLICITED_OR_MARKETING_PATTERNS = [
  /if you no longer wish to receive these emails/i,
  /you(?:'re| are) receiving this email because/i,
  /(?:manage|update) your (?:email|subscription) preferences/i,
  /\bpdf\s+passcode\s*[:\-]/i,
  /kindly\s+review\s+the\s+project\s+documentation\s+provided\s+and\s+submit\s+a\s+formal\s+quotation/i,
];

const SYSTEM_PROMPT = `You classify email replies from sales outreach sequences.
Given the reply email and optionally the original outbound subject, classify the intent.

Categories:
- interested: Asks questions, requests info/demo/call, positive engagement, wants to learn more (without attaching a major unresolved business-model or approval condition)
- meeting_booked: Confirms meeting/call time, accepts calendar invite, agrees to schedule
- not_interested: Clearly declines the offer, says it is irrelevant, or says they do not want to proceed at this time
- out_of_office: Away/vacation/leave notices (temporary)
- auto_reply: Automated responses, ticketing systems, delivery receipts, marketing newsletters/drips from the recipient's own CRM (e.g. "If you no longer wish to receive these emails you may unsubscribe"), or unrelated spam/phishing/unsolicited RFP blasts (e.g. "PDF PASSCODE", "submit a formal quotation") that are clearly NOT responding to our outreach
- do_not_contact: Hostile, threatens legal action, demands removal, aggressive tone
- unsubscribe: The lead themselves is explicitly asking to be removed from YOUR outreach or mailing list
- neutral: Unclear intent, simple acknowledgments, forwarding/handoff notices, asks who you are, or expresses conditional willingness while an approval, partnership/commission model, or compatibility requirement is unresolved

CRITICAL: The word "unsubscribe" often appears in email footers, forwarded newsletters, or quoted HTML (e.g. "unsubscribe from this mailing list"). This does NOT mean the lead wants to unsubscribe from your outreach. If the entire email is a marketing drip or newsletter FROM them (not a reply to our outreach), classify as "auto_reply". Only classify as "unsubscribe" when the lead's own message clearly requests removal. Ignore footer/boilerplate text.

If conversation thread context is provided, use it to understand the reply's intent relative to the ongoing discussion. For example, a short reply like "sounds good" after discussing a meeting time is "meeting_booked", not just "interested".

Classify the lead's overall stance toward the offer, not the literal answer to the last question. A short "No" or "Not yet" that answers a logistics question mid-conversation (e.g. "do you have a calendar link?", "is Tuesday ok?") is NOT a decline when the lead has already agreed or engaged — classify it as "interested". Only use "not_interested" when the lead turns down the offer itself.

A condition is not a rejection — and not unconditional interest. "I would give it a try, but both my firm and broker-dealer need to approve the advertising first" is "neutral". Similarly, a handoff with a business-model condition like "I added Yogesh, we work on partnership or collaboration format, if you are open to that connect with him" is "neutral" (unresolved compatibility requirement), NOT "interested". Treat regulatory, technical, budget, partnership/rev-share, or internal approval requirements the same way when the lead hasn't committed to our offer as pitched. An explicit decline such as "We can't use this service, so we'll pass" is "not_interested". A concrete next step toward our actual offer such as "Please send the details so I can submit them for approval" or "Send the video" is "interested".

IMPORTANT: Return ONLY valid JSON. No markdown, no code blocks.
Return JSON: { "intent": "...", "confidence": 0.0-1.0, "reasoning": "1 sentence" }`;

// ============================================================================
// Conversation helpers (shared by every reply ingest path)
// ============================================================================

function stripHtmlForContext(html: string): string {
  return String(html || '')
    // Drop quoted history ("On <date> X wrote:" and Outlook's reply header) so
    // each message contributes only its own words.
    .replace(/<div[^>]*id="?(?:divRplyFwdMsg|appendonsend|mail-editor-reference-message-container)"?[\s\S]*$/i, '')
    .replace(/<blockquote[\s\S]*$/i, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/\n\s*On .{5,200}wrote:[\s\S]*$/i, '')
    .replace(/\n\s*From: [\s\S]*$/i, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/**
 * Build a "You:/Them:" transcript of the messages that came before
 * `beforeMessageId` in the conversation, oldest first. A bare "No" can only be
 * read correctly against the question it answers, so classifiers need the
 * actual back-and-forth, not just the first cold email.
 */
export async function buildConversationThreadContext(
  supabase: any,
  conversationId: string,
  beforeMessageId?: string | null,
  limit = 8,
): Promise<string> {
  try {
    let before: string | null = null;
    if (beforeMessageId) {
      const { data: msg } = await supabase
        .from('crm_messages')
        .select('created_at')
        .eq('id', beforeMessageId)
        .maybeSingle();
      before = msg?.created_at ?? null;
    }

    let q = supabase
      .from('crm_messages')
      .select('id, content, direction')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (before) q = q.lt('created_at', before);
    const { data: msgs } = await q;
    if (!msgs?.length) return '';

    return msgs
      .filter((m: any) => m.id !== beforeMessageId)
      .reverse()
      .map((m: any) => {
        const who = m.direction === 'inbound' ? 'Them' : 'You';
        return `${who}: ${stripHtmlForContext(m.content).slice(0, 500)}`;
      })
      .filter((line: string) => line.length > 6)
      .join('\n\n');
  } catch (err) {
    console.warn('[Reply Classifier] thread context fetch failed (non-fatal):', err);
    return '';
  }
}

/**
 * Set the conversation's lead_intent from this message's classification ONLY
 * if no newer inbound message exists. Replies are polled and classified
 * concurrently, so without this guard an older reply finishing last overwrites
 * the intent of the latest one. Returns true when the conversation was updated.
 */
export async function setConversationIntentIfLatest(
  supabase: any,
  conversationId: string,
  messageId: string | null | undefined,
  intent: LeadIntent,
): Promise<boolean> {
  if (messageId) {
    const { data: msg } = await supabase
      .from('crm_messages')
      .select('created_at')
      .eq('id', messageId)
      .maybeSingle();
    if (msg?.created_at) {
      const { data: newer } = await supabase
        .from('crm_messages')
        .select('id')
        .eq('conversation_id', conversationId)
        .eq('direction', 'inbound')
        .gt('created_at', msg.created_at)
        .limit(1);
      if (newer?.length) return false;
    }
  }
  await supabase.from('crm_conversations').update({ lead_intent: intent }).eq('id', conversationId);
  return true;
}

// ============================================================================
// Main Classifier
// ============================================================================

/**
 * Classify an inbound email reply. Uses regex pre-filters for common
 * patterns, then falls back to LLM for nuanced classification.
 */
export async function classifyReply(
  input: ClassificationInput,
  openRouterApiKey: string,
  model?: string,
): Promise<ClassificationResult> {
  const fullText = `${input.subject} ${input.body_text}`;

  // ---- Fast path 1: Out-of-office (checked BEFORE auto-reply) ----
  // OOO is more specific and actionable than generic auto_reply.
  // Many OOO emails also match auto-reply patterns (e.g. "Automatic reply"
  // in subject + "out of the office" in body), so OOO must win.
  for (const pattern of OOO_PATTERNS) {
    if (pattern.test(fullText)) {
      return {
        intent: 'out_of_office',
        confidence: 0.95,
        reasoning: 'Matched out-of-office keyword pattern',
        needs_human_review: false,
      };
    }
  }

  // ---- Fast path 2: Auto-reply (existing 36-pattern regex) ----
  if (detectAutoReply(input.subject, input.body_text)) {
    return {
      intent: 'auto_reply',
      confidence: 1.0,
      reasoning: 'Matched auto-reply pattern',
      needs_human_review: false,
    };
  }

  // ---- Fast path 3: Unsolicited marketing drips / spam / phishing ----
  for (const pattern of UNSOLICITED_OR_MARKETING_PATTERNS) {
    if (pattern.test(fullText)) {
      return {
        intent: 'auto_reply',
        confidence: 0.95,
        reasoning: 'Matched automated marketing drip or unsolicited spam/phishing pattern',
        needs_human_review: false,
      };
    }
  }

  // Use the full LLM context when a response mentions an approval or business-model condition.
  const hasConditionOrCaveat = /\b(?:approv(?:al|als|e[ds]?)|sign[ -]?off|compliance review|security review|partnership|collaboration|commission|rev[- ]?share)\b/i.test(fullText);
  if (!hasConditionOrCaveat) {
    // ---- Fast path 4: Meeting booked / scheduling confirmation ----
    for (const pattern of MEETING_BOOKED_PATTERNS) {
      if (pattern.test(fullText)) {
        return {
          intent: 'meeting_booked',
          confidence: 0.90,
          reasoning: 'Matched scheduling confirmation pattern',
          needs_human_review: false,
        };
      }
    }

    // ---- Fast path 5: Interested signals (booking, positive engagement) ----
    for (const pattern of INTERESTED_PATTERNS) {
      if (pattern.test(fullText)) {
        return {
          intent: 'interested',
          confidence: 0.85,
          reasoning: 'Matched interest/booking keyword pattern',
          needs_human_review: false,
        };
      }
    }
  }

  // ---- LLM classification ----
  return classifyWithLLM(input, openRouterApiKey, model);
}

// ============================================================================
// LLM Classification
// ============================================================================

async function classifyWithLLM(
  input: ClassificationInput,
  openRouterApiKey: string,
  model?: string,
): Promise<ClassificationResult> {
  const threadBlock = input.thread_context
    ? `\nRecent conversation context (for understanding intent in context):\n${input.thread_context}\n`
    : '';

  const userPrompt = `Reply email:
From: ${input.from_email}
Subject: ${input.subject || '(no subject)'}
Body:
${input.body_text.slice(0, 1500)}
${threadBlock}
${input.original_outbound_subject ? `Original outbound subject: ${input.original_outbound_subject}` : ''}

Classify this reply.`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CLASSIFIER_TIMEOUT_MS);

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: model || DEFAULT_CLASSIFIER_MODEL,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.2,
        max_tokens: 200,
        reasoning: { enabled: false },
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenRouter error ${response.status}: ${errorText}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      throw new Error('Empty response from LLM');
    }

    let parsed: any;
    try {
      parsed = JSON.parse(content);
    } catch {
      console.error('[Reply Classifier] Failed to parse LLM JSON response:', content.slice(0, 200));
      return {
        intent: 'neutral',
        confidence: 0.3,
        reasoning: 'Failed to parse classification response',
        needs_human_review: true,
      };
    }

    const validIntents: LeadIntent[] = [
      'interested', 'not_interested', 'out_of_office', 'auto_reply',
      'meeting_booked', 'do_not_contact', 'neutral', 'unsubscribe',
    ];

    if (!validIntents.includes(parsed.intent)) {
      console.warn(`[Reply Classifier] LLM returned invalid intent "${parsed.intent}", falling back to "neutral"`);
    }
    const intent: LeadIntent = validIntents.includes(parsed.intent)
      ? parsed.intent
      : 'neutral';
    const confidence = Math.max(0, Math.min(1, Number(parsed.confidence) || 0.5));

    return {
      intent,
      confidence,
      reasoning: parsed.reasoning || 'No reasoning provided',
      needs_human_review: confidence < 0.6,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      console.error('[Reply Classifier] Timeout after', CLASSIFIER_TIMEOUT_MS, 'ms');
      return {
        intent: 'neutral',
        confidence: 0.3,
        reasoning: 'Classification timed out',
        needs_human_review: true,
      };
    }
    console.error('[Reply Classifier] Error:', error);
    return {
      intent: 'neutral',
      confidence: 0.3,
      reasoning: `Classification failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      needs_human_review: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}
