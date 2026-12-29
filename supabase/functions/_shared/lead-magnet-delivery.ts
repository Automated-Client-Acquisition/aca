// ============================================================================
// Comment-to-DM delivery: the engine behind two workflow steps.
//
// A workflow with the "When someone comments on a post with a keyword" trigger owns a comment
// watcher (unipile_campaigns row). unipile-poll-comments only captures: one unipile_leads row
// per keyword comment, which lands in the watcher's Data Table and starts the workflow
// (20261204140000_comment_keyword_workflows.sql). The workflow's steps then call:
//   replyToLeadComment  "Reply to the comment" (LinkedIn): the resource link, "sent to your DMs",
//                       or "connect and DM me the keyword"
//   sendLeadDm          "Send DM": queues the DM (unipile-process-dm-queue applies the sender's
//                       limits), optionally hands replies to an AI agent; on LinkedIn, someone not
//                       connected yet waits (awaiting_connection), and unipile-check-pending-connections
//                       sends it when they connect.
// Both are idempotent per lead: a re-run never replies or DMs twice.
// ============================================================================
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.81.1";
import { decryptApiKey, normalizeDsnUrl } from './unipile-client.ts';
import { generateInitialAiMessage, buildChatbotSystemPrompt } from './icp-scorer.ts';
import { buildLeadDmMessage, buildLeadMagnetLink } from './lead-magnet-link.ts';
import { isOllamaModel } from './llm-client.ts';
import { DEFAULT_FAST_TEXT_MODEL, chatbotModel } from './default-models.ts';
import { UnipileV2Client } from './unipile/v2-client.ts';
import { v2ApiKeyForAccount } from './unipile/v2-accounts.ts';
import { replyToLinkedInComment } from './unipile/linkedin-comments-v2.ts';
import { getProfile } from './unipile/linkedin-v2.ts';
import { hasSameSenderFirstDegreeEvidence } from './lead-magnet-linkedin-recovery.ts';

// deno-lint-ignore no-explicit-any
type Account = Record<string, any> & { id: string; status: string; unipile_account_id: string; api_version?: string | null; access_token_encrypted: string | null; dsn_url: string | null; provider?: string };

export interface Campaign {
  id: string;
  organization_id: string;
  trigger_keywords: string;
  dm_template: string;
  dm_delay_seconds: number;
  user_cooldown_hours: number;
  webhook_url: string | null;
  is_active: boolean;
  status: string;
  require_connection_for_linkedin: boolean;
  auto_send_on_connection: boolean;
  comment_reply_templates: string[] | null;
  comment_link_mode: 'gated' | 'direct';
  lead_magnet_url: string | null;
  landing_page_url?: string | null;
  // ICP scoring
  icp_id: string | null;
  icp_threshold: number;
  // AI chatbot
  ai_chatbot_enabled: boolean;
  ai_chatbot_instructions: string | null;
  ai_chatbot_brand_voice_id: string | null;
  ai_chatbot_model: string | null;
  ai_chatbot_max_turns: number;
  ai_chatbot_handoff_keywords: string[] | null;
  agent_profile_id?: string | null;
  // Joined relations
  account: {
    id: string;
    access_token_encrypted: string | null;
    dsn_url: string | null;
    status: string;
    unipile_account_id: string;
    api_version?: string | null;
    metadata?: unknown;
  };
  icp?: {
    id: string;
    name: string;
    description: string | null;
    pain_points: string[] | null;
    desires: string[] | null;
    objections: string[] | null;
    language_style: string | null;
    tags: string[] | null;
  } | null;
  brand_voice?: {
    id: string;
    tone: string | null;
    personality: string | null;
    writing_examples: string[] | null;
  } | null;
}


/**
 * Check if a LinkedIn user is in our actual LinkedIn connections.
 * Connections live in crm_contacts/crm_contact_identities since the
 * 2026-01-16 "merge network to contacts" migration — is_linkedin_connection
 * distinguishes an actual 1st-degree connection from a contact that merely
 * exists in the CRM for some other reason.
 */
export async function checkLinkedInConnection(
  supabase: SupabaseClient,
  organizationId: string,
  linkedInUserId: string
): Promise<boolean> {
  const { data: identity } = await supabase
    .from('crm_contact_identities')
    .select('contact_id, crm_contacts!inner(is_linkedin_connection)')
    .eq('organization_id', organizationId)
    .eq('channel', 'linkedin')
    .eq('platform_user_id', linkedInUserId)
    .maybeSingle();

  if (!identity) return false;
  const contact = identity.crm_contacts as unknown as { is_linkedin_connection?: boolean } | null;
  if (contact?.is_linkedin_connection === true) return true;

  // Fallback before burning Unipile's 100/day getProfile quota: if we already have a
  // LinkedIn DM thread with this contact in CRM, they are already reachable/connected.
  const { data: conv } = await supabase
    .from('crm_conversations')
    .select('id')
    .eq('organization_id', organizationId)
    .eq('contact_id', identity.contact_id)
    .eq('channel', 'linkedin')
    .limit(1)
    .maybeSingle();

  return !!conv;
}

/**
 * Get a random comment reply template (fallback when AI is not available).
 * Supports placeholders: {name}, {full_name}, {keyword}.
 */
