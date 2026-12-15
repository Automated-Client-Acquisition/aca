export const ENTRY_TYPES = [
  "connection_request",
  "message_received",
  "post_comment",
  "keyword_match",
  "signal",
  "list_member_added",
  "integration_event",
  "reply_intent",
] as const;
export type CampaignEntryType = (typeof ENTRY_TYPES)[number];

export interface CampaignEntryRule {
  createdAt?: string;
  id: string;
  name: string;
  type: CampaignEntryType;
  enabled: boolean;
  accountIds: string[];
  channel: string;
  keywords: string[];
  keywordSource: "messages" | "comments" | "integration";
  postIds: string[];
  /** Profiles or company pages whose new posts are watched for comments. */
  profileUrls?: string[];
  signalTypes: string[];
  listIds: string[];
  eventName: string;
  /**
   * text: plain-language "who should pass", checked by AI. productId is the
   * library product/service it was started from. Triggers saved before text
   * existed have none and gate on that product's ICP score >= minScore.
   */
  qualification: {
    enabled: boolean;
    productId: string;
    minScore: number;
    text?: string;
    icpId?: string | null;
  };
  onMatch: "enroll" | "accept_and_enroll" | "review";
  onMismatch: "ignore" | "decline";
  // reply_intent (see supabase/functions/_shared/campaign-entry-rules.ts)
  intents?: string[];
  minConfidence?: number;
  sequenceIds?: string[];
  mailboxIds?: string[];
  /** 1-based email number in the sequence */
  stepNumbers?: number[];
  sourceCampaignIds?: string[];
  cooldownDays?: number;
  guards?: { followupSequence?: boolean; aiActive?: boolean; teammateReplied?: boolean };
}

export const REPLY_INTENT_OPTIONS: { value: string; label: string }[] = [
  { value: "interested", label: "Interested" },
  { value: "meeting_booked", label: "Wants a meeting" },
  { value: "neutral", label: "Question / neutral" },
  { value: "not_interested", label: "Not interested" },
];

export const REPLY_CONFIDENCE_OPTIONS: { value: number; label: string }[] = [
  { value: 0.4, label: "Lenient (40%)" },
  { value: 0.6, label: "Balanced (60%)" },
  { value: 0.8, label: "Strict (80%)" },
];

/** Signal types a "Buying signal" entry rule can filter on. */
export const SIGNAL_ENTRY_TYPES: { type: string; label: string; description: string }[] = [
  { type: "funding", label: "Funding", description: "The company raised a funding round." },
  { type: "acquisition", label: "Acquisition", description: "The company bought, or was bought by, another business." },
  { type: "hiring", label: "Hiring", description: "The company posted a job for a role you target." },
  { type: "hiring_demand", label: "Hiring surge", description: "The company is hiring across many roles at once." },
  { type: "job_change", label: "Job change", description: "The person just started a new role." },
  { type: "executive_hire", label: "New executive", description: "The company appointed a new leader (C-level, VP, head of)." },
  { type: "customer_win", label: "Customer win", description: "The company announced a new client or contract." },
  { type: "award", label: "Award", description: "The company won an award or public recognition." },
  { type: "growth", label: "Growth", description: "GTM hiring: new sales, marketing, growth or outbound roles." },
];

export const ENTRY_CATALOG: Record<
  CampaignEntryType,
  { title: string; description: string; source: string }
> = {
  connection_request: {
    title: "Connection request",
    description: "Qualify an incoming LinkedIn invitation before deciding.",
    source: "LinkedIn · polled",
  },
  message_received: {
    title: "Incoming message",
    description: "Start a sequence when someone reaches out.",
    source: "Connected inbox · event",
  },
  post_comment: {
    title: "Post comment",
    description:
      "Turn comments on your posts, or a competitor's, into qualified leads.",
    source: "LinkedIn · scraped with Apify",
  },
  keyword_match: {
    title: "Keyword match",
    description:
      "Capture intent in messages, comments, or a connected monitor.",
    source: "Captured content or connected app",
  },
  signal: {
    title: "Buying signal",
    description: "Enter when a person is added by the signal engine.",
    source: "ACA signal engine · event",
  },
  list_member_added: {
    title: "Added to a list",
    description: "Start a sequence when a person joins a selected lead list.",
    source: "ACA lead lists · event",
  },
  reply_intent: {
    title: "Positive reply",
    description:
      "Follow up on SMS, WhatsApp or LinkedIn when someone replies yes to your outreach.",
    source: "Cold email or LinkedIn · AI-classified",
  },
  integration_event: {
    title: "n8n / GHL event",
    description:
      "Let your existing workflow deliver the right person and event.",
    source: "Connected app · event",
  },
};

