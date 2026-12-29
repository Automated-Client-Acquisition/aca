/**
 * Where to send someone who needs an account with a data provider. Every
 * "create an account" link for these providers reads from here, so the
 * destination stays the same across the setup walkthrough and
 * Settings → Provider API keys. Labels show the plain domain.
 */
export interface DataProviderLink {
  /** Sign-up page, with the destination. */
  signupUrl: string;
  /** Plain domain shown as the link text. */
  label: string;
}

export const DATA_PROVIDER_LINKS: Record<string, DataProviderLink> = {
  quickenrich: { signupUrl: "https://quickenrich.io/", label: "quickenrich.io" },
  moltsets: { signupUrl: "https://moltsets.com/", label: "moltsets.com" },
  blitzapi: { signupUrl: "https://blitz-api.ai/", label: "blitz-api.ai" },
  getleads: { signupUrl: "https://getleads.io/", label: "getleads.io" },
  apify: { signupUrl: "https://www.apify.com", label: "apify.com" },
  unipile: { signupUrl: "https://unipile.com", label: "unipile.com" },
};
