/**
 * Match-quality presets shared by signals and list-building jobs. A preset
 * maps to the ICP score threshold (0-100) a company must reach. Signals also
 * use review_band: scores just under the threshold go to the review queue.
 */
export type MatchQuality = "top" | "strong" | "decent";

export const MATCH_QUALITY: Record<
  MatchQuality,
  { label: string; threshold: number; review_band: number; signalDescription: string; jobDescription: string }
> = {
  top: {
    label: "Tight fit only",
    threshold: 80,
    review_band: 5,
    signalDescription:
      "Auto-enroll only the strongest matches. Use when each touch is expensive (LinkedIn DMs, hand-written outreach).",
    jobDescription:
      "Keep only companies scoring 80+. Fewer leads, cheapest decision-maker lookups.",
  },
  strong: {
    label: "Strong matches",
    threshold: 60,
    review_band: 10,
    signalDescription:
      "Auto-enroll solid fits, send borderline ones to your review queue. A good default.",
    jobDescription: "Keep companies scoring 60+. A good default.",
  },
  decent: {
    label: "Wide net",
    threshold: 40,
    review_band: 15,
    signalDescription:
      "Cast wider — accept softer matches automatically and review more borderline ones. Use for high-volume channels (cold email).",
    jobDescription: "Keep companies scoring 40+. More volume, for high-volume channels like cold email.",
  },
};

/** Map a stored threshold back to the closest preset. */
export function inferMatchQuality(threshold: number | null | undefined): MatchQuality {
  if (threshold == null) return "strong";
  if (threshold >= 80) return "top";
  if (threshold >= 60) return "strong";
  return "decent";
}
