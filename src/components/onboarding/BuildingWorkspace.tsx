import { useEffect, useId, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { INBOXES_PER_TENANT, TENANT_MONTHLY_RATE } from "@/lib/setup-sizing";
import { Check, ChevronDown, Globe2, Linkedin, Lock, Mail, PencilLine } from "lucide-react";
import "@/styles/building-workspace.css";

// The live "Building your workspace" panel on /get-started. Polls
// provisioning-status while generate-playbook-artifacts reads the site, writes
// the ICP, finds matching people in QuickEnrich and writes their messages.

export interface BuildRow {
  id: number;
  full_name: string | null;
  first_name: string | null;
  title: string | null;
  company_name: string | null;
  company_url: string | null;
  industry: string | null;
  employee_count: string | null;
  city: string | null;
  country_code: string | null;
  employee_linkedin: string | null;
  has_email: boolean | null;
  buyer_fit_score?: number | null;
  fit_rationale_grounded?: boolean;
  why: string | null;
  subject: string | null;
  email: string | null;
  linkedin_note: string | null;
  message_status: string | null;
}

export interface BuildStatus {
  gtm_plan?: import("@/lib/acquisition-playbook-plan").AcquisitionPlaybookPlan | null;
  gtm_plan_id?: string | null;
  gtm_status?: string | null;
  status?: string | null;
  phase: string;
  tasks: Record<string, string>;
  site: { title: string; description: string; domain: string; read: boolean; edited?: boolean } | null;
  icp: { name: string; summary: string; pains: string[]; titles: string[]; industries: string[]; sizes: string[]; countries: string[] } | null;
  search: { total_matches: number | null; relaxed: string[]; with_email: number | null; candidates_scanned?: number | null; candidates_scored?: number | null; qualified_count?: number | null; screening_incomplete?: boolean } | null;
  table: { id: string; row_count: number; rows: BuildRow[]; messages_done: number; messages_target: number } | null;
  fallback: boolean;
  workflow_id: string | null;
  done: boolean;
  featured?: number[];
  rewrites_left?: number;
  offer_fixes_left?: number;
}

function isBuildFinished(status: BuildStatus | null) {
  if (!status || status.phase === "writing") return false;
  if (status.status === "failed" || status.status === "error") return true;
  return status.done && (!status.table || status.table.messages_done >= status.table.messages_target);
}

/** Polls durable build status without inventing steps or elapsed time. */
export function useBuildStatus(provisioningToken: string | undefined, enabled: boolean, summaryOnly = false) {
  const [status, setStatus] = useState<BuildStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    setStatus(null);
    setError(null);
  }, [provisioningToken, enabled, summaryOnly]);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const tick = async () => {
      const result = await supabase.functions.invoke<BuildStatus & { error?: string }>("provisioning-status", {
        body: { ...(provisioningToken ? { provisioningToken } : {}), summaryOnly },
      }).catch(() => null);
      if (stopped) return;

      if (!result?.data || result.data.error || result.error) {
        failures++;
        if (failures === 3) {
          setError("We couldn’t load your preview. Check again to see the latest results.");
          return;
        }
      } else {
        failures = 0;
        setError(null);
        setStatus(result.data);
        if (isBuildFinished(result.data)) return;
      }

      timer = setTimeout(tick, 1500);
    };

    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [provisioningToken, enabled, nonce, summaryOnly]);

  return { status, error, refresh: () => { setError(null); setNonce((value) => value + 1); } };
}

const REWRITES = [
  { style: "shorter", label: "Shorten" },
  { style: "direct", label: "Make more direct" },
  { style: "angle", label: "Try a different angle" },
];

function prospectName(row: BuildRow) {
  return row.full_name || row.first_name || row.company_name || "Prospect";
}

function hasDraft(row: BuildRow) {
  return row.message_status === "found" && !!(row.email || row.linkedin_note);
}

function buildLabel(status: BuildStatus | null, error: string | null) {
  if (error) return "Preview temporarily unavailable";
  if (!status || (!status.status && !status.site && !status.icp)) return "Checking your workspace";
  if (status.fallback || status.status === "error" || status.status === "failed") return "Buyer search couldn’t finish";
  if (isBuildFinished(status)) return "Search complete";
  if (status.phase === "writing") return "Writing first messages";
  if (status.phase === "searching") return "Finding buyers for your offer";
  if (status.site?.read) return "Defining your audience";
  return "Reading your website";
}

