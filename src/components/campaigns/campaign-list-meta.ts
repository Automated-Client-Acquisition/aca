import {
  Instagram,
  Linkedin,
  Mail,
  MessageCircle,
  Send,
  Smartphone,
  type LucideIcon,
} from "lucide-react";
import { NODE_TYPE_CONFIGS, type SequenceNodeType } from "@/lib/sequence-utils";
import { channelName, channelTone, type StepTone } from "@/components/campaigns/sequence-preview-model";
import type { LinkedInCampaign } from "@/hooks/useCampaigns";

const CHANNEL_ICONS: Record<string, LucideIcon> = {
  linkedin: Linkedin,
  email: Mail,
  whatsapp: MessageCircle,
  instagram: Instagram,
  sms: Smartphone,
  telegram: Send,
};

const CHANNEL_ORDER = ["linkedin", "email", "whatsapp", "instagram", "sms", "telegram"];

export interface CampaignChannel {
  key: string;
  label: string;
  icon: LucideIcon;
  tone: StepTone;
}

/** Channels a campaign's sequence actually sends on, in a stable order. */
export function campaignChannels(campaign: LinkedInCampaign): CampaignChannel[] {
  const found = new Set<string>();
  for (const node of campaign.sequence_nodes ?? []) {
    const channel = NODE_TYPE_CONFIGS[node.type as SequenceNodeType]?.channel;
    if (channel && channel !== "any" && CHANNEL_ICONS[channel]) found.add(channel);
  }
  if (!found.size) {
    const primary = campaign.primary_channel ?? (campaign.campaign_type === "email_only" ? "email" : "linkedin");
    if (CHANNEL_ICONS[primary]) found.add(primary);
  }
  return CHANNEL_ORDER.filter((key) => found.has(key)).map((key) => ({
    key,
    label: channelName(key),
    icon: CHANNEL_ICONS[key],
    tone: channelTone(key),
  }));
}