function getRandomCommentReply(templates: string[] | null, commenterName: string, matchedKeyword: string): string {
  const defaultTemplates = [
    'Hey {name}! We\'re not connected so I can\'t DM you. Send me a DM with "{keyword}" and I\'ll get it to you!',
    'Hi {name}! Can\'t DM you since we\'re not connected. Just DM me "{keyword}" and I\'ll reply there!',
    '{name}, shoot me a DM with "{keyword}" and I\'ll send it over! We\'re not connected so I can\'t reach you directly.',
    'Hey {name}! DM me the word "{keyword}" and I\'ll get that to you right away!',
    '{name} just DM me "{keyword}" and I\'ll share it with you. Can\'t send it here since we\'re not connected!',
  ];

  const templatesArray = templates && templates.length > 0 ? templates : defaultTemplates;
  const template = templatesArray[Math.floor(Math.random() * templatesArray.length)];
  const firstName = commenterName.split(' ')[0] || 'there';

  return template
    .replace(/\{name\}/gi, firstName)
    .replace(/\{full_name\}/gi, commenterName)
    .replace(/\{keyword\}/gi, matchedKeyword);
}

/**
 * Generate a unique AI comment reply telling the user to DM the keyword.
 * Each reply is different so the post doesn't look robotic when multiple people comment.
 */
async function generateAiCommentReply(
  commenterName: string,
  commentText: string,
  matchedKeyword: string,
  openRouterKey: string,
  supabaseUrl: string,
  brandVoice?: { tone: string | null; personality: string | null } | null,
  aiModel?: string | null,
): Promise<{ reply: string; success: boolean }> {
  try {
    const firstName = commenterName.split(' ')[0] || 'there';
    const voiceGuidance = brandVoice?.tone
      ? `Match this tone: ${brandVoice.tone}. ${brandVoice.personality || ''}`
      : 'Be warm, casual, and conversational, like a real person replying on LinkedIn.';

    const prompt = `You are replying to a LinkedIn comment on your post. The commenter wants a resource you offered but you are NOT connected with them, so you can't DM them directly.

Commenter name: ${firstName}
Their comment: "${commentText}"
The keyword they should DM you: "${matchedKeyword}"

${voiceGuidance}

Write a SHORT reply (1-2 sentences max, under 200 characters) that:
- Tells them to DM YOU the keyword "${matchedKeyword}" so you can send it
- Briefly mentions you can't DM them because you're not connected
- Feels human and unique, NOT generic or templated
- Does NOT include any links or URLs
- Does NOT use hashtags or emojis excessively (1 emoji max)
- NEVER use em dashes. Use commas, periods, or "so" / "but" instead
- Vary your sentence structure. Don't always start with "Hey {name}". Mix it up: start with an acknowledgment of their comment, a thank you, the action they need to take, or their name in different positions

Reply ONLY with the comment text, nothing else.`;

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': supabaseUrl,
      },
      body: JSON.stringify({
        model: aiModel ? chatbotModel(aiModel) : DEFAULT_FAST_TEXT_MODEL,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 150,
        temperature: 0.9,
      }),
    });

    if (!response.ok) {
      console.warn(`[Lead magnet] AI comment reply failed (${response.status})`);
      return { reply: '', success: false };
    }

    const data = await response.json();
    const reply = (data.choices?.[0]?.message?.content || '').trim();

    if (!reply || reply.length > 300) {
      return { reply: '', success: false };
    }

    return { reply, success: true };
  } catch (err) {
    console.warn(`[Lead magnet] AI comment reply error:`, err);
    return { reply: '', success: false };
  }
}

/**
 * Reply to a comment telling the user to DM the keyword.
 * Uses AI to generate unique replies; falls back to templates if AI unavailable.
 */
async function replyToCommentAskingToConnect(
  send: CommentReplySender,
  templates: string[] | null,
  commenterName: string,
  commenterId: string | null,
  matchedKeyword: string,
  commentText?: string,
  openRouterKey?: string | null,
  supabaseUrl?: string,
  brandVoice?: { tone: string | null; personality: string | null } | null,
  aiModel?: string | null,
): Promise<{ success: boolean; replyText?: string; error?: string }> {
  try {
    let replyText: string;

    // Try AI-generated reply first (unique per commenter)
    if (openRouterKey && supabaseUrl && commentText) {
      const aiResult = await generateAiCommentReply(
        commenterName, commentText, matchedKeyword, openRouterKey, supabaseUrl, brandVoice, aiModel
      );
      if (aiResult.success) {
        replyText = aiResult.reply;
        console.log(`[Lead magnet] AI-generated comment reply for ${commenterName}`);
      } else {
        replyText = getRandomCommentReply(templates, commenterName, matchedKeyword);
        console.log(`[Lead magnet] AI failed, using template reply for ${commenterName}`);
      }
    } else {
      replyText = getRandomCommentReply(templates, commenterName, matchedKeyword);
    }

    const posted = await send(replyText, commenterName, commenterId);
    console.log(`[Lead magnet] Replied to the comment (ask to connect)`);
    return { success: true, replyText: posted };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Lead magnet] Error replying to comment: ${errorMessage}`);
    return { success: false, error: errorMessage };
  }
}

/**
 * Reply to a comment from someone who is ALREADY connected (gated mode).
 * Never claims "we're not connected" — confirms the DM is on its way instead.
 */
async function replyToCommentConfirmSent(
  send: CommentReplySender,
  commenterName: string,
  commenterId: string | null,
  openRouterKey?: string | null,
  supabaseUrl?: string,
  brandVoice?: { tone: string | null; personality: string | null } | null,
  aiModel?: string | null,
): Promise<{ success: boolean; replyText?: string; error?: string }> {
  try {
    const firstName = commenterName.split(' ')[0] || 'there';
    let replyText: string | null = null;

    if (openRouterKey && supabaseUrl) {
      try {
        const voiceGuidance = brandVoice?.tone
          ? `Match this tone: ${brandVoice.tone}. ${brandVoice.personality || ''}`
          : 'Be warm, casual, and conversational, like a real person replying on LinkedIn.';
        const prompt = `You are replying to a LinkedIn comment on your post. The commenter asked for a resource and you are already connected with them, and will send the resource via DM. Do not claim a DM has already been sent.

Commenter name: ${firstName}

${voiceGuidance}

Write a SHORT reply (1 sentence, under 150 characters) that:
- Thanks them and says you’ll send the resource by DM
- Feels human and unique, NOT generic or templated
- Does NOT use hashtags or emojis excessively (1 emoji max)
- NEVER use em dashes. Use commas, periods, or "so" / "but" instead

Reply ONLY with the comment text, nothing else.`;

        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${openRouterKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': supabaseUrl,
          },
          body: JSON.stringify({
            model: aiModel ? chatbotModel(aiModel) : DEFAULT_FAST_TEXT_MODEL,
            messages: [{ role: 'user', content: prompt }],
            max_tokens: 100,
            temperature: 0.9,
          }),
        });

        if (response.ok) {
          const data = await response.json();
          const aiReply = (data.choices?.[0]?.message?.content || '').trim();
          if (aiReply && aiReply.length <= 300) {
            replyText = aiReply;
          }
        }
      } catch (_) { /* fall through to template */ }
    }

    if (!replyText) {
      replyText = `Thanks, ${firstName}! I’ll send it over by DM.`;
    }

    const posted = await send(replyText, commenterName, commenterId);
    console.log(`[Lead magnet] Replied to the comment (confirm sent)`);
    return { success: true, replyText: posted };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Lead magnet] Error replying (confirm-sent) to comment: ${errorMessage}`);
    return { success: false, error: errorMessage };
  }
}

