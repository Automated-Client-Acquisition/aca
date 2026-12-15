import type { BlogPost } from "@/data/blogPosts/blogPosts.types";
import "@/styles/blog-card-art.css";

export type VisualFamily =
  | "lavender"
  | "cobalt"
  | "slate"
  | "carbon"
  | "sage"
  | "mint"
  | "blush"
  | "apricot"
  | "ivory-mail"
  | "ivory-diagram";

export interface CoverPlate {
  id: string;
  src: string;
  bg: string;
  family: VisualFamily;
  alt: string;
}

const PLATES = {
  enrichmentCompare: {
    id: "enrichment-comparison",
    src: "/media/blog-covers/enrichment-comparison.jpg?v=2",
    bg: "#eceaf5",
    family: "lavender",
    alt: "Multi-provider B2B waterfall lead enrichment channels converging into verified contact records",
  },
  enrichmentWaterfall: {
    id: "diorama-enrichment",
    src: "/media/blog-covers/diorama-enrichment.jpg?v=2",
    bg: "#ebe8f7",
    family: "lavender",
    alt: "Waterfall contact enrichment pipeline resolving verified email and phone data",
  },
  icpTarget: {
    id: "icp-targeting",
    src: "/media/blog-covers/icp-targeting.jpg?v=2",
    bg: "#f0ece2",
    family: "ivory-diagram",
    alt: "Precision B2B Ideal Customer Profile target rings and decision-maker optical lens",
  },
  emailTemplate: {
    id: "email-template",
    src: "/media/blog-covers/email-template.jpg?v=2",
    bg: "#f3eee6",
    family: "ivory-mail",
    alt: "Structured five-part cold email template letter and precision fountain nib",
  },
  sequenceCadence: {
    id: "sequence-cadence",
    src: "/media/blog-covers/sequence-cadence.jpg?v=2",
    bg: "#f3ede1",
    family: "ivory-mail",
    alt: "Multi-step outreach follow-up cadence rail advancing to a confirmed reply",
  },
  emailInfra: {
    id: "email-infrastructure",
    src: "/media/blog-covers/email-infrastructure.jpg?v=2",
    bg: "#e3e8ef",
    family: "slate",
    alt: "Dedicated mail sending servers wired to DNS cryptographic authentication",
  },
  mailRouter: {
    id: "diorama-router",
    src: "/media/blog-covers/diorama-router.jpg?v=2",
    bg: "#e4edf5",
    family: "cobalt",
    alt: "Multi-inbox rotation passing through a spam and deliverability shield into the primary inbox",
  },
  linkedinNetwork: {
    id: "linkedin-network",
    src: "/media/blog-covers/linkedin-network.jpg?v=2",
    bg: "#e3ecf8",
    family: "cobalt",
    alt: "LinkedIn multi-profile connection graph with message pulse bridge",
  },
  multichannelHub: {
    id: "multichannel-hub",
    src: "/media/blog-covers/multichannel-hub.jpg?v=2",
    bg: "#edf1ee",
    family: "mint",
    alt: "Multi-channel outreach dispatch hub linking voice note, direct message, and email",
  },
  comparisonScale: {
    id: "comparison-scale",
    src: "/media/blog-covers/comparison-scale.jpg?v=2",
    bg: "#f5e8e2",
    family: "blush",
    alt: "Architectural balance scale comparing fragmented point tools against one unified platform",
  },
  stackSynthesis: {
    id: "diorama-synthesis",
    src: "/media/blog-covers/diorama-synthesis.jpg?v=2",
    bg: "#f4efe6",
    family: "ivory-diagram",
    alt: "Five outbound point tools consolidating through an optical prism into one unified workspace",
  },
  aiAgentCore: {
    id: "ai-agent-core",
    src: "/media/blog-covers/ai-agent-core.jpg?v=2",
    bg: "#17191f",
    family: "carbon",
    alt: "Autonomous AI sales agent core orchestrating email, messaging, and calendar booking",
  },
  agencyWorkspaces: {
    id: "agency-workspaces",
    src: "/media/blog-covers/agency-workspaces.jpg?v=2",
    bg: "#e7ece2",
    family: "sage",
    alt: "Modular multi-client agency workspaces docked on a unified command base",
  },
  benchmarks: {
    id: "outbound-benchmarks",
    src: "/media/blog-covers/outbound-benchmarks.jpg?v=2",
    bg: "#eceff3",
    family: "slate",
    alt: "Ascending B2B outbound performance and ROI benchmark columns with trajectory curve",
  },
  meetingBooking: {
    id: "meeting-booking",
    src: "/media/blog-covers/meeting-booking.jpg?v=2",
    bg: "#f6eae1",
    family: "blush",
    alt: "Booked B2B discovery call calendar slot connected to confirmation chime",
  },
  buyingSignals: {
    id: "diorama-signals",
    src: "/media/blog-covers/diorama-signals.jpg?v=2",
    bg: "#f1dcc6",
    family: "apricot",
    alt: "Live B2B buying signal trigger routing into personalized email, DM, and booked call",
  },
  contentEngine: {
    id: "diorama-content",
    src: "/media/blog-covers/diorama-content.jpg?v=2",
    bg: "#dcebe4",
    family: "sage",
    alt: "AI content engine turning one brand brief into social posts, carousels, video, and inbound leads",
  },
} satisfies Record<string, CoverPlate>;

