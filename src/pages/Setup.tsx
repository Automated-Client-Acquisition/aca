import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Database, ExternalLink, Inbox, KeyRound, Linkedin, Loader2,
  Rocket, Target, Terminal,
} from "lucide-react";
import { toast } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ConnectMailboxDialog } from "@/components/email/ConnectMailboxDialog";
import { AddApiKeyDialog } from "@/components/settings/AddApiKeyDialog";
import { LiveSenderTrialModal } from "@/components/billing/LiveSenderTrialModal";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useApiKeys } from "@/hooks/useApiKeys";
import { useUnipileAccounts } from "@/hooks/useUnipileAccounts";
import { useClaudeConnection, useEmailCapacity, type ClaudeConnection } from "@/hooks/useSetupProgress";
import { useConnectUnipileAccount } from "@/hooks/useConnectUnipileAccount";
import { DATA_PROVIDER_LINKS } from "@/config/data-provider-links";
import { MCP_CONNECTOR_URL } from "@/config/site";
import {
  DEFAULT_EMAIL_ASSUMPTIONS, DEFAULT_LINKEDIN_ASSUMPTIONS, INBOXES_PER_TENANT, LINKEDIN_INVITES_PER_SENDER,
  MIN_EMAIL_DOMAINS, SENDS_PER_TENANT, TENANT_PRICE_MONTHLY, sizeEmail, sizeLinkedin,
  type EmailAssumptions, type EmailSizing, type LinkedinAssumptions, type LinkedinSizing,
} from "@/lib/setup-sizing";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: "goal", label: "Your goal", icon: Target },
  { id: "inboxes", label: "Inboxes", icon: Inbox },
  { id: "senders", label: "LinkedIn senders", icon: Linkedin },
  { id: "data", label: "Data keys", icon: Database },
  { id: "claude", label: "Run it from Claude", icon: Terminal },
  { id: "ready", label: "Ready", icon: Rocket },
] as const;
type StepId = (typeof STEPS)[number]["id"];

const DATA_PROVIDERS = [
  { id: "quickenrich", name: "QuickEnrich", what: "Finds people by role and company, with verified work emails and phones." },
  { id: "moltsets", name: "MoltSets", what: "Turns LinkedIn profiles into business emails." },
  { id: "blitzapi", name: "Blitz", what: "Searches people and companies, finds work emails, and finds companies by the jobs they post." },
  { id: "getleads", name: "GetLeads", what: "500M+ contacts and companies, local businesses from Google Maps, and funding signals." },
  { id: "apify", name: "Apify", what: "Scrapes the rest: post engagers, Google Maps, directories, any website." },
] as const;

const nf = new Intl.NumberFormat("en-US");
const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** Email and LinkedIn are separate channels: each has its own goal and funnel. */
interface SavedGoal {
  emailMeetings: number;
  linkedinMeetings: number;
  email: EmailAssumptions;
  linkedin: LinkedinAssumptions;
}

const DEFAULT_GOAL: SavedGoal = {
  emailMeetings: 10,
  linkedinMeetings: 5,
  email: DEFAULT_EMAIL_ASSUMPTIONS,
  linkedin: DEFAULT_LINKEDIN_ASSUMPTIONS,
};

function loadGoal(orgId?: string): SavedGoal {
  try {
    const raw = orgId ? localStorage.getItem(`aca:setup-goals:${orgId}`) : null;
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedGoal>;
      return {
        emailMeetings: parsed.emailMeetings ?? DEFAULT_GOAL.emailMeetings,
        linkedinMeetings: parsed.linkedinMeetings ?? DEFAULT_GOAL.linkedinMeetings,
        email: { ...DEFAULT_EMAIL_ASSUMPTIONS, ...parsed.email },
        linkedin: { ...DEFAULT_LINKEDIN_ASSUMPTIONS, ...parsed.linkedin },
      };
    }
  } catch { /* optional */ }
  return DEFAULT_GOAL;
}

