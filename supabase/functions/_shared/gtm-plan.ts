export type AcquisitionPlaybookInput = { business?: string; category?: string; offer?: string; audience?: string; target?: number };
export type CampaignMotion = {
  key: string; kind: "outbound" | "inbound" | "activation";
  title: string; audience: string; trigger: string; source: string; qualification: string; offer: string; channel: string;
  cadence: string; kpi: string; readiness: string; stop: string; subject: string; opening: string; followup: string;
};
export type AcquisitionPlaybookPlan = {
  version: 1; slug: string; title: string; target: number; metric: string; audience: string; business: string; goal: string;
  math: string; assumptions: string; campaigns: CampaignMotion[];
};
const clean = (s: unknown, fallback = "", max = 240): string => typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0,max) || fallback : fallback;
function model(text: string): string | undefined {
  if (/\b(indie hacker|indie developer|solo developer|vibe cod(?:er|ing)|self-serve|self-service software|digital product)\b/.test(text)) return "product";
  if (/\b(?:software development|software engineering|saas marketing|saas consulting)\s+(?:agency|consultancy|consulting|services|firm)\b/.test(text)) return "service";
  if (/\b(ai|automation)\s+(agency|consultancy|consulting|services)\b/.test(text)) return "ai";
  if (/\b(saas|software|platform|b2b app|acquisition system|outreach system)\b/.test(text)) return "saas";
  if (/\b(recruitment|staffing|executive search|headhunt(?:ing|er)?|talent acquisition agency)\b/.test(text)) return "recruit";
  if (/\b(coaching|coach|mentor|expert practice)\b/.test(text)) return "coach";
  if (/\b(consultant|consultancy|consulting|advisory|advisor)\b/.test(text)) return "consult";
  if (/\b(agency|professional services|services firm|service business)\b/.test(text)) return "service";
  return undefined;
}
const models: Record<string,[string,string,string,number]> = {
  recruit:["recruitment-agency-growth","Recruitment client acquisition","qualified hiring-manager calls",5],
  ai:["ai-agency-10k-mrr","AI agency acquisition","qualified sales calls",5],
  product:["indie-first-100-customers","Product-led acquisition","trial or product signups",10],
  coach:["coach-strategy-call-calendar","Expert acquisition","qualified discovery calls",5],
  consult:["consultant-discovery-calls","Consultant acquisition","qualified strategy calls",5],
  saas:["founder-demo-machine","Founder-led acquisition engine","qualified demos",10],
  service:["service-business-retainers","Service business acquisition","qualified sales calls",5],
  default:["2026-gtm-playbook","B2B acquisition engine","qualified sales calls",5],
};
export function recommendAcquisitionPlaybook(input: AcquisitionPlaybookInput): AcquisitionPlaybookPlan {
  const business = clean(input.business,"Your business"), category = clean(input.category).toLowerCase(), offer = clean(input.offer,"your product or service",500);
  const audience = clean(input.audience,"decision-makers who can buy your offer");
  const ownOffer = offer.toLowerCase().split(/\b(?:for|serving|targeting|used by|designed for)\b/)[0];
  const isAca = /\bautomated client acquisition\b|automatedclientacquisition\.com/i.test(business) || /^aca\s*:/i.test(business);
  const kind = isAca ? "saas" : model(category) || model(ownOffer) || model(business.toLowerCase()) || "default";
  const [slug,title,metric,base] = models[kind];
  const target = Number.isInteger(input.target) && Number(input.target) >= 1 && Number(input.target) <= 200 ? Number(input.target) : base;
  const product = kind === "product";
  const goal = `${target} ${metric} in 30 days`;
  const conversion = product ? "qualified signups" : metric;
  const stop = "Stop on reply or opt-out; suppress customers, open deals, duplicates and unqualified contacts. Pause and inspect targeting/offer if 150 unique qualified contacts produce zero genuine interest.";
  const buyerProblem = kind==="recruit" ? "unfilled priority vacancies" : kind==="saas" || product ? "an active evaluation or replacement project" : kind==="ai" ? "a documented repetitive process or operational bottleneck" : kind==="coach" ? "a stated professional development goal" : "a publicly evidenced need relevant to the offer";
  const motion = (data: Partial<CampaignMotion> & Pick<CampaignMotion,"key"|"kind"|"title"|"trigger"|"source"|"offer"|"channel"|"subject"|"opening">): CampaignMotion => ({
    audience, qualification:`Decision-maker in ${audience}; verify a dated source and business fit. Do not infer private intent from a title alone.`,
    cadence:"Run continuously when ready; contact only reviewed, eligible buyers. Follow up after 2 and 5 business days if silent.",
    kpi:conversion, readiness:"Connect the relevant sender, verify source and contacts, review the offer and draft before activating.", stop,
    followup:"Would a short walkthrough of how this would work for your team be useful, or is this not a priority right now?", ...data
  });
  const trigger = isAca ? "A company is hiring GTM/SDR roles or has announced an expansion with a documented acquisition need." :
    kind==="recruit" ? "New or repeatedly listed vacancies in your specialization; check the actual job posting and hiring owner." :
    kind==="saas" || product ? "A public evaluation, hiring announcement or change in tooling relevant to the offer." :
    kind==="ai" ? "A public operational hiring push or workflow announcement that suggests a specific automation opportunity." :
    `A dated public indication of ${buyerProblem}.`;
  const direct = motion({key:"signal",kind:"outbound",title:isAca ? "Growth-triggered acquisition" : kind==="recruit" ? "Vacancy-triggered outreach" : "Signal-triggered acquisition",trigger,
    source:"ACA Signals / company career pages / permitted public announcements. Capture URL, date, reason, decision-maker.",
    offer:isAca ? "A tailored GTM campaign for the market they are hiring to reach" : `A relevant diagnostic or practical first step demonstrating ${offer}`,
    channel:"Email + LinkedIn where connected; one owner per contact",
    subject:isAca ? "your next GTM campaign" : kind==="recruit" ? "your open roles" : "a practical first step",
    opening:isAca ? "If you're building a new acquisition motion, would it be useful to see how a signal-driven campaign could work for the market you're targeting?" :
      `Would a practical walkthrough of how ${business} could address this in your team be useful? `});
  const capture = motion({key:"intent",kind:"inbound",title:"Capture buyers already researching",
    trigger:"A relevant buyer searches for a comparison, asks a question, or explicitly requests a resource.",
    source:"Buyer-intent search/GEO content, first-party guide requests and keyword comments on your own posts.",
    qualification:"Respond to the actual question or resource request; qualify fit and consent before outreach. Do not treat a visit as permission to contact.",
    offer:isAca ? "ACA Stack Check and relevant existing playbooks" : `A useful comparison, checklist or worked example about ${offer}`,
    channel:"Owned content + LinkedIn lead magnet",cadence:"Publish and replenish continuously. Deliver requested resource promptly; engage genuine replies immediately.",
    kpi:product?"attributed signups":"qualified inbound conversations",readiness:"Choose and verify an owned resource, connect the page/profile and configure the keyword trigger. Approve content before publication.",
    stop:"No unsolicited DM from passive site visits. No resource resends. Stop on opt-out; review delivery and qualified conversion weekly.",
    subject:"the resource you requested",opening:"Thanks for requesting the resource! What are you trying to improve in your acquisition process?"});
  const displacement = motion({key:"evaluation",kind:"outbound",title:isAca ? "Competitor displacement" : kind==="recruit" ? "Hard-to-fill role opportunities" : "Active solution evaluation",
    trigger:isAca ? "Explicit public interest in Clay, Lemlist, Smartlead, Apollo, Instantly or HeyReach. Interest alone is not evidence of a paid subscription." :
      kind==="recruit" ? "Repeated or specialist vacancies with evidence the company is still recruiting." :
      `Public request for recommendations, alternatives, or help with ${buyerProblem}.`,
    source:"Relevant public buyer discussions, competitor/category engagers where permitted, qualified company research. Record the exact evidence.",
    offer:isAca ? "Compare their actual stack using Stack Check; show a scoped ACA workflow without invented savings." : `An outcome-focused comparison or short tailored assessment of ${offer}`,
    channel:"Relevant LinkedIn engagement + verified business email where appropriate",
    subject:isAca ? "your acquisition stack" : "evaluating your options",
    opening:isAca ? "If you're comparing outbound tools, would you like to see how your current stack could work in one ACA workflow?" : `If you're evaluating options, would a short, specific comparison of ways to approach this be useful?`});
  const campaigns = product ? [capture,displacement,direct] : isAca ? [displacement,direct,capture] : [direct,displacement,capture];
  if(isAca) campaigns.push(motion({key:"activation",kind:"activation",title:"Turn existing signups into active customers",trigger:"A real workspace has been created but lacks its first approved campaign or paid activation.",source:"First-party ACA activation events and workspace status.",qualification:"Only existing account relationships; respect consent, prior contact and current subscription state.",offer:"Help activate their exact GTM campaigns in ACA, or a setup call if requested.",channel:"Existing-account lifecycle email or permitted founder check-in",cadence:"Respond to actual activation events; no blind bulk replay.",kpi:"first approved campaign and paid conversion",readiness:"Confirm exact account, state, permission and existing recovery automation; no duplicate enrollment.",stop:"Stop on activation, reply, opt-out or existing conversation; never change billing.",subject:"your ACA workspace",opening:"Would it help if I showed you how to put your acquisition campaigns into action in ACA?"}));
  const math = product ? `${target*100} relevant product visits × 1% signup = ${target} signups` : `${(target*200).toLocaleString("en-US")} unique qualified buyers reached × 1% qualified interest × 50% booked = ${target} calls`;
  return {version:1,slug,title,target,metric,audience,business,goal,math,assumptions:"Illustrative planning scenario, not measured performance. Set targets from verified reach, actual replies and available sender capacity. The motions run concurrently; count the same buyer once.",campaigns};
}
