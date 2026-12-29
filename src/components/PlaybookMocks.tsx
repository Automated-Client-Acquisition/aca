import { Calendar, Check, Layers, Mail, Sparkles } from "lucide-react";

/* ============================================================================
   ACA Playbook Interactive-Grade Product Figures (Carbon & Alabaster System)
   ============================================================================ */

function WindowHeader({
  path,
  badge,
  tone = "emerald",
}: {
  path: string;
  badge: string;
  tone?: "emerald" | "coral" | "slate";
}) {
  return (
    <div className="pbm2-chrome">
      <div className="pbm2-chrome__left">
        <span className="pbm2-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="pbm2-brand">
          aca<span>.</span>
        </span>
        <span className="pbm2-path">{path}</span>
      </div>
      <span className={`pbm2-status pbm2-status--${tone}`}>{badge}</span>
    </div>
  );
}

/* ============================================================================
   MASTER PLAYBOOK · CHAPTER 04
   Signal-Layered Saved Filter & 123M Contact Pool Studio
   ============================================================================ */
export function SavedFilterMock() {
  const rows = [
    {
      initials: "LK",
      name: "Lena Kapoor",
      role: "VP RevOps · Hartwood",
      trigger: "Started VP role 41d ago",
      triggerKind: "exec",
      email: "person1@examplecompany18.test",
      score: "96",
    },
    {
      initials: "DW",
      name: "David Wu",
      role: "Founder · Wendover",
      trigger: "Hiring 3 SDRs · ATS 12h ago",
      triggerKind: "hiring",
      email: "person2@examplecompany19.test",
      score: "94",
    },
    {
      initials: "MS",
      name: "Mara Singh",
      role: "Head of GTM · Plenum",
      trigger: "Engaged on outbound topic · 4h",
      triggerKind: "social",
      email: "person3@examplecompany20.test",
      score: "92",
    },
    {
      initials: "HM",
      name: "Hugo Marin",
      role: "CEO · Ardent Labs",
      trigger: "Series A ($14M) · 2d ago",
      triggerKind: "funding",
      email: "person4@examplecompany21.test",
      score: "90",
    },
  ];

  return (
    <div className="pbm2-frame">
      <WindowHeader
        path="People / Saved Filters / In-Market ICP"
        badge="487 matched · +38 today"
        tone="emerald"
      />

      {/* Structured Query Bar */}
      <div className="pbm2-query">
        <div className="pbm2-query__group">
          <span className="pbm2-query__label">Firmographic floor</span>
          <div className="pbm2-query__chips">
            <span className="pbm2-chip">Your target industry</span>
            <span className="pbm2-chip">50–500 staff</span>
            <span className="pbm2-chip">VP Growth · RevOps · Founder</span>
          </div>
        </div>

        <div className="pbm2-query__group">
          <span className="pbm2-query__label">
            Active buying signals (match 1+ in last 30d)
          </span>
          <div className="pbm2-query__chips">
            <span className="pbm2-chip pbm2-chip--signal">
              New exec in role (&lt; 60d)
            </span>
            <span className="pbm2-chip pbm2-chip--signal">
              Hiring GTM / roles you replace
            </span>
            <span className="pbm2-chip pbm2-chip--signal">
              Topic post or funding event
            </span>
          </div>
        </div>
      </div>

      {/* Clean Prospect Results Table */}
      <div className="pbm2-table-wrap">
        <table className="pbm2-table">
          <thead>
            <tr>
              <th>Decision-maker</th>
              <th>Live trigger</th>
              <th>Verified email</th>
              <th className="is-right">Fit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.email}>
                <td>
                  <div className="pbm2-person">
                    <span className="pbm2-avatar">{r.initials}</span>
                    <div className="pbm2-person__text">
                      <span className="pbm2-person__name">{r.name}</span>
                      <span className="pbm2-person__role">{r.role}</span>
                    </div>
                  </div>
                </td>
                <td>
                  <span
                    className={`pbm2-trigger pbm2-trigger--${r.triggerKind}`}
                  >
                    {r.trigger}
                  </span>
                </td>
                <td>
                  <span className="pbm2-email">
                    <span className="pbm2-email__ok" aria-hidden="true">
                      <Check size={11} />
                    </span>
                    {r.email}
                  </span>
                </td>
                <td className="is-right">
                  <span className="pbm2-score">{r.score}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="pbm2-foot">
        <span className="pbm2-foot__meta">
          <strong>Auto-replenish ON:</strong> sweeps 123M index every 6h and
          routes verified matches to Researcher
        </span>
        <span className="pbm2-foot__pill">Saved filter active</span>
      </div>
    </div>
  );
}

/* ============================================================================
   MASTER PLAYBOOK · CHAPTER 07
   Visual Campaign Builder · 6-Touch Lead-Magnet Cadence (10 Days)
   ============================================================================ */
