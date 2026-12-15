/**
 * US carrier registration (A2P 10DLC, toll-free verification) run from ACA on the
 * customer's own Twilio account. The twilio-onboarding edge function holds the
 * authoritative checks (formProblems there); this copy drives the wizard's live hints.
 */

export type RegistrationKind = "a2p_10dlc" | "toll_free";
export type BrandType = "low_volume_standard" | "standard";

export interface RegistrationForm {
  business: {
    legalName: string; businessType: string; industry: string; ein: string; website: string;
    companyType: string; stockExchange: string; stockTicker: string;
  };
  contact: { firstName: string; lastName: string; email: string; phone: string; title: string; jobPosition: string };
  address: { street: string; city: string; region: string; postalCode: string; country: string };
  notificationEmail: string;
  campaign: {
    usecase: string; description: string; messageFlow: string; samples: string[];
    hasEmbeddedLinks: boolean; hasEmbeddedPhone: boolean; privacyPolicyUrl: string; termsUrl: string;
  };
  tollfree: { useCaseCategories: string[]; optInType: string; optInImageUrls: string[]; messageVolume: string };
}

export const BUSINESS_TYPES = [
  "Corporation", "Limited Liability Corporation", "Partnership", "Co-operative", "Non-profit Corporation",
];

export const COMPANY_TYPES = [
  { value: "private", label: "Private company" },
  { value: "public", label: "Publicly traded" },
  { value: "non-profit", label: "Non-profit" },
  { value: "government", label: "Government" },
];

export const INDUSTRIES = [
  "PROFESSIONAL_SERVICES", "TECHNOLOGY", "ONLINE", "REAL_ESTATE", "CONSTRUCTION", "HEALTHCARE", "FINANCIAL",
  "INSURANCE", "LEGAL", "EDUCATION", "RETAIL", "HOSPITALITY", "FOOD_AND_BEVERAGE", "AUTOMOTIVE", "MANUFACTURING",
  "MEDIA", "TRANSPORTATION", "TRAVEL", "ENERGY", "CONSUMER", "AGRICULTURE", "TELECOMMUNICATIONS", "ENGINEERING",
  "GOVERNMENT", "RELIGION",
].map((value) => ({ value, label: value.toLowerCase().replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) }));

export const JOB_POSITIONS = ["CEO", "Director", "GM", "VP", "CFO", "General Counsel", "Other"];

export const USE_CASES: { value: string; label: string; detail: string }[] = [
  { value: "LOW_VOLUME", label: "Low volume, mixed", detail: "Under about 6,000 texts a day across a few purposes. Cheapest." },
  { value: "MIXED", label: "Mixed", detail: "Several purposes, e.g. follow-ups and reminders." },
  { value: "MARKETING", label: "Marketing", detail: "Promotions and offers." },
  { value: "CUSTOMER_CARE", label: "Customer care", detail: "Answering customers and account support." },
];

export const TOLLFREE_CATEGORIES = [
  { value: "CUSTOMER_CARE", label: "Customer care" },
  { value: "MARKETING", label: "Marketing" },
  { value: "ACCOUNT_NOTIFICATIONS", label: "Account notifications" },
  { value: "EVENTS", label: "Events" },
  { value: "DELIVERY_NOTIFICATIONS", label: "Delivery notifications" },
];

export const OPT_IN_TYPES = [
  { value: "WEB_FORM", label: "Website form" },
  { value: "VERBAL", label: "Verbally (call or meeting)" },
  { value: "VIA_TEXT", label: "They texted us first" },
  { value: "PAPER_FORM", label: "Paper form" },
  { value: "MOBILE_QR_CODE", label: "QR code" },
];

export const MESSAGE_VOLUMES = ["10", "100", "1,000", "10,000", "100,000", "250,000"];

/** Twilio's published fees (charged to the customer's Twilio account). Check Twilio's pricing page for changes. */
export function registrationFees(kind: RegistrationKind, brandType: BrandType, usecase: string): string[] {
  if (kind === "toll_free") return ["No registration fee for toll-free verification. Normal per-message carrier fees apply."];
  return [
    brandType === "standard" ? "Brand registration: $46 once (includes secondary vetting)" : "Brand registration: $4.50 once",
    "Campaign vetting: $15 once, not refunded if carriers reject the campaign",
    usecase === "LOW_VOLUME" ? "Campaign: $1.50 a month" : "Campaign: $10 a month",
  ];
}

export function emptyForm(): RegistrationForm {
  return {
    business: { legalName: "", businessType: "", industry: "", ein: "", website: "", companyType: "private", stockExchange: "", stockTicker: "" },
    contact: { firstName: "", lastName: "", email: "", phone: "", title: "", jobPosition: "" },
    address: { street: "", city: "", region: "", postalCode: "", country: "US" },
    notificationEmail: "",
    campaign: {
      usecase: "LOW_VOLUME", description: "", messageFlow: "", samples: ["", ""],
      hasEmbeddedLinks: false, hasEmbeddedPhone: false, privacyPolicyUrl: "", termsUrl: "",
    },
    tollfree: { useCaseCategories: ["CUSTOMER_CARE"], optInType: "", optInImageUrls: [""], messageVolume: "1,000" },
  };
}