/**
 * Reply to a comment with the resource link directly (no connection required).
 * Uses AI to generate a natural reply that includes the link.
 * Falls back to templates if AI is unavailable.
 */
async function replyToCommentWithResource(
  send: CommentReplySender,
  commenterName: string,
  commenterId: string | null,
  commentText: string,
  leadId: string,
  campaign: {
    lead_magnet_url: string | null;
    landing_page_url?: string | null;
    comment_link_mode: 'gated' | 'direct';
    brand_voice?: { tone: string | null; personality: string | null } | null;
    ai_chatbot_model?: string | null;
  },
  supabaseUrl: string,
  openRouterKey?: string | null,
): Promise<{ success: boolean; replyText?: string; error?: string }> {
  try {
    // Build the resource URL based on link mode
    let resourceUrl: string | null = null;
    if (campaign.comment_link_mode === 'direct' && campaign.lead_magnet_url) {
      resourceUrl = campaign.lead_magnet_url;
    } else if (campaign.lead_magnet_url) {
      // Gated mode: route through email capture page
      resourceUrl = buildLeadMagnetLink(leadId, supabaseUrl, campaign.landing_page_url);
    }

    if (!resourceUrl) {
      return { success: false, error: 'No lead_magnet_url configured for direct delivery' };
    }

    let replyText: string;
    const firstName = commenterName.split(' ')[0] || 'there';

    // Try AI-generated reply first
    if (openRouterKey) {
      const voiceGuidance = campaign.brand_voice?.tone
        ? `Match this tone: ${campaign.brand_voice.tone}. ${campaign.brand_voice.personality || ''}`
        : 'Be warm, casual, and conversational, like a real person replying on LinkedIn.';

      const prompt = `You are replying to a LinkedIn comment on your post. The commenter wants a resource you offered. You're sharing it directly in the comment.

Commenter name: ${firstName}
Their comment: "${commentText}"
Resource link: ${resourceUrl}

${voiceGuidance}

Write a SHORT reply (1-2 sentences max, under 280 characters) that:
- Acknowledges them naturally
- Includes the resource link naturally in your reply
- Feels human and unique, NOT generic or templated
- Does NOT use hashtags or emojis excessively (1 emoji max)
- The link MUST appear exactly as provided, do NOT modify or shorten it
- NEVER use em dashes. Use commas, periods, or "so" / "but" instead
- Vary your sentence structure. Don't always start with "Hey {name}"

Reply ONLY with the comment text, nothing else.`;

      try {
        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${openRouterKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': supabaseUrl,
          },
          body: JSON.stringify({
            model: campaign.ai_chatbot_model ? chatbotModel(campaign.ai_chatbot_model) : DEFAULT_FAST_TEXT_MODEL,
            messages: [{ role: 'user', content: prompt }],
            max_tokens: 200,
            temperature: 0.9,
          }),
        });

        if (response.ok) {
          const data = await response.json();
          const aiReply = (data.choices?.[0]?.message?.content || '').trim();
          if (aiReply && aiReply.length <= 500 && aiReply.includes(resourceUrl)) {
            replyText = aiReply;
            console.log(`[Lead magnet] AI-generated resource reply for ${commenterName}`);
          } else {
            // AI reply missing or doesn't contain the URL — use template
            replyText = `Hey ${firstName}! Here you go: ${resourceUrl}`;
            console.log(`[Lead magnet] AI reply missing URL, using template for ${commenterName}`);
          }
        } else {
          replyText = `Hey ${firstName}! Here you go: ${resourceUrl}`;
          console.warn(`[Lead magnet] AI resource reply failed (${response.status}), using template`);
        }
      } catch (aiErr) {
        replyText = `Hey ${firstName}! Here you go: ${resourceUrl}`;
        console.warn(`[Lead magnet] AI resource reply error, using template:`, aiErr);
      }
    } else {
      replyText = `Hey ${firstName}! Here you go: ${resourceUrl}`;
    }

    const posted = await send(replyText, commenterName, commenterId);
    console.log(`[Lead magnet] Replied to the comment with the resource`);
    return { success: true, replyText: posted };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Lead magnet] Error replying with resource: ${errorMessage}`);
    return { success: false, error: errorMessage };
  }
}

/**
 * Posts a public reply under the commenter's keyword comment and returns the text as posted.
 * Throws on failure (the reply helpers turn that into { success: false }).
 */
export type CommentReplySender = (text: string, commenterName: string, commenterId: string | null) => Promise<string>;

/** v1 REST, threaded, with an @mention when the commenter id is a member URN (ACo/ADo). */
function v1CommentReplySender(dsnUrl: string, apiKey: string, accountId: string, postId: string, commentId: string, pageId?: string | null): CommentReplySender {
  return async (replyText, commenterName, commenterId) => {
    // Numeric-only ids are company pages; Unipile's mentions API rejects them with 422.
    const mentions: { name: string; profile_id: string }[] = [];
    let textWithMention = replyText;
    if (commenterId && /^AC[a-zA-Z0-9_-]+$/.test(commenterId)) {
      mentions.push({ name: commenterName.split(' ')[0] || commenterName, profile_id: commenterId });
      textWithMention = `{{0}} ${replyText}`; // {{0}} is the first mentions entry
    }
    const body: Record<string, unknown> = { account_id: accountId, text: textWithMention, comment_id: commentId };
    if (mentions.length > 0) body.mentions = mentions;
    if (pageId) body.as_organization = pageId;
    const response = await fetch(`${dsnUrl}/api/v1/posts/${encodeURIComponent(postId)}/comments`, {
      method: 'POST',
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Comment reply API ${response.status}: ${errorText.substring(0, 300)}`);
    }
    return textWithMention;
  };
}