export default function Setup() {
  const { currentOrganization } = useAuth();
  const orgId = currentOrganization?.id;
  const [params, setParams] = useSearchParams();
  const step = (STEPS.find((s) => s.id === params.get("step"))?.id ?? "goal") as StepId;
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const go = (id: StepId) => { setParams({ step: id }, { replace: false }); window.scrollTo({ top: 0 }); };

  const [goal, setGoal] = useState<SavedGoal>(() => loadGoal(orgId));
  useEffect(() => { setGoal(loadGoal(orgId)); }, [orgId]);
  useEffect(() => {
    if (!orgId) return;
    try { localStorage.setItem(`aca:setup-goals:${orgId}`, JSON.stringify(goal)); } catch { /* optional */ }
  }, [goal, orgId]);
  const emailSizing = useMemo(() => sizeEmail(goal.emailMeetings, goal.email), [goal]);
  const linkedinSizing = useMemo(() => sizeLinkedin(goal.linkedinMeetings, goal.linkedin), [goal]);

  const { data: email } = useEmailCapacity();
  const { data: unipile } = useUnipileAccounts();
  const { data: apiKeys } = useApiKeys();
  const { data: claude } = useClaudeConnection();
  const claudeConnected = !!claude?.mcp || !!claude?.cli;
  const linkedinActive = (unipile?.linkedinAccounts ?? []).filter((a) => a.status === "active").length;
  const validKeys = new Set((apiKeys ?? []).filter((k) => k.is_valid).map((k) => k.provider as string));
  const savedKeys = new Set((apiKeys ?? []).map((k) => k.provider as string));
  const dataKeys = DATA_PROVIDERS.filter((p) => validKeys.has(p.id)).length;

  const { data: onboardingTableId } = useQuery({
    queryKey: ["setup-onboarding-table", orgId],
    queryFn: async () => {
      const { data } = await supabase.from("lead_lists").select("id")
        .eq("organization_id", orgId!).eq("source_type", "table").eq("source_config->>built_by", "onboarding")
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      return (data as { id: string } | null)?.id ?? null;
    },
    enabled: !!orgId,
  });

  const done: Record<StepId, boolean> = {
    goal: goal.emailMeetings + goal.linkedinMeetings > 0,
    inboxes: (email?.domains ?? 0) >= emailSizing.domainsTarget,
    senders: linkedinActive >= linkedinSizing.senders,
    data: dataKeys > 0 && validKeys.has("apify"),
    claude: claudeConnected,
    ready: false,
  };

  return (
    <AppLayout hideActivationChecklist header={<div className="ml-auto"><UserProfileMenu /></div>}>
      <div className="container max-w-5xl py-6 space-y-6">
        <PageHeader
          icon={Rocket}
          title="Set up sending"
          description="Your leads and drafts are ready. This gets them sent: inboxes, LinkedIn senders and your own data keys, sized to the meetings you want, then Claude to run it all."
        />

        <div className="grid gap-6 md:grid-cols-[200px_1fr]">
          <nav aria-label="Setup steps" className="flex gap-1 overflow-x-auto md:flex-col">
            {STEPS.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => go(s.id)}
                aria-current={s.id === step ? "step" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm transition-colors",
                  s.id === step ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/60",
                )}
              >
                <span className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-full border text-[11px]",
                  done[s.id] ? "border-emerald-600 bg-emerald-600 text-white" : "border-border",
                )}>
                  {done[s.id] ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                {s.label}
              </button>
            ))}
          </nav>

          <section className="min-w-0 space-y-6">
            {step === "goal" && <GoalStep goal={goal} setGoal={setGoal} emailSizing={emailSizing} linkedinSizing={linkedinSizing} />}
            {step === "inboxes" && <InboxesStep sizing={emailSizing} email={email} />}
            {step === "senders" && (
              <SendersStep sizing={linkedinSizing} meetings={goal.linkedinMeetings} active={linkedinActive} hasOwnKey={!!unipile?.hasV2Key || !!unipile?.hasBYOK} />
            )}
            {step === "data" && <DataStep validKeys={validKeys} savedKeys={savedKeys} />}
            {step === "claude" && <ClaudeStep connection={claude} />}
            {step === "ready" && (
              <ReadyStep
                emailSizing={emailSizing}
                linkedinSizing={linkedinSizing}
                email={email}
                linkedinActive={linkedinActive}
                dataKeys={dataKeys}
                hasApify={validKeys.has("apify")}
                claudeConnected={claudeConnected}
                tableId={onboardingTableId ?? null}
              />
            )}

            {step !== "ready" && (
              <div className="flex items-center justify-between border-t pt-4">
                <Button variant="outline" onClick={() => go(STEPS[Math.max(0, stepIndex - 1)].id)} disabled={stepIndex === 0}>
                  <ArrowLeft className="mr-1.5 h-4 w-4" />Back
                </Button>
                <Button variant="cta" onClick={() => go(STEPS[stepIndex + 1].id)}>
                  Next: {STEPS[stepIndex + 1].label}<ArrowRight className="ml-1.5 h-4 w-4" />
                </Button>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppLayout>
  );
}