/** Starting copy for the messages step. The opt-in part has to be filled in truthfully by the user. */
export function draftCopy(businessName: string): Pick<RegistrationForm["campaign"], "description" | "messageFlow" | "samples"> {
  const name = businessName.trim() || "[business name]";
  return {
    description: `${name} texts people who asked to hear from us, to arrange calls, answer questions about our services and follow up on their enquiry.`,
    messageFlow: `[describe exactly where and how people give their number and agree to texts from ${name}, e.g. "an unticked checkbox on our contact form at https://… that reads: I agree to receive text messages from ${name}. Msg & data rates may apply. Reply STOP to opt out."]`,
    samples: [
      `Hi [first name], it's [your name] from ${name}. Thanks for getting back to me. What day suits you for a quick call? Reply STOP to opt out.`,
      `Hi [first name], [your name] at ${name} here, following up on [topic]. Is now still a good time to talk? Reply STOP to opt out.`,
    ],
  };
}

const SHORTENERS = /\b(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at)\b/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const blank = (v: string | undefined) => !v || !v.trim();
const isUrl = (v: string | undefined) => {
  if (blank(v)) return false;
  try {
    return ["http:", "https:"].includes(new URL(v!).protocol);
  } catch {
    return false;
  }
};

export type WizardSection = "business" | "contact" | "messages";

/** Live problems per wizard section (the server re-checks on submit). */
export function formProblems(kind: RegistrationKind, f: RegistrationForm): Record<WizardSection, string[]> {
  const out: Record<WizardSection, string[]> = { business: [], contact: [], messages: [] };
  const b = f.business, c = f.contact, a = f.address, camp = f.campaign;
  if (blank(b.legalName)) out.business.push("Legal business name is required");
  if (!/^\d{2}-?\d{7}$/.test(b.ein.trim())) out.business.push("EIN should look like 12-3456789");
  if (!isUrl(b.website)) out.business.push("Website must be a full URL (https://…)");
  if (kind === "a2p_10dlc") {
    if (blank(b.businessType)) out.business.push("Business type is required");
    if (blank(b.industry)) out.business.push("Industry is required");
    if (b.companyType === "public" && (blank(b.stockExchange) || blank(b.stockTicker))) {
      out.business.push("Public companies need the stock exchange and ticker");
    }
  }
  if (blank(c.firstName) || blank(c.lastName)) out.contact.push("Contact first and last name are required");
  if (!EMAIL.test(c.email)) out.contact.push("Contact email is invalid");
  if (c.phone.replace(/\D/g, "").length < 10) out.contact.push("Contact phone is invalid");
  if (kind === "a2p_10dlc" && (blank(c.title) || blank(c.jobPosition))) out.contact.push("Contact title and job position are required");
  if (blank(a.street) || blank(a.city) || blank(a.region) || blank(a.postalCode)) out.contact.push("Full business address is required");
  if (!EMAIL.test(f.notificationEmail)) out.contact.push("Notification email is invalid");

  const samples = camp.samples.map((s) => s.trim()).filter(Boolean);
  if (camp.description.trim().length < 40) out.messages.push("Describe what you text people about (at least 40 characters)");
  if (camp.messageFlow.trim().length < 40) out.messages.push("Explain how people agree to get texts (at least 40 characters)");
  if (camp.messageFlow.includes("[describe")) out.messages.push("Replace the [describe …] part with how people actually opt in");
  if (kind === "a2p_10dlc") {
    if (samples.length < 2 || samples.length > 5) out.messages.push("Add 2 to 5 sample messages");
    if (!isUrl(camp.privacyPolicyUrl)) out.messages.push("Privacy policy URL is required");
  } else if (samples.length < 1) {
    out.messages.push("Add a sample message");
  }
  samples.forEach((s, i) => {
    if (s.length < 20) out.messages.push(`Sample ${i + 1} is too short (20 characters minimum)`);
    if (SHORTENERS.test(s)) out.messages.push(`Sample ${i + 1} uses a link shortener; carriers reject those`);
  });
  const name = b.legalName.trim().toLowerCase().split(/\s+/)[0];
  if (name && samples.length && !samples.some((s) => s.toLowerCase().includes(name))) {
    out.messages.push("At least one sample must include your business name");
  }
  if (samples.length && !samples.some((s) => /\bstop\b/i.test(s))) out.messages.push('At least one sample should say "Reply STOP to opt out"');
  if (kind === "toll_free") {
    const t = f.tollfree;
    if (!t.useCaseCategories.length) out.messages.push("Pick at least one use case category");
    if (blank(t.optInType)) out.messages.push("Pick how people opt in");
    if (!t.optInImageUrls.some(isUrl)) out.messages.push("Add a link to a screenshot of your opt-in");
  }
  return out;
}

export const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  submitting: "Submitting",
  in_review: "In review",
  action_needed: "Needs your attention",
  approved: "Approved",
  failed: "Rejected",
  cancelled: "Cancelled",
};

export const STEP_LABELS: Record<string, string> = {
  profile: "Business profile",
  a2p_profile: "Messaging profile",
  brand: "Brand review",
  messaging_service: "Messaging service",
  campaign: "Campaign review",
  numbers: "Adding numbers",
  tollfree: "Toll-free verification",
  done: "Done",
};