/** Unipile v2: threaded reply as the member, plain text (v2 has no mentions array). */
function v2CommentReplySender(client: UnipileV2Client, accountId: string, postId: string, commentId: string, pageId?: string | null): CommentReplySender {
  return async (replyText) => {
    const res = await replyToLinkedInComment(client, accountId, postId, commentId, replyText, pageId);
    if (!res.success) throw new Error(`Comment reply API ${res.error}`);
    return replyText;
  };
}

/**
 * Queue a DM for a lead
 */
export async function queueDmForLead(
  supabase: SupabaseClient,
  lead: { id: string; campaign_id: string; commenter_id: string },
  campaign: Campaign,
  commenterName: string,
  matchedKeyword: string,
  supabaseUrl: string,
  accountId?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const dmDelaySeconds = campaign.dm_delay_seconds || 30;
    const scheduledFor = new Date(Date.now() + dmDelaySeconds * 1000).toISOString();

    const dmMessage = buildLeadDmMessage({
      template: campaign.dm_template,
      commenterName,
      matchedKeyword,
      leadId: lead.id,
      leadMagnetUrl: campaign.lead_magnet_url,
      landingPageUrl: campaign.landing_page_url,
      supabaseUrl,
    });

    const { error: queueError } = await supabase
      .from('unipile_message_queue')
      .insert({
        campaign_id: campaign.id,
        lead_id: lead.id,
        account_id: accountId || campaign.account.id,
        organization_id: campaign.organization_id,
        recipient_platform_id: lead.commenter_id,
        recipient_name: commenterName,
        message_text: dmMessage,
        scheduled_for: scheduledFor,
        status: 'pending',
      });

    if (queueError) {
      console.error(`[Lead magnet] Failed to queue DM: ${queueError.message}`);
      return { success: false, error: queueError.message };
    }

    return { success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return { success: false, error: errorMessage };
  }
}

/**
 * Initiate an AI chatbot conversation for a qualifying lead.
 * Generates the initial AI message, queues it, and creates
 * an ai_chatbot_conversations record.
 */
