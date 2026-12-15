import { Helmet } from "react-helmet-async";
import { PUBLIC_SITE_URL } from "@/config/site";

const SITE_URL = PUBLIC_SITE_URL;
// One entity everywhere: the same name, @id, logo and profiles on every page,
// so search and AI answer engines tie every mention back to one company.
export const ORG_NAME = "Automated Client Acquisition";
export const ORG_ALTERNATE_NAME = "ACA";
export const ORG_ID = `${SITE_URL}/#organization`;
export const SOFTWARE_ID = `${SITE_URL}/#software`;
export const ORG_DESCRIPTION =
  "ACA (Automated Client Acquisition) is outbound and inbound client acquisition software for teams worldwide: cold email, LinkedIn outreach, buying signals, one inbox and AI content in one workspace, for $67 a month with unlimited seats, or free to self-host from its public source code.";
const ORG_SAME_AS = [
  "https://twitter.com/ACAXtreme",
  "https://github.com/Automated-Client-Acquisition",
  "https://www.skool.com/aca-xtreme",
];

const AUTHOR_PAGE = `${SITE_URL}/about/cedric-seguela`;
const AUTHOR_NAME = "Cedric Seguela";
const AUTHOR_SAME_AS = [
  "https://www.linkedin.com/in/cedricseguela/",
  "https://twitter.com/cedricseguela",
];

interface FAQItem {
  question: string;
  answer: string;
}

interface HowToStep {
  name: string;
  text: string;
}

interface BreadcrumbItem {
  name: string;
  url: string;
}

interface ItemListEntry {
  name: string;
  url: string;
  description?: string;
}

type StructuredDataProps =
  | { type: "Organization" }
  | {
      type: "SoftwareApplication";
      name: string;
      description: string;
      price?: string;
      offers?: { name: string; price: string; description: string }[];
    }
  | { type: "FAQPage"; faqs: FAQItem[] }
  | { type: "HowTo"; name: string; description: string; steps: HowToStep[] }
  | {
      type: "Article";
      headline: string;
      description: string;
      datePublished: string;
      dateModified?: string;
      author?: string;
      authorUrl?: string;
      authorSameAs?: string[];
      image?: string;
      url: string;
      wordCount?: number;
      articleSection?: string;
      keywords?: string[];
      speakable?: boolean;
    }
  | { type: "BreadcrumbList"; items: BreadcrumbItem[] }
  | { type: "Person"; name: string; jobTitle: string; description: string; image?: string; sameAs?: string[]; url: string }
  | {
      type: "ItemList";
      name: string;
      description?: string;
      items: ItemListEntry[];
      /** Unordered for lists that are not a ranking (e.g. the A-Z alternatives in a buyer's guide). */
      order?: "ascending" | "unordered";
    }
  | { type: "WebSite" };

function buildOrganization() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: ORG_NAME,
    alternateName: ORG_ALTERNATE_NAME,
    url: SITE_URL,
    logo: { "@type": "ImageObject", url: `${SITE_URL}/logo.svg` },
    sameAs: ORG_SAME_AS,
    description: ORG_DESCRIPTION,
    areaServed: "Worldwide",
    founder: { "@type": "Person", name: AUTHOR_NAME, url: AUTHOR_PAGE, sameAs: AUTHOR_SAME_AS },
  };
}

function buildWebSite() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: ORG_ALTERNATE_NAME,
    alternateName: ORG_NAME,
    url: SITE_URL,
    publisher: { "@id": ORG_ID },
    inLanguage: "en",
  };
}

function buildSoftwareApplication(name: string, description: string, price?: string, offers?: { name: string; price: string; description: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    ...(name === "ACA" ? { "@id": SOFTWARE_ID, alternateName: ORG_NAME, url: SITE_URL } : {}),
    name,
    description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    offers: offers?.length ? offers.map((offer) => ({
      "@type": "Offer",
      ...offer,
      priceCurrency: "USD",
      url: `${SITE_URL}/pricing`,
    })) : price ? { "@type": "Offer", price, priceCurrency: "USD", url: `${SITE_URL}/pricing` } : undefined,
    provider: {
      "@type": "Organization",
      "@id": ORG_ID,
      name: ORG_NAME,
      url: SITE_URL,
    },
  };
}

function buildFAQPage(faqs: FAQItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

function buildHowTo(name: string, description: string, steps: HowToStep[]) {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name,
    description,
    step: steps.map((step, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: step.name,
      text: step.text,
    })),
  };
}

