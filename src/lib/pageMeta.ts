import { freeTools } from "@/data/freeTools";
import type { SEOOptions } from "@/hooks/useSEO";
import { SELF_HOSTED } from "@/config/site";

/**
 * Head metadata for the static marketing/utility routes that do not call useSEO
 * themselves. <RouteSEO /> (mounted once inside the router) looks the current
 * pathname up here, so the prerendered HTML and the client render agree and no
 * page falls back to the shared index.html title.
 *
 * Pages with their own useSEO (blog, playbooks, signals company, quote, book,
 * community, how-we-work, about) are deliberately NOT listed: two Helmet blocks
 * for one page would fight over the same tags.
 *
 * Titles get " | ACA" appended by useSEO (keep them under ~54 chars). `noindex`
 * routes are funnel steps, onboarding flows and duplicates that should never
 * compete with the canonical page for the same intent.
 */
export const PAGE_META: Record<string, SEOOptions> = {
  "/": {
    title: "ACA: AI client acquisition system. 3 days free.",
    absoluteTitle: true,
    description:
      "Cold email, LinkedIn, lead magnets and content, run by AI agents in one system you own. Bring your own API keys. Try it free for 3 days.",
  },
  "/pricing": {
    title: "Pricing: Operator $67/mo, White-label $297/mo",
    description:
      "Compare Operator at $67/month and White-label at $297/month. Bring your own keys, with no per-credit fees or markup on AI tokens. Provider usage costs extra.",
  },
  "/tools": {
    title: "5 Free B2B Lead Generation and Outreach Tools",
    description:
      "Build an ICP, check cold emails, detect marketing tools, improve LinkedIn headlines and estimate outbound ROI. No sign-up required.",
  },
  ...Object.fromEntries(freeTools.map(({slug, title, desc}) => [
    `/tools/${slug}`, { title, description: desc }
  ])),
  "/agents": {
    title: "Learn to build AI agents that run your business",
    description:
      "Learn to build AI agents, connect an Obsidian knowledge base, and package your work for clients. Follow the course plan from first setup to reusable agents.",
  },
  "/mcp": {
    title: "ACA MCP: connect ACA to any AI",
    description:
      "Connect ACA to Claude, ChatGPT or any MCP client and generate warm inbound and outbound leads straight from your prompts.",
  },
  "/mcp/commands": {
    title: "ACA Claude plugin: every command",
    description:
      "Browse ACA commands for Claude: cold email, LinkedIn automation, content, lead magnets, buying signals, mailbox infrastructure and integrations.",
  },
  "/developers": {
    title: "ACA API reference",
    description:
      "Create contacts, build lists, enroll leads and send messages with the ACA API. Full endpoint reference, authentication and examples.",
  },
  "/terms": {
    title: "Terms and conditions",
    description: "The terms and conditions for using Automated Client Acquisition (ACA).",
  },
  "/privacy": {
    title: "Privacy policy",
    description: "How Automated Client Acquisition (ACA) collects, uses and protects your data.",
  },
  "/support": {
    title: "Support",
    description:
      "Need a hand with Automated Client Acquisition? Contact the ACA team directly or browse answers to common questions.",
  },

  // Free lead-magnet landing pages
  "/free-hermes-linkedin-setter": {
    title: "Free LinkedIn appointment setter agent (Hermes)",
    description:
      "Get the Hermes LinkedIn appointment setter prompt and setup guide. Find buyers, draft conversations and book meetings, with your approval before messages send.",
  },
  "/free-google-maps-scraper": {
    title: "Free Google Maps scraper for local leads",
    description:
      "Get the free Google Maps lead scraper guide and Hermes setup. Find local businesses and decision-maker emails, then verify contacts before outreach.",
  },
  "/free-sec-form4-agent": {
    title: "Free SEC Form 4 agent: reach insider sellers",
    description:
      "Get prompts and a setup guide for a SEC Form 4 agent. Monitor insider stock sales in public EDGAR filings and prepare a scored research list.",
  },
  "/free-buying-signals-agent": {
    title: "Free buying signals agent for warm leads",
    description:
      "Get prompts and a setup guide for a buying signals agent. Choose the events to monitor and receive company alerts with a reason to reach out.",
  },
  "/free-reddit-engagement-agent": {
    title: "Free Reddit engagement agent for B2B buyers",
    description:
      "Exact prompts and a step-by-step guide for a Reddit agent that finds threads where buyers ask what to use and drafts replies in a real human voice.",
  },
  "/free-youtube-automation-agent": {
    title: "Free YouTube automation agent: a month of videos",
    description:
      "Exact prompts and a step-by-step guide for a YouTube agent that studies what already ranks in your niche, finds the gaps and writes a month of video scripts.",
  },
  "/free-seo-growth-agent": {
    title: "Free SEO growth agent: content and backlinks",
    description:
      "Exact prompts and a step-by-step guide for an SEO agent that writes content around what people search and goes and gets the backlinks itself.",
  },
  "/free-lead-pipeline-agent": {
    title: "Free lead pipeline agent: research and verify",
    description:
      "Get prompts and a setup guide for a lead pipeline agent. Research websites and LinkedIn, check buyer fit, verify emails and prepare contacts for outreach.",
  },
  "/free-carousel-factory-agent": {
    title: "Free carousel factory agent for TikTok, IG, LinkedIn",
    description:
      "Get prompts and a setup guide for a carousel agent. Turn a Telegram message or URL into on-brand slides and prepare content for your social channels.",
  },

  // Cold-traffic sales pages
  "/kit": {
    title: "Launch an AI agent that finds local leads",
    description:
      "Build an AI agent that finds local businesses on Google Maps and researches owners' emails. Follow the setup guide to prepare a lead list for outreach.",
  },
  "/studio": {
    title: "Launch an AI agent that fills a faceless channel",
    description:
      "Point an AI agent at one niche and it researches topics and writes a month of video scripts. No face, no editing experience, no audience needed.",
  },
  "/radar": {
    title: "Launch an AI agent that finds buyers ready to buy",
    description:
      "An AI agent that watches funding rounds, new sales leaders, hiring sprees and launches, and hands you warm companies with a real reason to talk.",
  },

  // Duplicates and utility flows: keep out of the index
  "/home-classic": { title: "ACA (classic home)", noindex: true },
  "/autopilot-classic": { title: "Autopilot (classic view)", noindex: true },
  "/autopilot": { title: "Autopilot", noindex: true },
  "/get-started": { title: "Get started", noindex: true },
  "/sandbox": { title: "Build your client acquisition plan", noindex: true },
  "/unsubscribe": { title: "Unsubscribe", noindex: true },
  "/kit/order": { title: "Order", noindex: true },
  "/kit/vault": { title: "Vault", noindex: true },
  "/kit/launch": { title: "Launch", noindex: true },
  "/kit/welcome": { title: "Welcome", noindex: true },
  "/studio/order": { title: "Order", noindex: true },
  "/studio/vault": { title: "Vault", noindex: true },
  "/studio/launch": { title: "Launch", noindex: true },
  "/studio/welcome": { title: "Welcome", noindex: true },
  "/radar/order": { title: "Order", noindex: true },
  "/radar/vault": { title: "Vault", noindex: true },
  "/radar/launch": { title: "Launch", noindex: true },
  "/radar/welcome": { title: "Welcome", noindex: true },
};

/** Onboarding wizard is per-playbook and per-user: never indexable. */
export function getPageMeta(pathname: string): SEOOptions | undefined {
  const path = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  // A self-hosted install has no marketing site: / opens the app, so it gets
  // the app's name rather than ACA Cloud's pricing headline.
  if (SELF_HOSTED && path === "/") return { title: "ACA", absoluteTitle: true, noindex: true };
  if (PAGE_META[path]) return PAGE_META[path];
  if (path.startsWith("/onboard/playbook/")) return { title: "Onboarding", noindex: true };
  return undefined;
}
