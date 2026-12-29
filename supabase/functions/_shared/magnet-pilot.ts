import { HOUSE_ORG_ID } from "./site-config.ts";

const campaigns = new Set((Deno.env.get("ACA_MAGNET_CAMPAIGN_IDS") ?? "")
  .split(",").map(id => id.trim()).filter(Boolean));

export function isMagnetPilot(org: unknown, campaign: unknown): boolean {
  return !!HOUSE_ORG_ID && org === HOUSE_ORG_ID && typeof campaign === "string" && campaigns.has(campaign);
}
