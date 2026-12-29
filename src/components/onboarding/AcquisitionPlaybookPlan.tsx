import { useId, type ReactNode } from "react";
import { ArrowUpRight, CheckCircle2, Crosshair, Radio, Sparkles, Target, Workflow } from "lucide-react";
import type { AcquisitionPlaybookPlan, CampaignMotion } from "@/lib/acquisition-playbook-plan";
import "@/styles/acquisition-playbook-plan.css";

export function GTMCampaignCard({ campaign, index, status, actions }: { campaign: CampaignMotion; index: number; status?: string; actions?: ReactNode }) {
  const Icon = campaign.kind === "inbound" ? Radio : campaign.kind === "activation" ? Workflow : campaign.key === "evaluation" ? Crosshair : Target;
  return (
    <article className={`acq-campaign-card acq-campaign-card--${campaign.kind}`}>
      <header className="acq-campaign-top">
        <span className="acq-campaign-icon"><Icon size={20} aria-hidden="true"/></span>
        <span className="acq-campaign-type">{String(index+1).padStart(2,"0")} / {campaign.kind === "inbound" ? "Inbound" : campaign.kind === "activation" ? "Activation" : "Outbound"}</span>
        {status && <span className={`acq-campaign-status${status==="Draft created"?" acq-campaign-status--draft":""}`}>{status}</span>}
      </header>
      <h3>{campaign.title}</h3>
      <div className="acq-campaign-offer"><span>THE OFFER</span><p>{campaign.offer}</p></div>
      <dl className="acq-campaign-facts"><div><dt>Trigger</dt><dd>{campaign.trigger}</dd></div><div><dt>Channels</dt><dd>{campaign.channel}</dd></div></dl>
      <div className="acq-campaign-kpi"><ArrowUpRight size={16} aria-hidden="true"/><div><small>SUCCESS METRIC</small><strong>{campaign.kpi}</strong></div></div>
      {actions && <div className="acq-campaign-actions">{actions}</div>}
      <details className="acq-campaign-details"><summary>Audience, execution &amp; readiness</summary><dl><div><dt>Audience</dt><dd>{campaign.audience}</dd></div><div><dt>Source</dt><dd>{campaign.source}</dd></div><div><dt>Qualification</dt><dd>{campaign.qualification}</dd></div><div><dt>Cadence</dt><dd>{campaign.cadence}</dd></div><div><dt>Readiness</dt><dd>{campaign.readiness}</dd></div><div><dt>Stop rule</dt><dd>{campaign.stop}</dd></div></dl></details>
    </article>
  );
}

export function AcquisitionPlaybookPlanCard({ plan, compact = false, statuses, renderCampaignActions }: { plan: AcquisitionPlaybookPlan; compact?: boolean; statuses?:Record<string,string>; renderCampaignActions?:(campaign:CampaignMotion)=>ReactNode }) {
  const heading = useId();
  return (
    <section className={`acq-playbook-plan${compact ? " acq-playbook-plan--compact" : ""}`} aria-labelledby={heading}>
      <header className="acq-plan-scoreboard">
        <div className="acq-plan-scoreboard__main">
          <div className="acq-playbook-plan__eyebrow"><Sparkles size={14} aria-hidden="true"/> Your GTM engine</div>
          <p className="acq-plan-goal-label">30-DAY PLANNING OBJECTIVE</p>
          <h2 id={heading}><span>{plan.target}</span> {plan.metric}</h2>
          <p className="acq-plan-scoreboard__note">A target to work towards, not a guaranteed result.</p>
        </div>
        <div className="acq-plan-scoreboard__side">
          <span className="acq-plan-tag"><CheckCircle2 size={15} aria-hidden="true"/> Human in the loop</span>
          <strong>{plan.business}</strong>
          <span>{plan.campaigns.length} parallel campaign motions</span>
          <span className="acq-plan-audience">Buyer focus: {plan.audience}</span>
        </div>
      </header>
      <div className="acq-plan-section-title"><div><span>CAMPAIGN ARCHITECTURE</span><h3>Run together. Measure individually.</h3></div><p>Activate only after review.</p></div>
      <div className="acq-campaign-grid">{plan.campaigns.map((c,i)=><GTMCampaignCard key={c.key} campaign={c} index={i} status={statuses?.[c.key]} actions={renderCampaignActions?.(c)}/>)}</div>
      <details className="acq-plan-math"><summary>How we model the target</summary><p>{plan.math}</p><small>{plan.assumptions}</small></details>
    </section>
  );
}