function buildArticle(props: {
  headline: string;
  description: string;
  datePublished: string;
  dateModified?: string;
  author?: string;
  authorUrl?: string;
  authorSameAs?: string[];
  image?: string;
  url: string;
  wordCount?: number;
  articleSection?: string;
  keywords?: string[];
  speakable?: boolean;
}) {
  const isDefaultAuthor = !props.author || props.author === AUTHOR_NAME;
  const isCompanyAuthor = props.author === "ACA Team";
  const author = {
    "@type": isCompanyAuthor ? "Organization" : "Person",
    name: props.author ?? AUTHOR_NAME,
    url: props.authorUrl ?? (isCompanyAuthor ? `${SITE_URL}/about/aca-team` : isDefaultAuthor ? AUTHOR_PAGE : undefined),
    sameAs: props.authorSameAs ?? (isCompanyAuthor ? ORG_SAME_AS : isDefaultAuthor ? AUTHOR_SAME_AS : undefined),
  };

  const image = props.image
    ? {
        "@type": "ImageObject",
        url: props.image.startsWith("http") ? props.image : `${SITE_URL}${props.image}`,
      }
    : `${SITE_URL}/og-image-v3.png`;

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: props.headline,
    description: props.description,
    datePublished: props.datePublished,
    dateModified: props.dateModified ?? props.datePublished,
    author,
    publisher: {
      "@type": "Organization",
      "@id": ORG_ID,
      name: ORG_NAME,
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/logo.svg`,
      },
    },
    image,
    url: props.url,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": props.url,
    },
    inLanguage: "en-US",
  };

  if (props.wordCount) schema.wordCount = props.wordCount;
  if (props.articleSection) schema.articleSection = props.articleSection;
  if (props.keywords && props.keywords.length > 0) schema.keywords = props.keywords.join(", ");

  if (props.speakable !== false) {
    // Speakable Schema: tells Google Assistant + voice AI which selectors to read aloud.
    // Targets the lead paragraph and H2 headings (the LLM-extractable summary surface).
    schema.speakable = {
      "@type": "SpeakableSpecification",
      cssSelector: ["h1", "p.lead", ".direct-answer", ".tldr"],
    };
  }

  return schema;
}

function buildBreadcrumbList(items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url.startsWith("http") ? item.url : `${SITE_URL}${item.url}`,
    })),
  };
}

function buildPerson(props: { name: string; jobTitle: string; description: string; image?: string; sameAs?: string[]; url: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: props.name,
    jobTitle: props.jobTitle,
    description: props.description,
    url: props.url.startsWith("http") ? props.url : `${SITE_URL}${props.url}`,
    image: props.image ? (props.image.startsWith("http") ? props.image : `${SITE_URL}${props.image}`) : undefined,
    sameAs: props.sameAs,
    worksFor: {
      "@type": "Organization",
      name: ORG_NAME,
      url: SITE_URL,
    },
  };
}

function buildItemList(props: { name: string; description?: string; items: ItemListEntry[]; order?: "ascending" | "unordered" }) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: props.name,
    description: props.description,
    ...(props.order === "unordered" ? { itemListOrder: "https://schema.org/ItemListUnordered" } : {}),
    numberOfItems: props.items.length,
    itemListElement: props.items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      url: item.url.startsWith("http") ? item.url : `${SITE_URL}${item.url}`,
      ...(item.description ? { description: item.description } : {}),
    })),
  };
}

export function StructuredData(props: StructuredDataProps) {
  let schema: object;

  switch (props.type) {
    case "Organization":
      schema = buildOrganization();
      break;
    case "SoftwareApplication":
      schema = buildSoftwareApplication(props.name, props.description, props.price, props.offers);
      break;
    case "FAQPage":
      schema = buildFAQPage(props.faqs);
      break;
    case "HowTo":
      schema = buildHowTo(props.name, props.description, props.steps);
      break;
    case "Article":
      schema = buildArticle(props);
      break;
    case "BreadcrumbList":
      schema = buildBreadcrumbList(props.items);
      break;
    case "Person":
      schema = buildPerson(props);
      break;
    case "ItemList":
      schema = buildItemList(props);
      break;
    case "WebSite":
      schema = buildWebSite();
      break;
  }

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(schema).replace(/</g, "\\u003c")}</script>
    </Helmet>
  );
}
