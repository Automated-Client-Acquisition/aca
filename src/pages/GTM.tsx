import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { AcquisitionPlaybookPlanCard } from "@/components/onboarding/AcquisitionPlaybookPlan";
import { recommendAcquisitionPlaybook, type AcquisitionPlaybookPlan } from "@/lib/acquisition-playbook-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, ArrowRight, ArrowUpRight } from "lucide-react";
type Artifact = {state:string;next:string;list_id?:string;sequence_id?:string;workflow_id?:string;blueprint_id?:string;source_tables?:Array<{id:string;label:string}>};
type Saved = {id:string;plan:AcquisitionPlaybookPlan;artifacts:Record<string,Artifact>;created_at:string};
const db=supabase as any;

export default function GTM() {
  const {currentOrganization}=useAuth();
  const [params]=useSearchParams();
  const [business,setBusiness]=useState("");const [category,setCategory]=useState("");const [offer,setOffer]=useState("");const [audience,setAudience]=useState("");const [target,setTarget]=useState("");
  const [editing,setEditing]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
  const org=currentOrganization?.id;
  const query=useQuery({queryKey:["gtm-plans",org],enabled:!!org,queryFn:async():Promise<Saved[]>=>{
    const {data,error}=await db.from("gtm_campaign_plans").select("id,plan,artifacts,created_at").eq("organization_id",org).order("created_at",{ascending:false}).limit(25);
    if(error)throw error;return data??[];
  },refetchInterval: q=>params.has("onboarded") && !q.state.data?.length ? 4000 : false});
  const [selected,setSelected]=useState("");
  const saved=query.data?.find(p=>p.id===selected)||query.data?.[0];
  const input={business,category,offer,audience,target:target?Number(target):undefined};
  const proposal=useMemo(()=>recommendAcquisitionPlaybook(input),[business,category,offer,audience,target]);
  const valid=!!business.trim()&&!!category.trim()&&!!offer.trim()&&!!audience.trim()&&(!target||Number.isInteger(Number(target))&&Number(target)>=1&&Number(target)<=200);
  async function save(){
    if(!org||!valid||busy)return;setBusy(true);setError("");
    try {
      const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(proposal)));
      const key="workspace:"+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
      const {data,error}=await db.rpc("materialize_gtm_plan",{p_org:org,p_key:key,p_plan:proposal});
      if(error)throw error;await query.refetch();setSelected(data);setEditing(false);
    }catch(e){setError(e instanceof Error?e.message:(e as {message?:string})?.message||"Unable to build drafts. Please try again.");}
    finally{setBusy(false);}
  }
  return <AppLayout header={<div className="ml-auto"><UserProfileMenu/></div>}>
    <main className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-sm font-semibold text-muted-foreground">GTM ENGINEERING</p><h1 className="text-3xl font-semibold tracking-tight">Acquisition campaigns</h1><p className="mt-2 text-sm text-muted-foreground">Your automated, human-in-the-loop GTM engineering system. Multiple campaigns, one workspace.</p></div><Button variant="outline" onClick={()=>setEditing(v=>!v)}>{editing?"Close builder":"Engineer new campaigns"}</Button></header>
      {query.isError&&<p role="alert" className="text-sm text-destructive">Couldn't load your campaign engine. <button className="underline" onClick={()=>query.refetch()}>Retry</button></p>}
      {query.isPending&&<p role="status" className="flex items-center gap-2"><Loader2 className="animate-spin" size={16}/>Loading your workspace campaigns…</p>}
      {!saved&&!query.isPending&&!query.isError&&params.has("onboarded")&&!editing&&<div className="rounded-xl border p-5"><p className="font-semibold">Preparing your campaign drafts</p><p className="mt-1 text-sm text-muted-foreground">We'll display them when their workspace records are ready. You can build a plan manually if needed.</p><Button className="mt-3" variant="outline" onClick={()=>setEditing(true)}>Build manually</Button></div>}
      {(editing||(!saved&&!query.isPending&&!params.has("onboarded")))&&<section className="rounded-2xl border bg-card p-5 space-y-4"><h2 className="text-xl font-semibold">Configure your GTM campaigns</h2><div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1 text-sm">Business<Input value={business} onChange={e=>setBusiness(e.target.value)} placeholder="Company or product"/></label>
        <label className="grid gap-1 text-sm">Business model<Input value={category} onChange={e=>setCategory(e.target.value)} placeholder="B2B SaaS, recruitment agency, consultancy…"/></label>
        <label className="grid gap-1 text-sm">Offer<Input value={offer} onChange={e=>setOffer(e.target.value)} placeholder="The result your product or service delivers"/></label>
        <label className="grid gap-1 text-sm">Buyers<Input value={audience} onChange={e=>setAudience(e.target.value)} placeholder="Roles, industry and company type"/></label>
        <label className="grid gap-1 text-sm">30-day target (optional)<Input type="number" min={1} max={200} value={target} onChange={e=>setTarget(e.target.value)} placeholder="Planning objective"/></label>
      </div>{valid&&<AcquisitionPlaybookPlanCard plan={proposal}/>}
      {error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
      <Button disabled={!valid||busy} onClick={save}>{busy?"Building draft assets…":"Build campaign drafts"} <ArrowRight size={16}/></Button><p className="text-xs text-muted-foreground">No sends, enrollments or publications are activated.</p></section>}
      {saved&&<><div className="flex gap-3 flex-wrap items-center"><label className="text-sm font-medium">Saved plan <select className="ml-2 rounded-md border bg-background p-2" value={saved.id} onChange={e=>setSelected(e.target.value)}>{query.data?.map(p=><option value={p.id} key={p.id}>{p.plan.business} · {p.plan.goal}</option>)}</select></label><Link className="text-sm underline" to="/tables">Open buyer tables</Link></div>
        <AcquisitionPlaybookPlanCard plan={saved.plan}
          statuses={Object.fromEntries(saved.plan.campaigns.map(c=>[c.key,saved.artifacts[c.key]?.state==="draft"?"Draft created":"Needs setup"]))}
          renderCampaignActions={c=>{const a=saved.artifacts[c.key];return <>
          <p className="acq-campaign-action-next">{a?.next??"Draft assets not recorded yet. Check provisioning."}</p>
          <div className="acq-campaign-action-links">
            {a?.workflow_id&&<Link to={`/workflows/${a.workflow_id}`}>Review automation <ArrowUpRight size={13}/></Link>}
            {a?.sequence_id&&<Link to={`/email/sequences/${a.sequence_id}`}>Email draft</Link>}
            {a?.blueprint_id&&<Link to={`/blueprints/${a.blueprint_id}`}>Content blueprint <ArrowUpRight size={13}/></Link>}
            {c.kind==="outbound"&&<Link to="/tables/new/signal">Configure signal source</Link>}
            {c.kind==="inbound"&&<Link to="/automations">Set up resource delivery</Link>}
            {c.kind==="activation"&&<Link to="/inbox">Review conversations <ArrowUpRight size={13}/></Link>}
            {a?.list_id&&<Link to="/audiences">Review buyers</Link>}
            {a?.source_tables?.map(t=><Link key={t.id} to={`/tables/${t.id}`}>{t.label}</Link>)}
          </div></>}}/>
        </>}
    </main>
  </AppLayout>;
}