export function BuildingWorkspace({ status, error, token, onRefresh, onOpenSandbox, openingSandbox, accessBusy }: {
  status: BuildStatus | null;
  error: string | null;
  token?: string;
  onRefresh?: () => void;
  onOpenSandbox?: () => void;
  openingSandbox?: boolean;
  accessBusy?: boolean;
}) {
  const headingId = useId();
  const offerId = useId();
  const resultRef = useRef<HTMLHeadingElement>(null);
  const selectRef = useRef<HTMLDetailsElement>(null);
  const targetingRef = useRef<HTMLDetailsElement>(null);
  const focusNewProspect = useRef(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [edits, setEdits] = useState<Record<number, Partial<BuildRow>>>({});
  const [rewriting, setRewriting] = useState<string | null>(null);
  const [rewriteNote, setRewriteNote] = useState<string | null>(null);
  const [rewritesLeft, setRewritesLeft] = useState<number | null>(null);
  const [fixing, setFixing] = useState(false);
  const [offer, setOffer] = useState("");
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerNote, setOfferNote] = useState<string | null>(null);
  const [submittedOffer, setSubmittedOffer] = useState<string | null>(null);

  const table = status?.table;
  const rows = (table?.rows ?? []).map((row) => ({ ...row, ...edits[row.id] }));
  const featured = status?.featured?.[0];
  const focus = rows.find((row) => row.id === picked)
    ?? rows.find((row) => row.id === featured && hasDraft(row))
    ?? rows.find(hasDraft)
    ?? rows[0];
  const finished = isBuildFinished(status);
  const searchFailed = !!status?.fallback || status?.status === "failed" || status?.status === "error";
  const hasTargeting = Boolean(status?.site || status?.icp);
  const canEditOffer = !!token && finished && !searchFailed && rows.some(hasDraft) && (status?.offer_fixes_left ?? 0) > 0;
  const left = rewritesLeft ?? status?.rewrites_left ?? 20;
  const siteDescription = status?.site?.description?.trim();
  const companyFacts = focus ? [
    { label: "Industry", value: focus.industry },
    { label: "Employees", value: focus.employee_count },
    { label: "Location", value: [focus.city, focus.country_code].filter(Boolean).join(", ") },
  ].filter(({ value }) => value != null && value !== "") : [];
  const offerUpdating = submittedOffer !== null && (siteDescription !== submittedOffer || status?.phase === "writing");

  useEffect(() => {
    if (!focusNewProspect.current) return;
    focusNewProspect.current = false;
    resultRef.current?.focus();
  }, [picked]);

  function selectProspect(row: BuildRow) {
    setRewriteNote(null);
    if (selectRef.current) selectRef.current.open = false;
    if (row.id === picked) {
      resultRef.current?.focus();
      return;
    }
    focusNewProspect.current = true;
    setPicked(row.id);
  }

  async function rewrite(style: string) {
    if (!focus || !token || !finished || rewriting || offerBusy) return;
    setRewriting(style);
    setRewriteNote(null);
    try {
      const { data, error: err } = await supabase.functions.invoke("onboarding-message", {
        body: { provisioningToken: token, action: "rewrite", rowId: focus.id, style },
      });
      if (typeof data?.rewrites_left === "number") setRewritesLeft(data.rewrites_left);
      if (err || !data?.row) {
        setRewriteNote("We couldn’t rewrite this message. Try again.");
        return;
      }
      const updated = data.row as Partial<BuildRow>;
      setEdits((saved) => ({ ...saved, [focus.id]: { ...updated, fit_rationale_grounded: updated.fit_rationale_grounded === true } }));
      setRewriteNote("Draft updated.");
    } catch {
      setRewriteNote("We couldn’t rewrite this message. Try again.");
    } finally {
      setRewriting(null);
    }
  }

  async function submitOffer() {
    if (!token || offerBusy || rewriting || offer.trim().length < 15) return;
    setOfferBusy(true);
    setOfferNote(null);
    try {
      const { data, error: err } = await supabase.functions.invoke("onboarding-message", {
        body: { provisioningToken: token, action: "offer", offer: offer.trim() },
      });
      if (err || !data?.ok) {
        setOfferNote("We couldn’t update your offer. Try again.");
        return;
      }
      setFixing(false);
      setEdits({});
      setPicked(null);
      setRewriteNote(null);
      setSubmittedOffer(offer.trim());
      onRefresh?.();
    } catch {
      setOfferNote("We couldn’t update your offer. Try again.");
    } finally {
      setOfferBusy(false);
    }
  }

  const tasks = status?.tasks;
  const setupItems = [
    { title: "Buyer strategy", task: tasks?.strategy },
    { title: "Email and LinkedIn workflow", task: tasks?.workflow === "done" ? tasks.sequence : tasks?.workflow },
    { title: "Reply agent", task: tasks?.agent },
  ];

  return (
    <section className="bw" aria-labelledby={headingId}>
      <header className="bw-overview">
        <p className="bw-source">
          <Globe2 size={16} aria-hidden="true" />
          <span>{status?.site?.domain || "Workspace preview"}</span>
        </p>
        <h2 id={headingId}>{focus && !searchFailed ? "Your first buyer is here" : "Your buyer search"}</h2>
        <p role="status" className="bw-status">
          {finished && !searchFailed && !error && <Check size={16} aria-hidden="true" />}
          {offerUpdating ? "Updating drafts for your offer" : buildLabel(status, error)}
        </p>
      </header>

      {status?.search?.screening_incomplete && status.search.candidates_scored != null && (
        <p className="bw-feedback">ACA scored {formatNumber.format(status.search.candidates_scored)} of {formatNumber.format(status.search.candidates_scanned ?? status.search.candidates_scored)} candidates.</p>
      )}

      {error && (
        <div className="bw-feedback">
          <p>{error}</p>
          {onRefresh && <button className="bw-btn" type="button" onClick={onRefresh}>Check again</button>}
        </div>
      )}

      {status?.site && !status.site.read && (
        <p className="bw-feedback">We couldn’t read your site. The targeting details may be incomplete.</p>
      )}

      {!focus && (finished || searchFailed) && (
        <div className="bw-feedback">
          <p>{searchFailed
            ? "The buyer search didn’t finish, so there are no prospects to review from this run."
            : table?.row_count
              ? "Your search saved prospects in the workspace, but there are no individual results to review here."
              : "This search finished without saving a prospect."}</p>
          {hasTargeting && (
            <button type="button" className="bw-btn" aria-controls={`${headingId}-targeting`} onClick={() => {
              const details = targetingRef.current;
              if (!details) return;
              details.open = true;
              details.querySelector("summary")?.focus();
            }}>
              See the targeting used
            </button>
          )}
        </div>
      )}

      {!focus && !finished && !searchFailed && !error && (
        <p className="bw-progress">Prospects will appear here as soon as they’re saved to your buyer table.</p>
      )}

      {focus && (
        <article className="bw-result" aria-labelledby={`${headingId}-prospect`}>
          <div className="bw-prospect">
            <h3 id={`${headingId}-prospect`} tabIndex={-1} ref={resultRef}>{prospectName(focus)}</h3>
            {(focus.title || focus.company_name) && <p>{[focus.title, focus.company_name].filter(Boolean).join(" at ")}</p>}
            {focus.has_email && <p className="bw-contact">Provider reports a work email</p>}
          </div>

          {(companyFacts.length > 0 || focus.fit_rationale_grounded || typeof focus.buyer_fit_score === "number") && (
            <div className="bw-fit">
              <strong>Company details{typeof focus.buyer_fit_score === "number" && <> · Buyer fit {focus.buyer_fit_score}/10</>}</strong>
              {companyFacts.length > 0 && <dl className="bw-facts">{companyFacts.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
              {focus.fit_rationale_grounded && focus.why && <p>{focus.why}</p>}
            </div>
          )}

          {hasDraft(focus) && (
            <details className="bw-disclosure bw-draft-disclosure" open>
              <summary>Your personalised outreach draft <ChevronDown size={16} aria-hidden="true" /></summary>
              <div className="bw-draft-disclosure-body">
                {focus.email && (
                  <section className="bw-message" aria-label="Opening email draft">
                    <h4><Mail size={17} aria-hidden="true" /> Opening email</h4>
                    {focus.subject && <p className="bw-subject">{focus.subject}</p>}
                    <p className="bw-message-text">{focus.email}</p>
                  </section>
                )}
                {focus.linkedin_note && (
                  <details className="bw-disclosure bw-linkedin">
                    <summary><Linkedin size={16} aria-hidden="true" /> LinkedIn connection note <ChevronDown size={16} aria-hidden="true" /></summary>
                    <p className="bw-message-text">{focus.linkedin_note}</p>
                  </details>
                )}
                <p className="bw-draft-note"><Lock size={15} aria-hidden="true" /> Nothing sends until you approve it.</p>
                {token && finished && !offerUpdating && left > 0 && (
                  <div className="bw-rewrite" aria-label="Revise draft">
                    {REWRITES.map(({ style, label }) => (
                      <button key={style} className="bw-btn" type="button" onClick={() => void rewrite(style)} disabled={!!rewriting || offerBusy}>
                        {rewriting === style ? "Rewriting…" : label}
                      </button>
                    ))}
                  </div>
                )}
                {rewriteNote && <p role="status" className="bw-feedback">{rewriteNote}</p>}
              </div>
            </details>
          )}
          {onOpenSandbox && !searchFailed && table && table.row_count > 0 && (
            <div className="bw-magic-cta">
              <button type="button" className="bw-btn bw-btn--primary" disabled={accessBusy || openingSandbox} onClick={onOpenSandbox}>
                {openingSandbox ? "Opening your workspace…" : `Open all ${formatNumber.format(table.row_count)} prospects free`}
              </button>
              <p>3-day sandbox. No credit card. Review and edit before sending.</p>
            </div>
          )}
        </article>
      )}

      {rows.length > 1 && (
        <details className="bw-disclosure bw-prospects" ref={selectRef}>
          <summary>Review another prospect <ChevronDown size={16} aria-hidden="true" /></summary>
          <ul aria-label="Prospects available to preview">
            {rows.map((row) => (
              <li key={row.id}>
                <button type="button" className="bw-lead" aria-pressed={row.id === focus?.id} onClick={() => selectProspect(row)} disabled={!!rewriting}>
                  <span>
                    <strong>{prospectName(row)}</strong>
                    <span>{[row.title, row.company_name].filter(Boolean).join(" at ")}</span>
                  </span>
                  {hasDraft(row) && <span className="bw-lead-draft"><Check size={15} aria-hidden="true" /> Draft ready</span>}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {tasks && Object.keys(tasks).length > 0 && (
        <details className="bw-disclosure bw-setup" aria-label="Workspace setup">
          <summary>Review the rest of your workspace <ChevronDown size={16} aria-hidden="true" /></summary>
          <ul>
            {setupItems.map(({ title, task }) => (
              <li key={title}><strong>{title}</strong><span>{task === "done" ? "Ready to review" : task === "running" ? "Preparing" : task === "failed" ? "Needs attention" : "Pending"}</span></li>
            ))}
            <li><strong>Microsoft 365 from ACA</strong><span>Up to {INBOXES_PER_TENANT} sending mailboxes per tenant for {TENANT_MONTHLY_RATE}</span></li>
            <li><strong>Instagram and Telegram</strong><span>Connect your accounts to set up direct-message follow-ups</span></li>
          </ul>
          <p>Workflows stay paused until you connect your accounts and choose to launch.</p>
        </details>
      )}

      {hasTargeting && (
        <details id={`${headingId}-targeting`} className="bw-disclosure bw-targeting" ref={targetingRef} open={fixing || undefined}>
          <summary>Review offer and audience <ChevronDown size={16} aria-hidden="true" /></summary>
          <div className="bw-targeting-body">
            {status.site && (
              <div>
                <h3>What you sell</h3>
                {siteDescription ? <p>{siteDescription}</p> : <p>There’s no confirmed offer for this website yet.</p>}
                {canEditOffer && !fixing && (
                  <button type="button" className="bw-btn" disabled={!!rewriting} onClick={() => {
                    setOffer(siteDescription || "");
                    setOfferNote(null);
                    setFixing(true);
                  }}>
                    <PencilLine size={15} aria-hidden="true" /> Correct the offer
                  </button>
                )}
                {fixing && (
                  <form className="bw-offer" onSubmit={(event) => { event.preventDefault(); void submitOffer(); }}>
                    <label htmlFor={offerId}>What do you sell, and to whom?</label>
                    <textarea id={offerId} rows={4} maxLength={800} value={offer} onChange={(event) => setOffer(event.target.value)} />
                    {offerNote && <p className="bw-feedback" role="status">{offerNote}</p>}
                    <div className="bw-rewrite">
                      <button className="bw-btn bw-btn--primary" disabled={offerBusy || offer.trim().length < 15}>
                        {offerBusy ? "Saving…" : "Update offer and drafts"}
                      </button>
                      <button className="bw-btn" disabled={offerBusy} type="button" onClick={() => setFixing(false)}>Cancel</button>
                    </div>
                  </form>
                )}
              </div>
            )}
            {status.icp && (
              <div>
                <h3>Who you sell to</h3>
                <strong>{status.icp.name}</strong>
                <p>{status.icp.summary}</p>
                {!!status.search?.relaxed?.length && <p>To find more prospects, ACA broadened {status.search.relaxed.join(", ")}.</p>}
              </div>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
