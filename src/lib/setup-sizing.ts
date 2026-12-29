/**
 * Sizes a workspace's sending setup from meetings-per-month goals. Email and
 * LinkedIn are separate channels with separate funnels, so each has its own
 * goal and its own step conversions; one never sizes the other.
 *
 * Email: people reached → replies → positive → meetings. Capacity follows the
 * bulk Microsoft 365 model: one tenant is one domain with about 50 inboxes
 * sending 5 a day, so 250 sends a day. No setup goes below 30 domains.
 *
 * LinkedIn: invitations → accepted → replies → positive → meetings. Each
 * account sends 10 invitations a day (the default sender limit).
 */
export interface EmailAssumptions {
  /** Replies per person reached, in percent. */
  replyPct: number;
  /** Positive replies per reply, in percent. */
  positivePct: number;
  /** Meetings per positive reply, in percent. */
  meetingPct: number;
  /** Emails each person receives across the sequence. */
  emailsPerLead: number;
  /** Sending days in a month. */
  sendingDays: number;
}

export interface LinkedinAssumptions {
  /** Invitations accepted, in percent. */
  acceptPct: number;
  /** Replies per accepted invitation, in percent. */
  replyPct: number;
  /** Positive replies per reply, in percent. */
  positivePct: number;
  /** Meetings per positive reply, in percent. */
  meetingPct: number;
  /** Sending days in a month. */
  sendingDays: number;
}

export const DEFAULT_EMAIL_ASSUMPTIONS: EmailAssumptions = {
  replyPct: 2,
  positivePct: 30,
  meetingPct: 50,
  emailsPerLead: 3,
  sendingDays: 22,
};

export const DEFAULT_LINKEDIN_ASSUMPTIONS: LinkedinAssumptions = {
  acceptPct: 30,
  replyPct: 15,
  positivePct: 30,
  meetingPct: 50,
  sendingDays: 22,
};

export const MIN_EMAIL_DOMAINS = 30;
export const INBOXES_PER_TENANT = 100;
export const SENDS_PER_INBOX = 5;
export const SENDS_PER_TENANT = INBOXES_PER_TENANT * SENDS_PER_INBOX;
export const LINKEDIN_INVITES_PER_SENDER = 10;
export const TENANT_PRICE_MONTHLY = 12.5;
export const TENANT_MONTHLY_RATE = `$${TENANT_PRICE_MONTHLY.toFixed(2)}/month`;

// A rate of 0 would mean no volume is ever enough; floor each at 0.1%.
const pct = (v: number) => Math.max(0.1, v) / 100;

export interface EmailSizing {
  leadsPerMonth: number;
  leadsPerDay: number;
  emailsPerDay: number;
  /** Tenants (domains) the goal alone needs. */
  domainsForGoal: number;
  /** What we recommend: the goal, never below the 30-domain floor. */
  domainsTarget: number;
  /** Sends a day the recommended setup can carry. */
  sendsPerDayTarget: number;
}

export function sizeEmail(meetingsPerMonth: number, a: EmailAssumptions = DEFAULT_EMAIL_ASSUMPTIONS): EmailSizing {
  const meetings = Math.max(0, meetingsPerMonth);
  const days = Math.max(1, a.sendingDays);
  const leadsPerMonth = Math.ceil(meetings / (pct(a.replyPct) * pct(a.positivePct) * pct(a.meetingPct)));
  const emailsPerDay = Math.ceil((leadsPerMonth * Math.max(1, a.emailsPerLead)) / days);
  const domainsForGoal = Math.ceil(emailsPerDay / SENDS_PER_TENANT);
  const domainsTarget = Math.max(MIN_EMAIL_DOMAINS, domainsForGoal);
  return {
    leadsPerMonth,
    leadsPerDay: Math.ceil(leadsPerMonth / days),
    emailsPerDay,
    domainsForGoal,
    domainsTarget,
    sendsPerDayTarget: domainsTarget * SENDS_PER_TENANT,
  };
}

export interface LinkedinSizing {
  invitesPerMonth: number;
  invitesPerDay: number;
  /** LinkedIn accounts needed; 0 when there is no LinkedIn goal. */
  senders: number;
}

export function sizeLinkedin(meetingsPerMonth: number, a: LinkedinAssumptions = DEFAULT_LINKEDIN_ASSUMPTIONS): LinkedinSizing {
  const meetings = Math.max(0, meetingsPerMonth);
  const days = Math.max(1, a.sendingDays);
  const invitesPerMonth = Math.ceil(meetings / (pct(a.acceptPct) * pct(a.replyPct) * pct(a.positivePct) * pct(a.meetingPct)));
  const invitesPerDay = Math.ceil(invitesPerMonth / days);
  return { invitesPerMonth, invitesPerDay, senders: Math.ceil(invitesPerDay / LINKEDIN_INVITES_PER_SENDER) };
}
