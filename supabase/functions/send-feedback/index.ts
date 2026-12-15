import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { FOUNDER_FEEDBACK_EMAIL, fromAddress } from "../_shared/site-config.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface FeedbackRequest {
  topic: string;
  feedback: string;
  images?: string[];
  userEmail?: string;
  userId?: string;
  url?: string;
}

interface ResendAttachment {
  filename: string;
  content: string;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseImageAttachments(images?: string[]): ResendAttachment[] {
  if (!Array.isArray(images) || images.length === 0) return [];
  const attachments: ResendAttachment[] = [];

  images.slice(0, 3).forEach((raw, index) => {
    if (typeof raw !== "string") return;
    const match = raw.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      const subtype = match[1].toLowerCase().replace("jpeg", "jpg");
      const ext = /^[a-z0-9]+$/.test(subtype) ? subtype : "png";
      attachments.push({
        filename: `screenshot-${index + 1}.${ext}`,
        content: match[2],
      });
    }
  });

  return attachments;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      throw new Error("RESEND_API_KEY not configured");
    }

    const {
      topic,
      feedback,
      images,
      userEmail,
      userId,
      url,
    }: FeedbackRequest = await req.json();

    if (!topic || !feedback || !feedback.trim()) {
      return new Response(
        JSON.stringify({ error: "Topic and feedback are required" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const topicLabels: Record<string, string> = {
      idea: "Idea",
      feature: "Idea",
      bug: "Bug Report",
      improvement: "Improvement Suggestion",
      question: "Question",
      other: "Message",
    };

    const label = topicLabels[topic] || topic;
    const cleanEmail = userEmail?.trim() || "";
    const senderDisplay = cleanEmail || "Anonymous visitor";
    const attachments = parseImageAttachments(images);

    const emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #f6f4ef; border-radius: 16px; color: #151619;">
        <div style="background: #ffffff; border: 1px solid #e5e2da; border-radius: 14px; padding: 24px;">
          <p style="margin: 0 0 6px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #d9462f;">
            ACA Direct Message &middot; ${escapeHtml(label)}
          </p>
          <h2 style="margin: 0 0 18px 0; font-size: 20px; font-weight: 700; color: #151619;">
            New ${escapeHtml(label.toLowerCase())} from ${escapeHtml(senderDisplay)}
          </h2>

          <div style="background: #faf9f6; border: 1px solid #ece9e1; border-radius: 10px; padding: 14px 16px; margin: 0 0 16px 0;">
            <p style="margin: 0 0 4px 0; color: #686863; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em;">Sender</p>
            <p style="margin: 0; color: #151619; font-weight: 600; font-size: 15px;">${escapeHtml(senderDisplay)}</p>
            ${userId ? `<p style="margin: 6px 0 0 0; color: #686863; font-size: 12px;">User ID: ${escapeHtml(userId)}</p>` : ""}
            ${url ? `<p style="margin: 8px 0 0 0; color: #686863; font-size: 12px;">Page: <a href="${escapeHtml(url)}" style="color: #d9462f; word-break: break-all;">${escapeHtml(url)}</a></p>` : ""}
          </div>

          <div style="background: #ffffff; border: 1px solid #e5e2da; border-radius: 10px; padding: 16px; margin: 0 0 16px 0;">
            <p style="margin: 0 0 8px 0; color: #686863; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em;">Message</p>
            <p style="margin: 0; color: #151619; white-space: pre-wrap; line-height: 1.6; font-size: 14.5px;">${escapeHtml(feedback.trim())}</p>
          </div>

          ${
            attachments.length > 0
              ? `<p style="margin: 0 0 12px 0; color: #4a4b4e; font-size: 13px;">Attached ${attachments.length} screenshot${attachments.length > 1 ? "s" : ""} to this email.</p>`
              : ""
          }

          <p style="margin: 18px 0 0 0; padding-top: 14px; border-top: 1px solid #ece9e1; color: #8a8a84; font-size: 12px;">
            Sent via Talk to Cedric widget &middot; ${new Date().toISOString()}
          </p>
        </div>
      </div>
    `;

    const resendPayload: Record<string, unknown> = {
      from: fromAddress("team"),
      to: [FOUNDER_FEEDBACK_EMAIL],
      subject: `[ACA ${label}] ${senderDisplay}`,
      html: emailHtml,
    };

    if (cleanEmail && cleanEmail.includes("@")) {
      resendPayload.reply_to = cleanEmail;
    }
    if (attachments.length > 0) {
      resendPayload.attachments = attachments;
    }

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(resendPayload),
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error("Resend API error:", errorData);
      throw new Error(`Failed to send email: ${response.status}`);
    }

    const result = await response.json();
    console.log("Feedback email sent to founder:", result);

    return new Response(
      JSON.stringify({ success: true, message: "Feedback sent successfully" }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    console.error("Error in send-feedback:", error);
    const errMessage =
      error instanceof Error ? error.message : "Internal server error";
    return new Response(JSON.stringify({ error: errMessage }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