// ─── Steps ──────────────────────────────────────────────────────────────────

type Email = ReturnType<typeof useEmailCapacity>["data"];

function StepTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {children && <p className="text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card px-3 py-2.5">
      <div className="text-xs leading-tight text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Meter({ label, have, need, unit }: { label: string; have: number; need: number; unit: string }) {
  const pct = need > 0 ? Math.min(100, Math.round((have / need) * 100)) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          <span className={cn("font-semibold", have >= need ? "text-emerald-600" : "text-foreground")}>{nf.format(have)}</span> of {nf.format(need)} {unit}
        </span>
      </div>
      <Progress value={pct} className={cn("h-2", have >= need ? "[&>div]:bg-emerald-600" : "[&>div]:bg-amber-500")} />
    </div>
  );
}

function GoalStep(props: {
  goal: SavedGoal; setGoal: (g: SavedGoal) => void; emailSizing: EmailSizing; linkedinSizing: LinkedinSizing;
}) {
  const { goal, setGoal, emailSizing, linkedinSizing } = props;
  const factors = [
    { name: "Relevancy", state: "Done", text: "Your table holds people who match the buyer we read from your website." },
    { name: "Personalisation", state: "Done", text: "Every message is written for the person and their company, not merged into a template." },
    { name: "Offer", state: "Done", text: "Taken from your website. Sharpen it in your workflow when you want." },
    { name: "Volume", state: "This page", text: "Enough inboxes and LinkedIn accounts to reach enough of the right people." },
  ];
  const meetingsInput = (id: string, value: number, onChange: (n: number) => void) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Meetings a month</Label>
      <Input
        id={id}
        type="number"
        min={0}
        max={1000}
        className="w-28"
        value={value}
        onChange={(e) => onChange(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))}
      />
    </div>
  );
  return (
    <>
      <StepTitle title="Results come from four things">
        Relevancy, personalisation, offer and volume. Your preview already covers the first three. Volume is what this setup sizes, from the meetings you want on each channel.
      </StepTitle>
      <div className="grid gap-3 sm:grid-cols-2">
        {factors.map((f) => (
          <div key={f.name} className="rounded-lg border bg-card p-4">
            <div className="flex items-center justify-between">
              <span className="font-medium">{f.name}</span>
              <span className={cn("text-xs", f.state === "Done" ? "text-emerald-600" : "text-amber-600")}>{f.state}</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2"><Inbox className="h-4 w-4 text-muted-foreground" /><h3 className="font-semibold">Email</h3></div>
          {meetingsInput("email-meetings", goal.emailMeetings, (n) => setGoal({ ...goal, emailMeetings: n }))}
          <div className="grid grid-cols-3 gap-3">
            <Stat label="People a month" value={nf.format(emailSizing.leadsPerMonth)} />
            <Stat label="Emails a day" value={nf.format(emailSizing.emailsPerDay)} />
            <Stat label="Domains" value={nf.format(emailSizing.domainsTarget)} />
          </div>
          <p className="text-sm text-muted-foreground">
            {emailSizing.domainsForGoal < MIN_EMAIL_DOMAINS ? `Your goal needs ${emailSizing.domainsForGoal}. ` : ""}
            Every setup starts at {MIN_EMAIL_DOMAINS} domains: spread that wide, each domain sends little, stays out of spam and leaves room to grow.
          </p>
          <Assumptions
            fields={[
              ["replyPct", "Reply rate", "% of people reached"],
              ["positivePct", "Positive replies", "% of replies"],
              ["meetingPct", "Meetings booked", "% of positive replies"],
              ["emailsPerLead", "Emails per person", "across the sequence"],
              ["sendingDays", "Sending days", "a month"],
            ]}
            values={goal.email}
            onChange={(email) => setGoal({ ...goal, email: email as EmailAssumptions })}
            onReset={() => setGoal({ ...goal, email: DEFAULT_EMAIL_ASSUMPTIONS })}
          />
        </div>

        <div className="rounded-lg border bg-card p-5 space-y-4">
          <div className="flex items-center gap-2"><Linkedin className="h-4 w-4 text-muted-foreground" /><h3 className="font-semibold">LinkedIn</h3></div>
          {meetingsInput("linkedin-meetings", goal.linkedinMeetings, (n) => setGoal({ ...goal, linkedinMeetings: n }))}
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Invitations a month" value={nf.format(linkedinSizing.invitesPerMonth)} />
            <Stat label="Invitations a day" value={nf.format(linkedinSizing.invitesPerDay)} />
            <Stat label="LinkedIn accounts" value={nf.format(linkedinSizing.senders)} />
          </div>
          <p className="text-sm text-muted-foreground">
            Each LinkedIn account sends {LINKEDIN_INVITES_PER_SENDER} invitations a day, so volume comes from the number of accounts.
          </p>
          <Assumptions
            fields={[
              ["acceptPct", "Accepted", "% of invitations"],
              ["replyPct", "Reply rate", "% of accepted"],
              ["positivePct", "Positive replies", "% of replies"],
              ["meetingPct", "Meetings booked", "% of positive replies"],
              ["sendingDays", "Sending days", "a month"],
            ]}
            values={goal.linkedin}
            onChange={(linkedin) => setGoal({ ...goal, linkedin: linkedin as LinkedinAssumptions })}
            onReset={() => setGoal({ ...goal, linkedin: DEFAULT_LINKEDIN_ASSUMPTIONS })}
          />
        </div>
      </div>
    </>
  );
}

function Assumptions<T extends object>(props: {
  fields: ReadonlyArray<readonly [keyof T & string, string, string]>;
  values: T;
  onChange: (v: T) => void;
  onReset: () => void;
}) {
  const { fields, values, onChange, onReset } = props;
  const record = values as Record<string, number>;
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
        Assumptions <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        <div className="grid grid-cols-2 gap-3">
          {fields.map(([key, label, unit]) => (
            <div key={key} className="space-y-1">
              <Label htmlFor={`a-${label}-${key}`} className="block truncate text-xs">{label}</Label>
              <Input
                id={`a-${label}-${key}`}
                type="number"
                min={0}
                step={key === "replyPct" ? 0.1 : 1}
                value={record[key]}
                onChange={(e) => onChange({ ...values, [key]: Math.max(0, Number(e.target.value) || 0) })}
              />
              <p className="text-[11px] text-muted-foreground">{unit}</p>
            </div>
          ))}
        </div>
        <Button variant="outline" size="sm" className="mt-3" onClick={onReset}>Reset to defaults</Button>
      </CollapsibleContent>
    </Collapsible>
  );
}

function InboxesStep({ sizing, email }: { sizing: EmailSizing; email: Email }) {
  const [connectOpen, setConnectOpen] = useState(false);
  const missing = Math.max(0, sizing.domainsTarget - (email?.domains ?? 0));
  const perThousand = (TENANT_PRICE_MONTHLY / (SENDS_PER_TENANT * 22)) * 1000;
  return (
    <>
      <StepTitle title="Inboxes to send from">
        Each domain sends a small amount from many inboxes. That is what keeps you out of spam. Your email goal calls for {nf.format(sizing.domainsTarget)} domains.
      </StepTitle>
      <div className="rounded-lg border bg-card p-5 space-y-4">
        <Meter label="Sending domains" have={email?.domains ?? 0} need={sizing.domainsTarget} unit="domains" />
        <Meter label="Sends a day" have={email?.sendsPerDay ?? 0} need={sizing.sendsPerDayTarget} unit="emails" />
        <p className="text-xs text-muted-foreground">{nf.format(email?.inboxes ?? 0)} inboxes connected. New inboxes warm up for about three weeks before they carry campaign mail.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col rounded-lg border bg-card p-5">
          <h3 className="font-semibold">Get Microsoft 365 tenants from us</h3>
          <p className="mt-1.5 flex-1 text-sm text-muted-foreground">
            {usd(TENANT_PRICE_MONTHLY)}/month each, about ${perThousand.toFixed(2)} per 1,000 emails. Each tenant carries one sending domain with about {INBOXES_PER_TENANT} inboxes: once it is active, add them in Domains &amp; servers.
            {missing > 0 && <> {nf.format(missing)} more come to {usd(missing * TENANT_PRICE_MONTHLY)}/month.</>}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button asChild variant="cta"><Link to="/m365-tenants">Order tenants</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link to="/settings?tab=email-infra">Domains &amp; servers</Link></Button>
            <span className="text-xs text-muted-foreground">Ordering is for UK businesses only</span>
          </div>
        </div>
        <div className="flex flex-col rounded-lg border bg-card p-5">
          <h3 className="font-semibold">Connect inboxes you already have</h3>
          <p className="mt-1.5 flex-1 text-sm text-muted-foreground">
            Any inbox with SMTP and IMAP, inboxes from ZapMail, or a CSV of many at once. Replies come back into your ACA inbox.
          </p>
          <div className="mt-4">
            <Button variant="outline" onClick={() => setConnectOpen(true)}>Connect inboxes</Button>
          </div>
        </div>
      </div>
      <ConnectMailboxDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </>
  );
}

function SendersStep({ sizing, meetings, active, hasOwnKey }: { sizing: LinkedinSizing; meetings: number; active: number; hasOwnKey: boolean }) {
  const target = Math.max(1, sizing.senders);
  const { currentOrganization, refreshOrganizationContext } = useAuth();
  const [params, setParams] = useSearchParams();
  const [liveTrialOpen, setLiveTrialOpen] = useState(false);
  const { connect, connecting } = useConnectUnipileAccount({
    onLiveTrialRequired: () => setLiveTrialOpen(true),
  });
  const [keyOpen, setKeyOpen] = useState(false);

  const liveTrialConfirmed = useRef(false);
  useEffect(() => {
    const liveTrial = params.get("live_trial");
    const sessionId = params.get("session_id");
    const orgId = currentOrganization?.id;
    if (!liveTrial || !orgId || liveTrialConfirmed.current) return;
    liveTrialConfirmed.current = true;

    const clearParams = () => {
      const next = new URLSearchParams(params);
      next.delete("live_trial");
      next.delete("session_id");
      setParams(next, { replace: true });
    };

    if (liveTrial === "canceled") {
      toast("Live Sender Trial checkout was canceled.");
      clearParams();
      return;
    }

    if (liveTrial === "success" && sessionId) {
      void (async () => {
        try {
          const { data, error } = await supabase.functions.invoke("create-trial-checkout", {
            body: { action: "confirm", organizationId: orgId, sessionId },
          });
          if (error) throw error;
          await refreshOrganizationContext();
          if (data?.confirmed) {
            toast.success("Live Sender Trial active! Connect your LinkedIn account now.");
          }
        } catch (err) {
          console.error("Failed to confirm live sender trial:", err);
          await refreshOrganizationContext();
        } finally {
          clearParams();
        }
      })();
    }
  }, [params, setParams, currentOrganization?.id, refreshOrganizationContext]);
  return (
    <>
      <StepTitle title="LinkedIn senders">
        {meetings > 0
          ? <>Your LinkedIn goal of {nf.format(meetings)} meetings a month needs {nf.format(sizing.invitesPerDay)} invitations a day. Each account sends {LINKEDIN_INVITES_PER_SENDER}, so you need {nf.format(sizing.senders)}.</>
          : <>You have no LinkedIn goal yet. Connect one account to reply to people and follow up where they are.</>}
      </StepTitle>
      <div className="rounded-lg border bg-card p-5 space-y-4">
        <Meter label="LinkedIn accounts connected" have={active} need={target} unit="accounts" />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="cta" onClick={() => connect("LINKEDIN")} disabled={connecting}>
            {connecting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Linkedin className="mr-1.5 h-4 w-4" />}
            Connect a LinkedIn account
          </Button>
          <Button asChild variant="outline"><Link to="/settings?tab=senders">Manage senders</Link></Button>
        </div>
        <p className="text-xs text-muted-foreground">You sign in to LinkedIn in a secure window. Teammates can connect their own accounts from Settings → LinkedIn &amp; social.</p>
      </div>

      <div className="rounded-lg border bg-card p-5">
        <div className="flex items-start gap-3">
          <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">Running several senders? Use your own Unipile key</h3>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Unipile is what connects LinkedIn, WhatsApp, Instagram and Telegram. With your own account, every sender runs at Unipile's own price, with nothing added by us.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {hasOwnKey ? (
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600"><Check className="h-4 w-4" />Your Unipile key is connected</span>
              ) : (
                <>
                  <Button variant="outline" onClick={() => setKeyOpen(true)}>Add your Unipile key</Button>
                  <a href={DATA_PROVIDER_LINKS.unipile.signupUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                    Create an account at {DATA_PROVIDER_LINKS.unipile.label}<ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <AddApiKeyDialog open={keyOpen} onOpenChange={setKeyOpen} defaultProvider="unipile" />
      <LiveSenderTrialModal
        open={liveTrialOpen}
        onOpenChange={setLiveTrialOpen}
        providerLabel="LinkedIn"
        returnPath="/setup?step=senders"
      />
    </>
  );
}

function DataStep({ validKeys, savedKeys }: { validKeys: Set<string>; savedKeys: Set<string> }) {
  const [keyFor, setKeyFor] = useState<string | null>(null);
  return (
    <>
      <StepTitle title="Your own data keys">
        Vendors resell this same data as credits. With your own keys you pay each provider's own price, about 20 times less than buying it through a vendor. Your preview ran on ours; finding emails for the rest of your table runs on yours.
      </StepTitle>
      <div className="grid gap-3">
        {DATA_PROVIDERS.map((p) => {
          const link = DATA_PROVIDER_LINKS[p.id];
          const connected = validKeys.has(p.id);
          const broken = !connected && savedKeys.has(p.id);
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-4 rounded-lg border bg-card p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  {connected && <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600"><Check className="h-3.5 w-3.5" />Connected</span>}
                  {broken && <span className="text-xs font-medium text-amber-600">Key stopped working</span>}
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">{p.what}</p>
              </div>
              {!connected && (
                <div className="flex items-center gap-2">
                  {!broken && (
                    <Button asChild variant="ghost" size="sm">
                      <a href={link.signupUrl} target="_blank" rel="noopener noreferrer">Get an account<ExternalLink className="ml-1 h-3.5 w-3.5" /></a>
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setKeyFor(p.id)}>{broken ? "Replace key" : "Add key"}</Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">One people-data provider and Apify are enough to start. Add more later and ACA tries them in turn, so an email one provider misses, the next can find.</p>
      <AddApiKeyDialog open={!!keyFor} onOpenChange={(o) => !o && setKeyFor(null)} defaultProvider={keyFor ?? undefined} />
    </>
  );
}

function CodeLine({ code, label }: { code: string; label: string }) {
  return (
    <div className="flex items-center gap-1 rounded border bg-muted/50 pl-3 pr-1">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap py-2 text-xs">{code}</code>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 w-7 shrink-0 p-0"
        aria-label={`Copy ${label}`}
        onClick={() => { navigator.clipboard.writeText(code); toast.success(`${label} copied`); }}
      >
        <Copy className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function Connected({ on }: { on: boolean }) {
  return on
    ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600"><Check className="h-3.5 w-3.5" />Connected</span>
    : null;
}

function ClaudeStep({ connection }: { connection?: ClaudeConnection }) {
  return (
    <>
      <StepTitle title="Run it from Claude">
        The AI work runs in Claude, on your own Claude subscription. Ask Claude to find leads, write and rewrite messages, build sequences and work through replies, and it does it in this workspace. No AI key to buy for any of it.
      </StepTitle>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col rounded-lg border bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Claude app: add the connector</h3>
            <Connected on={!!connection?.mcp} />
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            On claude.ai or in the desktop app, open Settings → Connectors, add a custom connector named ACA with this URL, then click Connect and sign in.
          </p>
          <div className="mt-3"><CodeLine code={MCP_CONNECTOR_URL} label="Connector URL" /></div>
          <div className="mt-auto pt-4">
            <Button asChild variant="cta">
              <a href="https://claude.ai/settings/connectors" target="_blank" rel="noopener noreferrer">
                Open Claude connectors<ExternalLink className="ml-1.5 h-4 w-4" />
              </a>
            </Button>
          </div>
        </div>

        <div className="flex flex-col rounded-lg border bg-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Claude Code: the aca CLI</h3>
            <Connected on={!!connection?.cli} />
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Lighter on Claude's context for long sessions. Install it, make a token, and Claude Code runs the commands for you.
          </p>
          <div className="mt-3 space-y-2">
            <CodeLine code="npm install -g @seguelac/aca-cli" label="Install command" />
            <CodeLine code="aca login --token <your token>" label="Login command" />
          </div>
          <div className="mt-auto pt-4">
            <Button asChild variant="outline"><Link to="/settings?tab=cli-tokens">Make a CLI token</Link></Button>
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-lg border bg-card p-4 text-sm text-muted-foreground">
        <p>
          Prefer the connector in Claude Code? Add it, then run <code className="rounded bg-background px-1 py-0.5 text-xs">/mcp</code> to sign in.
        </p>
        <CodeLine code={`claude mcp add --transport http aca ${MCP_CONNECTOR_URL}`} label="Claude Code command" />
        <p className="pt-1.5">
          The one thing that needs an AI key of its own is the reply agent that answers your inbox while Claude is closed.{" "}
          <Link to="/settings?tab=api-keys" className="underline underline-offset-2 hover:text-foreground">Add one in API keys</Link> when you want it.
        </p>
      </div>
    </>
  );
}

function ReadyStep(props: {
  emailSizing: EmailSizing; linkedinSizing: LinkedinSizing; email: Email; linkedinActive: number; dataKeys: number; hasApify: boolean;
  claudeConnected: boolean; tableId: string | null;
}) {
  const { emailSizing, linkedinSizing, email, linkedinActive, dataKeys, hasApify, claudeConnected, tableId } = props;
  const rows = [
    { label: "Sending domains", have: email?.domains ?? 0, need: emailSizing.domainsTarget, step: "inboxes" },
    { label: "LinkedIn accounts", have: linkedinActive, need: Math.max(1, linkedinSizing.senders), step: "senders" },
    { label: "Data keys (one people-data provider and Apify)", have: dataKeys > 0 && hasApify ? 2 : (dataKeys > 0 ? 1 : 0) + (hasApify ? 1 : 0), need: 2, step: "data" },
    { label: "Claude connected (app, Claude Code or CLI)", have: claudeConnected ? 1 : 0, need: 1, step: "claude" },
  ];
  const allSet = rows.every((r) => r.have >= r.need);
  return (
    <>
      <StepTitle title={allSet ? "You're set up to get results" : "Where you stand"}>
        {allSet
          ? "Enough inboxes, senders and data for the meetings you want, and Claude to run it. Send your first sequence from your leads."
          : "You can start now with what you have. Results scale with what is still missing below, so come back and fill it in."}
      </StepTitle>
      <div className="divide-y rounded-lg border bg-card">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center gap-3 p-4">
            <span className={cn("flex h-6 w-6 items-center justify-center rounded-full", r.have >= r.need ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground")}>
              {r.have >= r.need ? <Check className="h-3.5 w-3.5" /> : <span className="text-xs">!</span>}
            </span>
            <span className="flex-1 text-sm">{r.label}</span>
            <span className="text-sm tabular-nums text-muted-foreground">{nf.format(r.have)} of {nf.format(r.need)}</span>
            {r.have < r.need && (
              <Button asChild variant="ghost" size="sm"><Link to={`/setup?step=${r.step}`}>Fix</Link></Button>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button asChild variant="cta">
          <Link to={tableId ? `/tables/${tableId}` : "/tables"}>Open your leads<ArrowRight className="ml-1.5 h-4 w-4" /></Link>
        </Button>
        <Button asChild variant="outline"><Link to="/email/sequences">Email sequences</Link></Button>
      </div>
    </>
  );
}