/** Start a trigger's ICP check from the campaign's own "who should this reach". */
export function createEntryRule(
  type: CampaignEntryType,
  fit?: { text: string; productId?: string | null; icpId?: string | null },
): CampaignEntryRule {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    name: ENTRY_CATALOG[type].title,
    type,
    enabled: true,
    accountIds: [],
    channel:
      type === "connection_request" || type === "post_comment"
        ? "linkedin"
        : "any",
    keywords: [],
    keywordSource: "messages",
    postIds: [],
    profileUrls: [],
    signalTypes: [],
    listIds: [],
    eventName: "",
    qualification: {
      enabled: type !== "reply_intent",
      productId: fit?.productId ?? "",
      minScore: 70,
      text: fit?.text ?? "",
      icpId: fit?.icpId ?? null,
    },
    onMatch: type === "connection_request" ? "accept_and_enroll" : "enroll",
    onMismatch: "ignore",
    ...(type === "reply_intent"
      ? {
          channel: "email",
          intents: ["interested", "meeting_booked"],
          minConfidence: 0.6,
          sequenceIds: [],
          mailboxIds: [],
          stepNumbers: [],
          sourceCampaignIds: [],
          cooldownDays: 30,
          guards: { followupSequence: true, aiActive: true, teammateReplied: true },
        }
      : {}),
  };
}

export function splitEntryValues(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,]+/)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ];
}

/** Comment triggers are scraped with Apify and never use a receiving account. */
export function isCommentEntryRule(
  rule: Pick<CampaignEntryRule, "type" | "keywordSource">,
): boolean {
  return (
    rule.type === "post_comment" ||
    (rule.type === "keyword_match" && rule.keywordSource === "comments")
  );
}

/** Triggers watched through a connected account (invitations, inbox messages). */
export function isAccountEntryRule(
  rule: Pick<CampaignEntryRule, "type" | "keywordSource">,
): boolean {
  return (
    rule.type === "connection_request" ||
    rule.type === "message_received" ||
    (rule.type === "keyword_match" && rule.keywordSource === "messages")
  );
}