export async function initiateAiChatbot(
  supabase: SupabaseClient,
  lead: { id: string; campaign_id: string; commenter_id: string },
  campaign: Campaign,
  commenterName: string,
  commenterHeadline: string | null,
  commentText: string,
  supabaseUrl: string,
  accountId?: string,
  /** When provided, skip AI generation — use this pre-built message as the opening DM
   *  and seed the conversation history with it. Useful when the template DM (with lead magnet link)
   *  should be sent first, with AI handling follow-up replies only. */
  prebuiltMessage?: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    let initialMessage: string;
    let inputTokens = 0;
    let outputTokens = 0;

    if (prebuiltMessage) {
      // Template DM already queued by caller — just use it for conversation seeding
      initialMessage = prebuiltMessage;
    } else {
      // Get OpenRouter API key
      const { data: apiKeyData } = await supabase
        .from('api_keys')
        .select('key_encrypted')
        .eq('organization_id', campaign.organization_id)
        .eq('provider', 'openrouter')
        .single();

      const chatbotModelIsOllama = isOllamaModel(campaign.ai_chatbot_model as string | undefined);
      if (!apiKeyData && !chatbotModelIsOllama) {
        return { success: false, error: 'No OpenRouter API key configured' };
      }

      const encKey = Deno.env.get('ENCRYPTION_KEY')!;
      const openRouterKey = apiKeyData ? await decryptApiKey(apiKeyData.key_encrypted, encKey) : '';

      // Fetch ICP score from lead (already scored earlier in the pipeline)
      const { data: leadData } = await supabase
        .from('unipile_leads')
        .select('icp_score, icp_score_reasoning')
        .eq('id', lead.id)
        .single();

      const icpScore = leadData?.icp_score ?? 50;
      const icpReasoning = leadData?.icp_score_reasoning ?? 'No ICP scoring performed';

      // Generate initial AI message
      const aiModel = chatbotModel(campaign.ai_chatbot_model);
      const result = await generateInitialAiMessage(
        {
          commenterName,
          commenterHeadline,
          commentText,
          icpScore,
          icpReasoning,
          chatbotInstructions: campaign.ai_chatbot_instructions || 'Be helpful and guide the conversation.',
          brandVoice: campaign.brand_voice || null,
        },
        openRouterKey,
        aiModel,
        supabaseUrl,
        { supabase, organizationId: campaign.organization_id },
      );
      initialMessage = result.message;
      inputTokens = result.inputTokens;
      outputTokens = result.outputTokens;

      // Queue the AI-generated message
      const dmDelaySeconds = campaign.dm_delay_seconds || 30;
      const scheduledFor = new Date(Date.now() + dmDelaySeconds * 1000).toISOString();

      const { error: queueError } = await supabase
        .from('unipile_message_queue')
        .insert({
          campaign_id: campaign.id,
          lead_id: lead.id,
          account_id: accountId || campaign.account.id,
          organization_id: campaign.organization_id,
          recipient_platform_id: lead.commenter_id,
          recipient_name: commenterName,
          message_text: initialMessage,
          scheduled_for: scheduledFor,
          status: 'pending',
        });

      if (queueError) {
        return { success: false, error: `Failed to queue AI message: ${queueError.message}` };
      }
    }

    // Fetch ICP score for chatbot context
    const { data: leadData } = await supabase
      .from('unipile_leads')
      .select('icp_score, icp_score_reasoning')
      .eq('id', lead.id)
      .single();

    const icpScore = leadData?.icp_score ?? 50;
    const icpReasoning = leadData?.icp_score_reasoning ?? 'No ICP scoring performed';

    // Build chatbot system prompt
    const systemPrompt = buildChatbotSystemPrompt({
      commenterName,
      commenterHeadline,
      commentText,
      icpScore,
      icpReasoning,
      chatbotInstructions: campaign.ai_chatbot_instructions || 'Be helpful and guide the conversation.',
      brandVoice: campaign.brand_voice || null,
    });

    // Create ai_chatbot_conversations record
    const leadContext = {
      commenterName,
      commenterHeadline,
      commentText,
      icpScore,
      icpReasoning,
    };

    const conversationHistory = [
      { role: 'assistant', content: initialMessage, timestamp: new Date().toISOString() },
    ];

    const { error: convError } = await supabase
      .from('ai_chatbot_conversations')
      .insert({
        organization_id: campaign.organization_id,
        campaign_id: campaign.id,
        lead_id: lead.id,
        status: 'active',
        turn_count: 1,
        max_turns: campaign.ai_chatbot_max_turns || 10,
        system_prompt: systemPrompt,
        conversation_history: conversationHistory,
        lead_context: leadContext,
        total_input_tokens: inputTokens,
        total_output_tokens: outputTokens,
        last_ai_response_at: new Date().toISOString(),
      });

    if (convError) {
      console.error(`[Lead magnet] Failed to create AI conversation record: ${convError.message}`);
      // Message is already queued, so we still count this as partial success
    }

    // Update lead status to ai_chatting
    await supabase.from('unipile_leads').update({
      status: 'ai_chatting',
      ai_conversation_active: true,
      ai_conversation_turn_count: 1,
    }).eq('id', lead.id);

    // ================================================================
    // Activate AI agent on CRM conversation (inbox autopilot path)
    // ================================================================
    if (campaign.agent_profile_id) {
      try {
        // The account the lead commented on decides the inbox channel.
        const { data: leadAccount } = await supabase
          .from('unipile_accounts').select('provider').eq('id', accountId || campaign.account?.id || '').maybeSingle();
        const leadChannel = leadAccount?.provider === 'INSTAGRAM' ? 'instagram' : 'linkedin';
        // 1. Find or create CRM contact for this lead
        let crmContactId: string | null = null;

        const { data: existingIdentity } = await supabase
          .from('crm_contact_identities')
          .select('contact_id')
          .eq('organization_id', campaign.organization_id)
          .eq('platform_user_id', lead.commenter_id)
          .eq('channel', leadChannel)
          .maybeSingle();

        if (existingIdentity) {
          crmContactId = existingIdentity.contact_id;
        } else {
          // Create CRM contact + identity
          const { data: newContact } = await supabase
            .from('crm_contacts')
            .insert({
              organization_id: campaign.organization_id,
              display_name: commenterName,
              first_name: commenterName.split(' ')[0] || commenterName,
              last_name: commenterName.split(' ').slice(1).join(' ') || null,
              source: leadChannel,
              status: 'active',
            })
            .select('id')
            .single();

          if (newContact) {
            crmContactId = newContact.id;
            await supabase.from('crm_contact_identities').insert({
              organization_id: campaign.organization_id,
              contact_id: newContact.id,
              channel: leadChannel,
              platform_user_id: lead.commenter_id,
              platform_username: commenterName,
            });
          }
        }

        if (crmContactId) {
          // 2. Get or create CRM conversation
          const { data: crmConversationId } = await supabase.rpc('get_or_create_conversation', {
            p_org_id: campaign.organization_id,
            p_contact_id: crmContactId,
            p_channel: leadChannel,
            p_channel_account_id: accountId || campaign.account?.id || null,
            p_external_conversation_id: null,
            p_external_participant_id: lead.commenter_id,
            p_mailbox_id: null,
          });

          if (crmConversationId) {
            // 3. Activate AI on the conversation
            await supabase.from('crm_conversations').update({
              ai_enabled: true,
              agent_profile_id: campaign.agent_profile_id,
              metadata: {
                lead_magnet_campaign_id: campaign.id,
                lead_id: lead.id,
              },
            }).eq('id', crmConversationId);

            // 4. Backfill CRM references on the lead
            await supabase.from('unipile_leads').update({
              crm_contact_id: crmContactId,
              crm_conversation_id: crmConversationId,
            }).eq('id', lead.id);

            // 5. Log the outbound DM as a CRM message so autopilot has conversation context
            // Use 'queued' status — the DM is in unipile_message_queue but not yet delivered.
            // process-dm-queue will update to 'sent' after successful Unipile API delivery.
            await supabase.from('crm_messages').insert({
              organization_id: campaign.organization_id,
              conversation_id: crmConversationId,
              contact_id: crmContactId,
              direction: 'outbound',
              sender_type: 'ai',
              content: initialMessage,
              content_type: 'text',
              status: 'queued',
              ai_generated: !prebuiltMessage, // template DMs are not AI-generated
              metadata: { source: 'lead_magnet', campaign_id: campaign.id },
            });

            console.log(`[Lead magnet] AI activated on CRM conversation ${crmConversationId} with agent profile ${campaign.agent_profile_id}`);
          }
        }
      } catch (crmErr) {
        // Non-critical — the chatbot record is already created
        console.error(`[Lead magnet] CRM AI activation error (non-fatal):`, crmErr);
      }
    }

    console.log(`[Lead magnet] AI chatbot initiated for lead ${lead.id} — ${prebuiltMessage ? 'template DM + AI follow-up' : 'AI-generated opening'}`);
    return { success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[Lead magnet] AI chatbot initiation error: ${errorMessage}`);
    return { success: false, error: errorMessage };
  }
}

// ---------------------------------------------------------------------------
// Steps

export type StepOutcome = { done: boolean; skipped?: boolean; status: string; detail: string };

export interface ReplyConfig {
  /** link: the resource in the reply. point_to_dm: "sent to your DMs" when connected, else "connect and DM me the keyword". */
  mode?: 'link' | 'point_to_dm';
  /** direct: the raw link. email_gate: through the email capture page. */
  link_type?: 'direct' | 'email_gate';
  link_url?: string | null;
}

export interface DmConfig {
  message?: string | null;
  /** LinkedIn: if they're not connected, wait until they are (otherwise skip). */
  wait_for_connection?: boolean;
  ai_enabled?: boolean;
  agent_profile_id?: string | null;
  /** The resource link; {link} in the message (or appended when the message has none). */
  link_url?: string | null;
}

const LEAD_SELECT = `*,
  campaign:unipile_campaigns(*, account:unipile_accounts(*), icp:library_icps(*), brand_voice:library_brand_voices(*)),
  post:unipile_monitored_posts(id, post_id, social_id, provider, post_url, linkedin_page_id, source_account:unipile_accounts!source_account_id(*)),
  sender:unipile_accounts!sender_account_id(*)`;

const isFirstDegree = (distance: string | null | undefined): boolean =>
  distance === 'FIRST_DEGREE' || distance === 'DISTANCE_1';

// deno-lint-ignore no-explicit-any
type Lead = Record<string, any>;
type Post = { id: string; post_id: string; social_id: string | null; provider: string; post_url: string; linkedin_page_id: string | null; source_account: Account | null };

interface LeadContext {
  lead: Lead;
  campaign: Campaign;
  post: Post;
  account: Account;
  supabaseUrl: string;
  v2Client: UnipileV2Client | null;
  unipileApiKey: string;
  unipileDsn: string;
  openRouterKey: string | null;
}

async function loadLead(supabase: SupabaseClient, leadId: string): Promise<LeadContext> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const encryptionKey = Deno.env.get('ENCRYPTION_KEY')!;
  const { data: lead, error } = await supabase.from('unipile_leads').select(LEAD_SELECT).eq('id', leadId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!lead) throw new Error('This commenter no longer exists.');
  const campaign = lead.campaign as Campaign | null;
  const post = lead.post as Post | null;
  if (!campaign || !post) throw new Error("The comment trigger or the post was deleted.");
  const postSender = lead.sender as Account | null;
  // A Page action is owned by the pinned v2 member, not the campaign's default account.
  const account = post.linkedin_page_id
    ? (postSender?.status === 'active' && postSender.api_version === 'v2' &&
      postSender.id === lead.sender_account_id && postSender.id === post.source_account?.id &&
      postSender.organization_id === campaign.organization_id ? postSender : null)
    : [lead.sender as Account | null, post.source_account, campaign.account as unknown as Account]
      .find(a => a && a.status === 'active') ?? null;
  if (!account) throw new Error('The sending account is disconnected. Reconnect it in Settings, then run this again.');

  const isV2 = account.api_version === 'v2';
  let openRouterKey: string | null = null;
  try {
    const { data: k } = await supabase.from('api_keys').select('key_encrypted')
      .eq('organization_id', campaign.organization_id).eq('provider', 'openrouter').maybeSingle();
    if (k) openRouterKey = await decryptApiKey(k.key_encrypted, encryptionKey);
  } catch (_) { /* replies fall back to templates */ }
  return {
    lead, campaign, post, account, supabaseUrl, openRouterKey,
    v2Client: isV2 ? new UnipileV2Client({ apiKey: await v2ApiKeyForAccount(account, encryptionKey) }) : null,
    unipileApiKey: isV2 ? '' : await decryptApiKey(account.access_token_encrypted!, encryptionKey),
    unipileDsn: normalizeDsnUrl(account.dsn_url),
  };
}

/** Is the commenter a 1st-degree LinkedIn connection? Checked once per lead, then remembered on it. */
async function connected(supabase: SupabaseClient, x: LeadContext): Promise<boolean> {
  const id = String(x.lead.commenter_id);
  if (x.post.linkedin_page_id) {
    // Don't infer a Page admin's connections from an org-wide CRM match.
    // The existing rate-limited checker can establish proof when it is missing.
    return Boolean(x.v2Client && hasSameSenderFirstDegreeEvidence(x.lead, x.account.id, id));
  }
  if (x.lead.is_connected === true) return true;
  let yes = await checkLinkedInConnection(supabase, x.campaign.organization_id, id);
  if (!yes && x.v2Client) {
    try { yes = isFirstDegree((await getProfile(x.v2Client, x.account.unipile_account_id, id, true))?.specifics?.network_distance); }
    catch (e) { console.warn(`[Lead magnet] v2 profile check failed for ${id}:`, e); }
  } else if (!yes) {
    try {
      const res = await fetch(`${x.unipileDsn}/api/v1/users/${encodeURIComponent(id)}?account_id=${x.account.unipile_account_id}&notify=false`, {
        headers: { 'X-API-KEY': x.unipileApiKey, 'Accept': 'application/json' },
      });
      if (res.ok) yes = isFirstDegree((await res.json()).network_distance);
    } catch (e) { console.warn(`[Lead magnet] Profile check failed for ${id}:`, e); }
  }
  await supabase.from('unipile_leads').update({ is_connected: yes, connection_checked_at: new Date().toISOString() }).eq('id', x.lead.id);
  x.lead.is_connected = yes;
  return yes;
}

/** Statuses a step may move a lead out of (later ones mean the DM went out or they answered). */
const EARLY = ['pending', 'delivering', 'comment_reply_failed', 'comment_replied', 'awaiting_connection', 'resource_delivered'];

/** "Reply to the comment" step (LinkedIn only). */
export async function replyToLeadComment(supabase: SupabaseClient, leadId: string, cfg: ReplyConfig): Promise<StepOutcome> {
  const x = await loadLead(supabase, leadId);
  const { lead, campaign, post } = x;
  if (post.provider !== 'LINKEDIN') return { done: false, skipped: true, status: lead.status, detail: 'Instagram comments get no public reply' };
  if (lead.comment_replied_at) return { done: false, skipped: true, status: lead.status, detail: 'Already replied to this comment' };

  const name = String(lead.commenter_name || 'there');
  const id = String(lead.commenter_id);
  const text = String(lead.comment_text || '');
  const keyword = String(lead.matched_keyword || '');
  const commentPostId = post.social_id || post.post_id;
  const pageId = post.linkedin_page_id;
  const send: CommentReplySender = x.v2Client
    ? v2CommentReplySender(x.v2Client, x.account.unipile_account_id, commentPostId, lead.comment_id, pageId)
    : v1CommentReplySender(x.unipileDsn, x.unipileApiKey, x.account.unipile_account_id, commentPostId, lead.comment_id, pageId);

  const mode = cfg.mode ?? 'point_to_dm';
  const isConnected = mode === 'point_to_dm' ? await connected(supabase, x) : lead.is_connected === true;
  const senderName = String(x.account.display_name || x.account.username || '').trim();
  if (pageId && mode === 'point_to_dm' && !senderName) throw new Error('The Page campaign needs a named LinkedIn sender.');
  // A Page does not receive member connection requests. Make the actual sending identity clear.
  const pageReply = isConnected
    ? `Thanks, ${name.split(' ')[0]}! ${senderName} will send the resource by DM.`
    : `Thanks, ${name.split(' ')[0]}! If you’re not already connected with ${senderName}, send them a connection request so they can DM you the resource.`;
  const reply = mode === 'link'
    ? await replyToCommentWithResource(send, name, id, text, leadId, {
        ...campaign,
        lead_magnet_url: cfg.link_url || campaign.lead_magnet_url,
        comment_link_mode: cfg.link_type === 'direct' ? 'direct' : 'gated',
      }, x.supabaseUrl, x.openRouterKey)
    : pageId && (isConnected || campaign.auto_send_on_connection)
      ? await send(pageReply, name, id)
        .then(replyText => ({ success: true, replyText, error: undefined as string | undefined }))
        .catch(error => ({ success: false, error: error instanceof Error ? error.message : String(error), replyText: undefined }))
    : isConnected
      ? await replyToCommentConfirmSent(send, name, id, x.openRouterKey, x.supabaseUrl, campaign.brand_voice, campaign.ai_chatbot_model)
      : campaign.auto_send_on_connection
        ? await send(`Thanks for asking, ${name.split(' ')[0]}! Send me a connection request and I’ll DM you the resource once we’re connected.`, name, id)
          .then(replyText => ({ success: true, replyText, error: undefined as string | undefined }))
          .catch(error => ({ success: false, error: error instanceof Error ? error.message : String(error), replyText: undefined }))
        : await replyToCommentAskingToConnect(send, campaign.comment_reply_templates, name, id, keyword, text, x.openRouterKey, x.supabaseUrl, campaign.brand_voice, campaign.ai_chatbot_model);

  if (!reply.success) {
    await supabase.from('unipile_leads').update({ status: 'comment_reply_failed', dm_error: `Comment reply failed: ${reply.error}` })
      .eq('id', leadId).in('status', EARLY);
    throw new Error(`The comment reply failed: ${reply.error}`);
  }
  const status = mode === 'link' ? 'resource_delivered' : isConnected ? 'comment_replied' : 'awaiting_connection';
  await supabase.from('unipile_leads').update({ comment_reply_text: reply.replyText, comment_replied_at: new Date().toISOString(), dm_error: null }).eq('id', leadId);
  await supabase.from('unipile_leads').update({ status }).eq('id', leadId).in('status', EARLY);
  return {
    done: true, status,
    detail: mode === 'link' ? 'Replied with the resource' : isConnected ? 'Replied that the resource will be sent by DM' : campaign.auto_send_on_connection ? 'Asked for a LinkedIn connection request' : 'Asked them to connect and DM the keyword',
  };
}

/** "Send DM" step. */
export async function sendLeadDm(supabase: SupabaseClient, leadId: string, cfg: DmConfig): Promise<StepOutcome> {
  const x = await loadLead(supabase, leadId);
  const { lead, post } = x;
  if (!EARLY.includes(lead.status)) return { done: false, skipped: true, status: lead.status, detail: `Already handled (${String(lead.status).replace(/_/g, ' ')})` };
  const { count } = await supabase.from('unipile_message_queue').select('id', { count: 'exact', head: true }).eq('lead_id', leadId);
  if (count) return { done: false, skipped: true, status: lead.status, detail: 'A DM is already queued for them' };

  const campaign: Campaign = {
    ...x.campaign,
    dm_template: cfg.message?.trim() ? cfg.message : x.campaign.dm_template,
    ai_chatbot_enabled: cfg.ai_enabled ?? x.campaign.ai_chatbot_enabled,
    agent_profile_id: cfg.agent_profile_id || x.campaign.agent_profile_id,
    lead_magnet_url: cfg.link_url?.trim() ? cfg.link_url.trim() : x.campaign.lead_magnet_url,
  };
  if (!campaign.dm_template?.trim() && !campaign.ai_chatbot_enabled) throw new Error('Write the message to send.');

  if (post.provider === 'LINKEDIN' && !(await connected(supabase, x))) {
    if (!cfg.wait_for_connection) {
      return { done: false, skipped: true, status: lead.status, detail: 'Not connected on LinkedIn, so no DM' };
    }
    await supabase.from('unipile_leads').update({ status: 'awaiting_connection' }).eq('id', leadId).in('status', EARLY);
    return { done: true, status: 'awaiting_connection', detail: 'Not connected yet: the DM goes out when they connect' };
  }

  await supabase.from('unipile_leads').update({ status: 'delivering', dm_error: null }).eq('id', leadId).in('status', EARLY);
  const name = String(lead.commenter_name || 'there');
  const keyword = String(lead.matched_keyword || '');
  const headline = (lead.commenter_headline as string | null) ?? null;
  const text = String(lead.comment_text || '');
  const ref = { id: leadId, campaign_id: campaign.id, commenter_id: String(lead.commenter_id) };

  if (campaign.ai_chatbot_enabled && (campaign.ai_chatbot_instructions || campaign.agent_profile_id)) {
    if (campaign.dm_template?.trim()) {
      const q = await queueDmForLead(supabase, ref, campaign, name, keyword, x.supabaseUrl, x.account.id);
      if (q.success) {
        const opening = buildLeadDmMessage({
          template: campaign.dm_template, commenterName: name, matchedKeyword: keyword, leadId,
          leadMagnetUrl: campaign.lead_magnet_url, landingPageUrl: campaign.landing_page_url, supabaseUrl: x.supabaseUrl,
        });
        const ai = await initiateAiChatbot(supabase, ref, campaign, name, headline, text, x.supabaseUrl, x.account.id, opening);
        return { done: true, status: ai.success ? 'ai_chatting' : 'delivering', detail: ai.success ? 'DM queued; the AI answers their replies' : `DM queued; AI follow-up failed: ${ai.error}` };
      }
    }
    const ai = await initiateAiChatbot(supabase, ref, campaign, name, headline, text, x.supabaseUrl, x.account.id);
    if (ai.success) return { done: true, status: 'ai_chatting', detail: 'AI opening DM queued' };
    console.warn(`[Lead magnet] AI opening failed, sending the message instead: ${ai.error}`);
  }
  const q = await queueDmForLead(supabase, ref, campaign, name, keyword, x.supabaseUrl, x.account.id);
  if (!q.success) {
    await supabase.from('unipile_leads').update({ status: 'dm_failed', dm_error: q.error ?? 'Could not queue the DM' }).eq('id', leadId);
    throw new Error(`The DM could not be queued: ${q.error}`);
  }
  return { done: true, status: 'delivering', detail: 'DM queued' };
}