const ALL_PLATES: CoverPlate[] = Object.values(PLATES);

function slugHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function rotateBySlug(pool: CoverPlate[], slug: string): CoverPlate[] {
  if (pool.length <= 1) return pool;
  const offset = slugHash(slug) % pool.length;
  return [...pool.slice(offset), ...pool.slice(0, offset)];
}

/**
 * Returns an ordered list of contextual cover plates spanning multiple distinct
 * visual color/silhouette families so neighboring grid cards never look alike.
 */
export function resolveCoverCandidates(post: BlogPost): CoverPlate[] {
  const s = post.slug.toLowerCase();
  const t = post.title.toLowerCase();
  const cat = (post.category || "").toLowerCase();
  const cluster = (post.cluster || "").toLowerCase();

  // 1. Lead Enrichment & Contact Data Provider Comparisons (Clay, Apollo data, ZoomInfo, Hunter, Lusha, Cognism, Seamless, Email Finders)
  if (
    /clay-alternatives|clay-vs-|hunter-io-alternatives|seamless-ai-alternatives|cognism-alternatives|lusha-alternatives|apollo-vs-zoominfo|best-email-finder-tools/.test(
      s,
    )
  ) {
    if (s === "clay-alternatives") {
      return [
        PLATES.enrichmentCompare,
        PLATES.comparisonScale,
        PLATES.stackSynthesis,
        PLATES.icpTarget,
      ];
    }
    if (s.startsWith("clay-vs-")) {
      return [
        PLATES.comparisonScale,
        PLATES.stackSynthesis,
        PLATES.enrichmentCompare,
        PLATES.aiAgentCore,
      ];
    }
    return rotateBySlug(
      [
        PLATES.enrichmentCompare,
        PLATES.icpTarget,
        PLATES.comparisonScale,
        PLATES.enrichmentWaterfall,
        PLATES.stackSynthesis,
      ],
      s,
    );
  }

  // 2. Apollo / Snov / Sales Nav hybrid data + outreach comparisons
  if (
    /apollo-alternatives|snov-io-alternatives|linkedin-sales-navigator-vs-apollo/.test(
      s,
    )
  ) {
    return rotateBySlug(
      [
        PLATES.enrichmentWaterfall,
        PLATES.stackSynthesis,
        PLATES.comparisonScale,
        PLATES.icpTarget,
        PLATES.multichannelHub,
      ],
      s,
    );
  }

  // 3. Cold Email Sender Platform Comparisons (Instantly, Smartlead, Mailshake, QuickMail, GMass, Yesware)
  if (
    /instantly-alternatives|smartlead-alternatives|instantly-vs-smartlead|mailshake-alternatives|quickmail-alternatives|gmass-alternatives|yesware-alternatives|best-ai-cold-email-tools/.test(
      s,
    )
  ) {
    return rotateBySlug(
      [
        PLATES.comparisonScale,
        PLATES.mailRouter,
        PLATES.sequenceCadence,
        PLATES.emailInfra,
        PLATES.stackSynthesis,
      ],
      s,
    );
  }

  // 4. Multichannel Sales Engagement & CRM Comparisons
  if (
    /-alternatives$/.test(s) ||
    /^aca-vs-/.test(s) ||
    /^[a-z0-9-]+-vs-[a-z0-9-]+/.test(s) ||
    /best-crm|best-multi-channel|best-white-label/.test(s)
  ) {
    if (/white-label|agency/.test(s)) {
      return [
        PLATES.agencyWorkspaces,
        PLATES.comparisonScale,
        PLATES.stackSynthesis,
        PLATES.benchmarks,
      ];
    }
    if (/linkedin-outreach-agency-vs-diy/.test(s)) {
      return [
        PLATES.comparisonScale,
        PLATES.linkedinNetwork,
        PLATES.agencyWorkspaces,
        PLATES.benchmarks,
      ];
    }
    if (/cold-email-vs-linkedin/.test(s)) {
      return [
        PLATES.multichannelHub,
        PLATES.comparisonScale,
        PLATES.buyingSignals,
        PLATES.linkedinNetwork,
      ];
    }
    if (/inbound-vs-outbound/.test(s)) {
      return [
        PLATES.comparisonScale,
        PLATES.buyingSignals,
        PLATES.contentEngine,
        PLATES.benchmarks,
      ];
    }
    if (/soft-bounce-vs-hard-bounce/.test(s)) {
      return [
        PLATES.mailRouter,
        PLATES.emailInfra,
        PLATES.enrichmentCompare,
        PLATES.benchmarks,
      ];
    }
    if (/sdr-vs-bdr|bdr-vs-ai/.test(s)) {
      return [
        PLATES.benchmarks,
        PLATES.comparisonScale,
        PLATES.aiAgentCore,
        PLATES.icpTarget,
      ];
    }
    if (/sales-cadence-vs-sequence/.test(s)) {
      return [
        PLATES.sequenceCadence,
        PLATES.multichannelHub,
        PLATES.comparisonScale,
        PLATES.buyingSignals,
      ];
    }
    return rotateBySlug(
      [
        PLATES.stackSynthesis,
        PLATES.comparisonScale,
        PLATES.multichannelHub,
        PLATES.aiAgentCore,
        PLATES.benchmarks,
      ],
      s,
    );
  }

  // 5. Technical Email Infrastructure, Mailboxes, Domains & DNS
  if (
    /infrastructure|google-workspace|microsoft-365|m365|dmarc|spf|dkim|cold-email-domains|sender-requirements/.test(
      s,
    )
  ) {
    return [
      PLATES.emailInfra,
      PLATES.mailRouter,
      PLATES.stackSynthesis,
      PLATES.sequenceCadence,
    ];
  }

  // 6. Email Deliverability, Warmup, Spam Placement, Bounce Rate & Daily Sending Limits
  if (
    /deliverability|warm-up|warmup|spam|bounce|sender-reputation|emails-per-day|list-hygiene/.test(
      s,
    ) ||
    cluster === "deliverability" ||
    cluster === "email deliverability"
  ) {
    if (/emails-per-day/.test(s)) {
      return [
        PLATES.sequenceCadence,
        PLATES.benchmarks,
        PLATES.mailRouter,
        PLATES.emailInfra,
      ];
    }
    if (/bounce|list-hygiene/.test(s)) {
      return [
        PLATES.enrichmentCompare,
        PLATES.mailRouter,
        PLATES.emailInfra,
        PLATES.benchmarks,
      ];
    }
    return rotateBySlug(
      [
        PLATES.mailRouter,
        PLATES.emailInfra,
        PLATES.sequenceCadence,
        PLATES.benchmarks,
      ],
      s,
    );
  }

  // 7. Direct Messaging, Voice Notes, WhatsApp, Telegram & Multi-Channel Templates
  if (
    /voice-note|whatsapp|telegram|instagram-dm|b2b-cold-outreach-templates/.test(
      s,
    )
  ) {
    return [
      PLATES.multichannelHub,
      PLATES.buyingSignals,
      PLATES.emailTemplate,
      PLATES.meetingBooking,
    ];
  }

  // 8. LinkedIn Newsletters, Post Generators & Personal Brand
  if (
    /linkedin-newsletter|linkedin-post-generator|personal-brand-linkedin/.test(s)
  ) {
    return [
      PLATES.contentEngine,
      PLATES.buyingSignals,
      PLATES.linkedinNetwork,
      PLATES.multichannelHub,
    ];
  }

  // 9. LinkedIn Outreach, Connection Requests & Agency LinkedIn Automation
  if (/linkedin/.test(s) || cat === "linkedin") {
    if (/agencies/.test(s)) {
      return [
        PLATES.linkedinNetwork,
        PLATES.agencyWorkspaces,
        PLATES.multichannelHub,
        PLATES.meetingBooking,
      ];
    }
    if (/templates|connection-request/.test(s)) {
      return rotateBySlug(
        [
          PLATES.multichannelHub,
          PLATES.linkedinNetwork,
          PLATES.emailTemplate,
          PLATES.buyingSignals,
        ],
        s,
      );
    }
    return rotateBySlug(
      [
        PLATES.linkedinNetwork,
        PLATES.multichannelHub,
        PLATES.meetingBooking,
        PLATES.icpTarget,
      ],
      s,
    );
  }

  // 10. Cold Email Follow-Ups & Multi-Step Sequence Cadences
  if (/follow-up|sales-sequence|cadence/.test(s)) {
    return [
      PLATES.sequenceCadence,
      PLATES.buyingSignals,
      PLATES.meetingBooking,
      PLATES.multichannelHub,
    ];
  }

  // 11. Cold Email Templates, Opening Lines, Personalization & A/B Testing
  if (
    /tim-ferriss|opening-lines|email-personalization|ab-testing|b2b-email-marketing/.test(
      s,
    )
  ) {
    if (/ab-testing/.test(s)) {
      return [
        PLATES.benchmarks,
        PLATES.comparisonScale,
        PLATES.emailTemplate,
        PLATES.buyingSignals,
      ];
    }
    if (/email-personalization/.test(s)) {
      return [
        PLATES.aiAgentCore,
        PLATES.emailTemplate,
        PLATES.icpTarget,
        PLATES.buyingSignals,
      ];
    }
    return [
      PLATES.emailTemplate,
      PLATES.buyingSignals,
      PLATES.meetingBooking,
      PLATES.multichannelHub,
    ];
  }

  // 12. Vertical Cold Email Playbooks ("Cold Email for Ecommerce / Manufacturers / Law Firms / Real Estate / etc.")
  if (/^cold-email-for-/.test(s)) {
    if (
      /staffing|financial-advisors|insurance|law-firms|healthcare|accountants/.test(
        s,
      ) &&
      /calls|meetings|reviews/.test(t)
    ) {
      return rotateBySlug(
        [
          PLATES.meetingBooking,
          PLATES.emailTemplate,
          PLATES.icpTarget,
          PLATES.buyingSignals,
        ],
        s,
      );
    }
    return rotateBySlug(
      [
        PLATES.meetingBooking,
        PLATES.emailTemplate,
        PLATES.buyingSignals,
        PLATES.icpTarget,
        PLATES.multichannelHub,
      ],
      s,
    );
  }

  // 13. ICP, Finding Decision-Makers, Finding Email Addresses & List Building
  if (/ideal-customer-profile|\bicp\b|find-decision-makers/.test(s)) {
    return [
      PLATES.icpTarget,
      PLATES.enrichmentCompare,
      PLATES.buyingSignals,
      PLATES.meetingBooking,
    ];
  }

  if (
    /find-business-email|email-list-building|build-b2b-cold-email-list|sales-prospecting/.test(
      s,
    )
  ) {
    return rotateBySlug(
      [
        PLATES.enrichmentWaterfall,
        PLATES.icpTarget,
        PLATES.buyingSignals,
        PLATES.enrichmentCompare,
        PLATES.aiAgentCore,
      ],
      s,
    );
  }

  // 14. AI SDRs, Autonomous Sales Agents & Sales Automation
  if (
    /ai-sdr|outbound-ai-sales-agent|ai-for-outbound|ai-sales-automation|free-sales-automation/.test(
      s,
    ) ||
    cluster === "ai sales agents"
  ) {
    if (/when-to-hire-an-sdr/.test(s)) {
      return [
        PLATES.benchmarks,
        PLATES.comparisonScale,
        PLATES.aiAgentCore,
        PLATES.agencyWorkspaces,
      ];
    }
    return rotateBySlug(
      [
        PLATES.aiAgentCore,
        PLATES.stackSynthesis,
        PLATES.buyingSignals,
        PLATES.multichannelHub,
        PLATES.comparisonScale,
      ],
      s,
    );
  }

  // 15. AI Content Strategy & Content Production
  if (/content|seo|youtube|carousel/.test(s) || cluster === "ai content") {
    return [
      PLATES.contentEngine,
      PLATES.stackSynthesis,
      PLATES.buyingSignals,
      PLATES.aiAgentCore,
    ];
  }

  // 16. Agency Services, Niches, Client Reporting, Onboarding & Pricing
  if (
    /lead-generation-services-near-me|agency|smma-niches|client-reporting|client-onboarding|outsourced-sdr/.test(
      s,
    ) ||
    cat === "ai agency" ||
    cluster === "agency building" ||
    cluster === "agency growth"
  ) {
    if (/reporting|roi|ranked|pricing/.test(s)) {
      return rotateBySlug(
        [
          PLATES.benchmarks,
          PLATES.agencyWorkspaces,
          PLATES.comparisonScale,
          PLATES.icpTarget,
        ],
        s,
      );
    }
    if (/first-10-agency-clients/.test(s)) {
      return [
        PLATES.meetingBooking,
        PLATES.agencyWorkspaces,
        PLATES.buyingSignals,
        PLATES.multichannelHub,
      ];
    }
    return rotateBySlug(
      [
        PLATES.agencyWorkspaces,
        PLATES.comparisonScale,
        PLATES.stackSynthesis,
        PLATES.meetingBooking,
        PLATES.benchmarks,
      ],
      s,
    );
  }

  // 17. Economics, Pricing, SDR Roles & Scaling Outbound
  if (
    /cost|pricing|what-is-an-sdr|scale-outbound|open-rate|reply-rate|roi/.test(s)
  ) {
    return [
      PLATES.benchmarks,
      PLATES.comparisonScale,
      PLATES.aiAgentCore,
      PLATES.buyingSignals,
    ];
  }

  // 18. Lead Generation, Organic Pipeline, Demand Gen & Outbound Strategy
  return rotateBySlug(
    [
      PLATES.buyingSignals,
      PLATES.multichannelHub,
      PLATES.icpTarget,
      PLATES.stackSynthesis,
      PLATES.meetingBooking,
    ],
    s,
  );
}