/** Canonical https://www.linkedin.com/in/<slug> or /company/<slug>; the raw value when it is not one (shown as an error). KEEP IN SYNC with supabase/functions/_shared/campaign-entry-rules.ts */
export function normalizeEntryProfile(value: string): string {
  const match = value
    .trim()
    .match(/linkedin\.com\/(in|company|school|showcase)\/([^/?#\s]+)/i);
  if (!match) return value.trim();
  let slug = match[2];
  try {
    slug = decodeURIComponent(slug);
  } catch {
    /* keep raw */
  }
  return `https://www.linkedin.com/${match[1].toLowerCase()}/${slug.toLowerCase()}`;
}

export function isEntryProfileUrl(value: string): boolean {
  return /^https:\/\/www\.linkedin\.com\/(in|company|school|showcase)\/[^/?#\s]+$/.test(value);
}

export function normalizeEntryPost(value: string): string {
  if (/^\d+$/.test(value.trim())) return `urn:li:activity:${value.trim()}`;
  const match = value.match(/(activity|ugcPost)[-:](\d+)/i);
  return match
    ? `urn:li:${match[1].toLowerCase() === "ugcpost" ? "ugcPost" : "activity"}:${match[2]}`
    : value.trim();
}

/** Older campaigns have no entry rules. Never enable them during hydration. */
export function normalizeEntryRules(value: unknown): CampaignEntryRule[] {
  if (!Array.isArray(value)) return [];
  const strings = (input: unknown): string[] =>
    Array.isArray(input)
      ? input.filter((part): part is string => typeof part === "string")
      : [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      ...item,
      id: typeof item.id === "string" ? item.id : "",
      name: typeof item.name === "string" ? item.name : "Untitled trigger",
      type: item.type,
      enabled: item.enabled === true,
      accountIds: strings(item.accountIds),
      channel: typeof item.channel === "string" ? item.channel : "any",
      keywords: strings(item.keywords),
      keywordSource: item.keywordSource ?? "messages",
      postIds: strings(item.postIds),
      profileUrls: strings(item.profileUrls),
      signalTypes: strings(item.signalTypes),
      listIds: strings(item.listIds),
      eventName: item.eventName ?? "",
      qualification: {
        enabled: item.qualification?.enabled !== false,
        productId: item.qualification?.productId ?? "",
        minScore: item.qualification?.minScore ?? 70,
        text: typeof item.qualification?.text === "string" ? item.qualification.text : "",
        icpId: item.qualification?.icpId ?? null,
      },
      onMatch: item.onMatch ?? "review",
      onMismatch: item.onMismatch ?? "ignore",
    }));
}

export function entryRuleErrors(rule: CampaignEntryRule): string[] {
  const errors: string[] = [];
  if (!rule.id || !rule.name.trim()) errors.push("Give this trigger a name.");
  if (!ENTRY_TYPES.includes(rule.type))
    errors.push("This trigger type is no longer supported.");
  if (!["any", "linkedin", "email", "whatsapp", "instagram", "telegram", "sms"].includes(rule.channel)) errors.push("Choose a supported channel.");
  if (rule.type === "keyword_match" && !["messages", "comments", "integration"].includes(rule.keywordSource)) errors.push("Choose where keywords are monitored.");
  if ([rule.accountIds, rule.keywords, rule.postIds, rule.signalTypes, rule.listIds ?? []].some(values => values.length > 100 || values.some(value => value.length > 1000))) errors.push("Use at most 100 filters, each under 1,000 characters.");
  if (rule.type === "list_member_added") {
    if (!rule.listIds?.length) errors.push("Choose at least one lead list.");
    if (rule.listIds?.some(id => !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) errors.push("Choose valid lead lists.");
    if (rule.channel !== "any" || rule.accountIds.length) errors.push("List additions do not use receiving accounts or channel filters.");
  }
  if (rule.postIds.length > 20) errors.push("Watch at most 20 LinkedIn posts per trigger.");
  const profiles = rule.profileUrls ?? [];
  if (profiles.length > 10) errors.push("Watch at most 10 profiles or pages per trigger.");
  if (profiles.some((url) => !isEntryProfileUrl(url)))
    errors.push("Use LinkedIn profile or company page URLs, like linkedin.com/in/name or linkedin.com/company/name.");
  if (isAccountEntryRule(rule) && !rule.accountIds.length)
    errors.push("Choose at least one connected account.");
  if (isCommentEntryRule(rule) && !rule.postIds.length && !profiles.length)
    errors.push("Add a profile, company page or post to monitor.");
  if (rule.type === "keyword_match" && !rule.keywords.length)
    errors.push("Add at least one keyword or phrase.");
  if (rule.type === "integration_event" && !rule.eventName.trim())
    errors.push("Enter the event name your workflow will send.");
  if (rule.type === "reply_intent") {
    if (!["any", "email", "linkedin"].includes(rule.channel)) errors.push("Positive replies come from email or LinkedIn.");
    if (!rule.intents?.length) errors.push("Choose at least one reply type.");
    if ((rule.stepNumbers ?? []).some((n) => !Number.isInteger(n) || n < 1 || n > 50)) errors.push("Email numbers must be between 1 and 50.");
    if (rule.accountIds.length) errors.push("Positive replies do not use receiving accounts.");
  }
  if (rule.qualification.enabled) {
    const text = entryFitText(rule);
    if (text && text.length > 2000)
      errors.push("Keep the ICP description under 2,000 characters.");
    if (!text && !isLegacyScoreGate(rule))
      errors.push("Describe who should pass the ICP check, or start from a product or service.");
  }
  if (
    rule.type !== "connection_request" &&
    (rule.onMatch === "accept_and_enroll" || rule.onMismatch === "decline")
  )
    errors.push(
      "Invitation decisions are only available for connection requests.",
    );
  if (rule.type === "connection_request" && !rule.qualification.enabled)
    errors.push("Connection decisions require ICP verification.");
  return errors;
}

export function entryRulesErrors(rules: CampaignEntryRule[]): string[] {
  const active = rules.filter((rule) => rule.enabled);
  const errors = active.flatMap((rule) =>
    entryRuleErrors(rule).map((error) => `${rule.name || "Trigger"}: ${error}`),
  );
  if (rules.length > 20) errors.unshift("Use no more than 20 entry triggers per campaign.");
  if (new Set(rules.map(rule => rule.id)).size !== rules.length) errors.push("Each trigger must have a unique identity.");
  return errors;
}

export function entryAccountErrors(rules: CampaignEntryRule[], senderIds: string[], accounts?: { id: string; status: string }[]): string[] {
  return rules.filter(rule => rule.enabled).flatMap(rule => {
    if (!isAccountEntryRule(rule)) return [];
    const errors = [];
    if (rule.accountIds.some(id => !senderIds.includes(id))) errors.push(`${rule.name}: receiving accounts must also be campaign senders.`);
    if (accounts && rule.accountIds.some(id => !accounts.some(account => account.id === id && account.status === "active"))) errors.push(`${rule.name}: a receiving account is unavailable or disconnected.`);
    return errors;
  });
}

/** The plain-language ICP description, or null. */
export function entryFitText(rule: CampaignEntryRule): string | null {
  return rule.qualification.text?.trim() || null;
}

/** Saved before plain-language checks: product ICP score >= minScore. */
export function isLegacyScoreGate(rule: CampaignEntryRule): boolean {
  const q = rule.qualification;
  return (
    !entryFitText(rule) &&
    !!q.productId &&
    Number.isFinite(q.minScore) &&
    q.minScore >= 0 &&
    q.minScore <= 100
  );
}

export type EntryFitPreview = "match" | "no_match" | "unknown";

export function entryRuleSummary(rule: CampaignEntryRule): string {
  const fit = !rule.qualification.enabled
    ? "No ICP gate"
    : isLegacyScoreGate(rule)
      ? `ICP ≥ ${rule.qualification.minScore}`
      : "AI ICP check";
  const outcome =
    rule.onMatch === "review"
      ? "Review"
      : rule.onMatch === "accept_and_enroll"
        ? "Accept & enroll"
        : "Enroll";
  const watched = [
    rule.profileUrls?.length ? `${rule.profileUrls.length} profile${rule.profileUrls.length === 1 ? "" : "s"}` : "",
    rule.postIds.length ? `${rule.postIds.length} post${rule.postIds.length === 1 ? "" : "s"}` : "",
  ].filter(Boolean).join(" + ");
  const source = isCommentEntryRule(rule) && watched
    ? `${watched} · `
    : rule.type === "list_member_added"
    ? `${rule.listIds?.length ?? 0} list${rule.listIds?.length === 1 ? "" : "s"} · `
    : rule.type === "reply_intent"
      ? `${(rule.intents ?? []).map((i) => REPLY_INTENT_OPTIONS.find((o) => o.value === i)?.label ?? i).join(", ")}${rule.sequenceIds?.length ? ` · ${rule.sequenceIds.length} sequence${rule.sequenceIds.length === 1 ? "" : "s"}` : ""}${rule.stepNumbers?.length ? ` · email ${[...rule.stepNumbers].sort((a, b) => a - b).join("/")}` : ""} · `
      : "";
  return `${source}${fit} · ${outcome}`;
}

export function entryKeywordMatches(text: string, keywords: string[]): boolean {
  const normalized = text.normalize("NFKC").toLocaleLowerCase();
  const wordCharacter = /[\p{L}\p{N}_]/u;
  return keywords.some(word => {
    const phrase = word.trim().normalize("NFKC").toLocaleLowerCase();
    if (!phrase) return false;
    let offset = normalized.indexOf(phrase);
    while (offset !== -1) {
      const before = normalized[offset - 1] || "";
      const after = normalized[offset + phrase.length] || "";
      if ((!wordCharacter.test(phrase[0]) || !wordCharacter.test(before)) && (!wordCharacter.test(phrase[phrase.length - 1]) || !wordCharacter.test(after))) return true;
      offset = normalized.indexOf(phrase, offset + 1);
    }
    return false;
  });
}

export function previewEntryDecision(
  rule: CampaignEntryRule,
  text: string,
  score: number | null,
  fit: EntryFitPreview | null = null,
): string {
  if (!rule.enabled) return "Paused — this trigger will not run.";
  if (rule.keywords.length && !entryKeywordMatches(text, rule.keywords))
    return "No keyword match — event skipped.";
  if (rule.qualification.enabled && isLegacyScoreGate(rule)) {
    if (score == null || !Number.isFinite(score) || score < 0 || score > 100)
      return "Needs review — ICP information is missing.";
    if (score < rule.qualification.minScore)
      return rule.onMismatch === "decline"
        ? "Below threshold — decline the invitation."
        : "Below threshold — leave out of this campaign.";
  } else if (rule.qualification.enabled) {
    if (fit !== "match" && fit !== "no_match")
      return "Needs review — not enough information to tell if they fit.";
    if (fit === "no_match")
      return rule.onMismatch === "decline"
        ? "Not a fit — decline the invitation."
        : "Not a fit — leave out of this campaign.";
  }
  if (rule.onMatch === "review")
    return "Qualified — send to review before enrollment.";
  return rule.onMatch === "accept_and_enroll"
    ? "Qualified — accept the invitation and enroll."
    : "Qualified — enroll in this campaign.";
}
