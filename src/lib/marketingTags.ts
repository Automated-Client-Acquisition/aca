const tags: Record<string, RegExp> = {
  HubSpot: /hs-scripts\.com|hsforms\.(?:net|com)|hs-analytics\.net/,
  "Salesforce Account Engagement": /pardot\.com/,
  Marketo: /munchkin\.marketo\.net|marketo\.com\/js\/forms2/,
  Mailchimp: /list-manage\.com|chimpstatic\.com|mailchimp\.com\/embedcode/,
  Klaviyo: /klaviyo\.com/,
  ActiveCampaign: /activehosted\.com|trackcmp\.net/,
  Brevo: /sibforms\.com|sibautomation\.com|brevo\.com\/js/,
  Intercom: /widget\.intercom\.io|js\.intercomcdn\.com/,
  Drift: /js\.driftt\.com/,
  Calendly: /assets\.calendly\.com/,
  "Google Analytics":
    /google-analytics\.com|googletagmanager\.com\/gtag\/js\?id=(?:g-|ua-)/,
  "Google Tag Manager": /googletagmanager\.com\/(?:gtm\.js|ns\.html)/,
  "Meta Pixel": /connect\.facebook\.net\/[^/\s"']+\/fbevents\.js/,
  "LinkedIn Insight Tag": /snap\.licdn\.com\/li\.lms-analytics/,
  Segment: /cdn\.segment\.com/,
  Mixpanel: /cdn\.mxpnl\.com/,
  Hotjar: /static\.hotjar\.com/,
  "Microsoft Clarity": /clarity\.ms\/tag\//,
};

export function marketingTools(html: string) {
  const embeds =
    html
      .match(
        /<script\b[^>]{0,2048}>[\s\S]{0,16000}?<\/script>|<(?:script|iframe|form|img)\b[^>]{0,8192}>/gi,
      )
      ?.join(" ")
      .toLowerCase() || "";
  return Object.keys(tags).filter((name) => tags[name].test(embeds));
}