export function CampaignBuilderMock() {
  const steps = [
    {
      step: "01",
      day: "Day 0",
      channel: "LinkedIn",
      action: "Connection request",
      note: "Short note referencing signal; zero pitch",
    },
    {
      step: "02",
      day: "Day 1",
      channel: "LinkedIn",
      action: "Notion playbook DM",
      note: "Offer custom 10k-word doc ('reply send it')",
    },
    {
      step: "03",
      day: "Day 3",
      channel: "Email",
      action: "Email fallback angle",
      note: "Fires via M365 pool if DM goes unread",
    },
    {
      step: "04",
      day: "Day 5",
      channel: "LinkedIn",
      action: "Specific section bump",
      note: "Highlights 1 benchmark from their teardown",
    },
    {
      step: "05",
      day: "Day 7",
      channel: "Email",
      action: "One-insight follow-up",
      note: "Shares 3-bullet finding + doc offer",
    },
    {
      step: "06",
      day: "Day 10",
      channel: "Email",
      action: "Permission close",
      note: "Clean sign-off; keeps Notion link ready",
    },
  ];

  return (
    <div className="pbm2-frame">
      <WindowHeader
        path="Campaigns / 6-Touch Notion Playbook Cadence"
        badge="~70% booked-call lift"
        tone="coral"
      />

      <div className="pbm2-cadence-grid">
        {steps.map((s) => {
          const isLi = s.channel === "LinkedIn";
          return (
            <div key={s.step} className="pbm2-node">
              <div className="pbm2-node__top">
                <span className="pbm2-node__day">
                  {s.step} · {s.day}
                </span>
                <span
                  className={`pbm2-chan ${isLi ? "pbm2-chan--li" : "pbm2-chan--mail"}`}
                >
                  {isLi ? (
                    <span className="pbm2-chan__in">in</span>
                  ) : (
                    <Mail size={11} aria-hidden="true" />
                  )}
                  {s.channel}
                </span>
              </div>
              <div className="pbm2-node__title">{s.action}</div>
              <div className="pbm2-node__note">{s.note}</div>
            </div>
          );
        })}
      </div>

      <div className="pbm2-foot">
        <span className="pbm2-foot__meta">
          <Sparkles size={13} className="pbm2-foot__icon" aria-hidden="true" />
          <strong>On reply (&ldquo;send it&rdquo;):</strong> halts sequence &amp;
          generates custom 10,000-word Notion doc in 5 min
        </span>
        <span className="pbm2-foot__pill">Stop-on-reply · Safe caps</span>
      </div>
    </div>
  );
}

/* ============================================================================
   MASTER PLAYBOOK · CHAPTER 08
   Unified AI Inbox · In-Thread Qualification & Calendar Booking
   ============================================================================ */
export function UniboxMock() {
  const queue = [
    {
      name: "David Wu",
      meta: "Founder · Wendover",
      channel: "in",
      badge: "Booked",
      tone: "booked",
      active: true,
    },
    {
      name: "Lena Kapoor",
      meta: "VP RevOps · Hartwood",
      channel: "@",
      badge: "Doc sent",
      tone: "ai",
      active: false,
    },
    {
      name: "Mara Singh",
      meta: "Head of GTM · Plenum",
      channel: "@",
      badge: "Escalated",
      tone: "esc",
      active: false,
    },
    {
      name: "Hugo Marin",
      meta: "CEO · Ardent Labs",
      channel: "in",
      badge: "AI routed",
      tone: "ai",
      active: false,
    },
  ];

  return (
    <div className="pbm2-frame">
      <WindowHeader
        path="Unified AI Inbox / Triage & Auto-Scheduler"
        badge="80% handled in-thread"
        tone="emerald"
      />

      <div className="pbm2-unibox">
        {/* Left Queue */}
        <div className="pbm2-unibox__queue">
          {queue.map((q) => (
            <div
              key={q.name}
              className={`pbm2-qrow${q.active ? " is-active" : ""}`}
            >
              <div className="pbm2-qrow__top">
                <span className="pbm2-qrow__name">
                  <i
                    className={`pbm2-qrow__ch ${q.channel === "in" ? "is-li" : "is-mail"}`}
                  >
                    {q.channel}
                  </i>
                  {q.name}
                </span>
                <span className={`pbm2-qbadge pbm2-qbadge--${q.tone}`}>
                  {q.badge}
                </span>
              </div>
              <span className="pbm2-qrow__meta">{q.meta}</span>
            </div>
          ))}
        </div>

        {/* Right Active Thread */}
        <div className="pbm2-thread">
          <div className="pbm2-thread__head">
            <div>
              <span className="pbm2-thread__name">David Wu</span>
              <span className="pbm2-thread__co">
                {" "}
                · Founder @ Wendover · LinkedIn DM
              </span>
            </div>
            <span className="pbm2-thread__cycle">Cycle: 4.5 days</span>
          </div>

          <div className="pbm2-msg pbm2-msg--inbound">
            <span className="pbm2-msg__author">David Wu · 11:14 AM</span>
            <p>
              Read through the custom Notion teardown you sent yesterday. The
              M365 sender math is exact. Tuesday afternoon works to talk.
            </p>
          </div>

          <div className="pbm2-msg pbm2-msg--agent">
            <div className="pbm2-msg__agent-bar">
              <span>ACA Replier + Scheduler</span>
              <span>Auto-sent · 11:15 AM</span>
            </div>
            <p>
              Locked in Tuesday at 2:00 PM EST. Sent the calendar invite with
              your Wendover Notion playbook and pre-call brief attached.
            </p>
            <div className="pbm2-invite">
              <Calendar size={14} aria-hidden="true" />
              <span>
                <strong>Tue 2:00 PM EST</strong> · Wendover GTM Review · Dossier
                attached
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="pbm2-foot">
        <span className="pbm2-foot__meta">
          <Layers size={13} className="pbm2-foot__icon" aria-hidden="true" />
          <strong>6 agents synced:</strong> Researcher · Writer · Sender ·
          Playbook Generator · Replier · Scheduler
        </span>
        <span className="pbm2-foot__pill">47 resolved · 3 escalated</span>
      </div>
    </div>
  );
}

