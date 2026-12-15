interface LeadDmMessageParams {
  template: string;
  commenterName?: string | null;
  matchedKeyword?: string | null;
  leadId: string;
  leadMagnetUrl?: string | null;
  /** The campaign's capture page (a funnel-farming squeeze page). When set, it is the link leads get. */
  landingPageUrl?: string | null;
  supabaseUrl: string;
}

function withParam(baseUrl: string, key: string, value: string): string {
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}${key}=${encodeURIComponent(value)}`;
}

export function buildLeadMagnetGateUrl(leadId: string, supabaseUrl: string): string {
  const explicitGateUrl = Deno.env.get('LEAD_MAGNET_GATE_URL');
  const baseUrl = explicitGateUrl || `${supabaseUrl}/functions/v1/lead-magnet-gate`;
  return withParam(baseUrl, 'lead_id', leadId);
}

/**
 * The link a lead gets for a gated lead magnet. With a landing page, it is that
 * page carrying the lead id as `lid` (the page posts the opt-in back to
 * lead-magnet-gate, which records the capture); otherwise the bare gate.
 */
export function buildLeadMagnetLink(
  leadId: string,
  supabaseUrl: string,
  landingPageUrl?: string | null,
): string {
  const landing = (landingPageUrl || '').trim();
  if (landing) return withParam(landing, 'lid', leadId);
  return buildLeadMagnetGateUrl(leadId, supabaseUrl);
}

export function buildLeadDmMessage(params: LeadDmMessageParams): string {
  const {
    template,
    commenterName,
    matchedKeyword,
    leadId,
    leadMagnetUrl,
    landingPageUrl,
    supabaseUrl,
  } = params;

  const fullName = (commenterName || '').trim();
  const firstName = fullName.split(' ')[0] || 'there';
  const keyword = (matchedKeyword || '').trim();

  let message = template || '';
  message = message.replace(/\{name\}/gi, firstName);
  message = message.replace(/\{full_name\}/gi, fullName);
  message = message.replace(/\{keyword\}/gi, keyword);

  if (!leadMagnetUrl) {
    return message;
  }

  const hasLanding = !!(landingPageUrl || '').trim();
  const link = buildLeadMagnetLink(leadId, supabaseUrl, landingPageUrl);

  const hadPlaceholder = /\{link\}|\[YOUR_LINK_HERE\]/i.test(message);
  message = message.replace(/\{link\}/gi, link);
  message = message.replace(/\[YOUR_LINK_HERE\]/gi, link);

  // A template with the resource URL pasted in goes through the landing page
  // when the campaign has one, so the lead opts in before getting it.
  if (hasLanding && message.includes(leadMagnetUrl)) {
    message = message.split(leadMagnetUrl).join(link);
  }

  // Otherwise a template that already carries a link is sent as written; the
  // link is only added when the message would have none.
  const templateHasOwnLink = /https?:\/\/\S+/i.test(message);
  if (!hadPlaceholder && !templateHasOwnLink) {
    message = `${message}\n\n${link}`.trim();
  }

  return message;
}