/**
 * Assigns a contextual cover plate to every post in a grid while enforcing BOTH:
 * 1. No identical plate repeated anywhere within a 6-card sliding window (covers
 *    entire 3-column and 2-column rows + adjacent rows above/below).
 * 2. No visually similar color/silhouette `family` placed immediately side-by-side
 *    (`i - 1`), 2-back (`i - 2`), or directly above (`i - 3`).
 */
export function assignContextualCovers(
  posts: BlogPost[],
  columns = 3,
): Map<string, CoverPlate> {
  const assigned: CoverPlate[] = [];
  const bySlug = new Map<string, CoverPlate>();

  for (let i = 0; i < posts.length; i += 1) {
    const post = posts[i];
    const primary = resolveCoverCandidates(post);
    // Append remaining plates rotated by slug only as an emergency tiebreaker for ultra-narrow single-topic filters
    const fullOrder = [
      ...primary,
      ...rotateBySlug(
        ALL_PLATES.filter((p) => !primary.some((c) => c.id === p.id)),
        post.slug,
      ),
    ];

    const recentIds6 = new Set<string>();
    for (let back = 1; back <= 6; back += 1) {
      if (i - back >= 0) recentIds6.add(assigned[i - back].id);
    }

    const adjacentFamilies = new Set<VisualFamily>();
    if (i >= 1) adjacentFamilies.add(assigned[i - 1].family);
    if (i >= 2) adjacentFamilies.add(assigned[i - 2].family);
    if (i >= columns) adjacentFamilies.add(assigned[i - columns].family);

    // Tier 1: Contextual candidate with unique ID across 6 cards AND distinct visual family from neighbors
    let chosen = primary.find(
      (c) => !recentIds6.has(c.id) && !adjacentFamilies.has(c.family),
    );

    // Tier 2: Full pool with unique ID across 6 cards AND distinct visual family from immediate left + vertical neighbor
    if (!chosen) {
      const immediateFamilies = new Set<VisualFamily>();
      if (i >= 1) immediateFamilies.add(assigned[i - 1].family);
      if (i >= columns) immediateFamilies.add(assigned[i - columns].family);
      chosen =
        primary.find(
          (c) => !recentIds6.has(c.id) && !immediateFamilies.has(c.family),
        ) ??
        fullOrder.find(
          (c) => !recentIds6.has(c.id) && !adjacentFamilies.has(c.family),
        ) ??
        fullOrder.find(
          (c) => !recentIds6.has(c.id) && !immediateFamilies.has(c.family),
        ) ??
        fullOrder.find((c) => !recentIds6.has(c.id)) ??
        primary[0];
    }

    assigned.push(chosen);
    bySlug.set(post.slug, chosen);
  }

  return bySlug;
}

export function BlogCardArt({
  post,
  plate: explicitPlate,
  eager = false,
}: {
  post: BlogPost;
  plate?: CoverPlate;
  eager?: boolean;
}) {
  const plate = explicitPlate ?? resolveCoverCandidates(post)[0];

  return (
    <div className="bcard-plate" style={{ backgroundColor: plate.bg }}>
      <img
        src={plate.src}
        alt={plate.alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="bcard-plate__img"
      />
    </div>
  );
}

export default BlogCardArt;