/* ============================================================================
   SECONDARY PLAYBOOK STEP MOCKS (Clean Editorial Parity, Zero Em Dashes)
   ============================================================================ */
export function OfferOnePagerMock() {
  return (
    <div className="pbm2-frame">
      <WindowHeader
        path="Brand Voice / Outcome Offer Anchor"
        badge="Validated ICP offer"
        tone="emerald"
      />
      <div className="pbm2-simple-list">
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">Target buyer</span>
          <span className="pbm2-kv__v">
            VP of Talent at B2B staffing firms (50–500 employees)
          </span>
        </div>
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">Pain in buyer&rsquo;s words</span>
          <span className="pbm2-kv__v">
            &ldquo;12 hours per open role spent on manual screening while 80%
            miss the bar.&rdquo;
          </span>
        </div>
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">Quantified outcome</span>
          <span className="pbm2-kv__v">
            Cut candidate qualification from 12h to 30 min per role at 70%
            pass-rate
          </span>
        </div>
      </div>
    </div>
  );
}

export function ICPBuilderMock() {
  return <SavedFilterMock />;
}

export function ComposerMock() {
  return (
    <div className="pbm2-frame">
      <WindowHeader
        path="Writer Agent / Signal-Personalized Draft"
        badge="Voice match · 94%"
        tone="coral"
      />
      <div className="pbm2-draft">
        <p>
          Hi Mara, noticed Meridian opened{" "}
          <mark>3 senior recruiter reqs in the last 30 days</mark>. Put together
          a custom 9,800-word Notion teardown on cutting candidate screening
          from 12h to 30m per role. Want me to send the link over?
        </p>
      </div>
    </div>
  );
}

export function CalendarMock() {
  return <UniboxMock />;
}

export function MRRTickerMock() {
  return (
    <div className="pbm2-frame">
      <WindowHeader
        path="Pipeline Telemetry / 60-Day Sprint"
        badge="+$10,000 / mo recurring"
        tone="emerald"
      />
      <div className="pbm2-simple-list">
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">Booked discovery calls</span>
          <span className="pbm2-kv__v">
            28 qualified calls · $24 avg cost/call
          </span>
        </div>
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">Closed retainers</span>
          <span className="pbm2-kv__v">
            4 clients × $2,500/mo = $10,000 MRR by Day 47
          </span>
        </div>
      </div>
    </div>
  );
}

export function NotionPlaybookMock() {
  return (
    <div className="pbm2-frame">
      <WindowHeader
        path="notion.so / aca-playbooks / custom-plan"
        badge="10,400 words · Custom"
        tone="emerald"
      />
      <div className="pbm2-simple-list">
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">01 · ICP &amp; live signals</span>
          <span className="pbm2-kv__v">
            Saved filter wired to 123M B2B pool + top 3 buying triggers
          </span>
        </div>
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">02 · 6-touch lead-magnet sequence</span>
          <span className="pbm2-kv__v">
            10-day LinkedIn + M365 cadence written in your brand voice
          </span>
        </div>
        <div className="pbm2-kv">
          <span className="pbm2-kv__k">03 · Day 1–30 sprint checklist</span>
          <span className="pbm2-kv__v">
            Daily 30–45 min operator runbook to 50–100 calls/mo
          </span>
        </div>
      </div>
    </div>
  );
}
