/**
 * Where to send someone who needs an account with a data provider. Every
 * "create an account" link for these providers reads from here, so the
 * referral parameter stays the same across the setup walkthrough and
 * Settings → Provider API keys. Labels show the plain domain.
 */
export interface DataProviderLink {
  /** Sign-up page, with the referral parameter. */
  signupUrl: string;
  /** Plain domain shown as the link text. */
  label: string;
}

export const DATA_PROVIDER_LINKS: Record<string, DataProviderLink> = {
  quickenrich: { signupUrl: "https://quickenrich.io/?via=cedric", label: "quickenrich.io" },
  moltsets: { signupUrl: "https://moltsets.com/?aff=cedric", label: "moltsets.com" },
  blitzapi: { signupUrl: "https://blitz-api.ai/?aff=cedric-seguela", label: "blitz-api.ai" },
  getleads: { signupUrl: "https://getleads.io/?via=cedric", label: "getleads.io" },
  apify: { signupUrl: "https://www.apify.com?fpr=8xj4n", label: "apify.com" },
  unipile: { signupUrl: "https://unipile.com", label: "unipile.com" },
};
