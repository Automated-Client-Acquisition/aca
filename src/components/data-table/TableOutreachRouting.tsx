import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, GitBranch, Info, Plus, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useAgentProfiles } from "@/hooks/useAgentProfiles";
import { guessContactMapping, type ListColumn } from "@/hooks/useDataTables";
import { replyAgentOf, useAutomationOptions, useWorkflows, useWorkflowSequenceOptions } from "@/hooks/useWorkflows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

type Kind = "sequence" | "campaign";
type Rule = { key: string; op: "equals" | "contains" | "not_empty" | "empty" | "gte" | "lte"; value: string };
type Route = { kind: Kind; destination_id: string; destination_name: string; cutoff: number };
type Preview = { matches: number; status: string; already_connected: boolean; blocked_reason?: string | null; cutoff: number; name: string };
const number = (n: number) => n.toLocaleString();
const field = "h-10 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const emptyRule: Rule = { key: "", op: "equals", value: "" };
const requiresValue = (op: Rule["op"]) => op !== "empty" && op !== "not_empty";
const comparisons: Record<Rule["op"], string> = { equals: "is exactly", contains: "contains", gte: "is at least", lte: "is at most", not_empty: "is not empty", empty: "is empty" };
const isNumeric = (op: Rule["op"]) => op === "gte" || op === "lte";
export const outreachRouteOf = (column: ListColumn) => (column.config as { outreach_route?: Route } | null)?.outreach_route;
const enabled = (column: ListColumn) => (column.config as { auto_run?: boolean } | null)?.auto_run === true;

export function TableOutreachRouting({ listId, columns, initialRouteId, onClose, onSetUpWorkflow }: {
  listId: string; columns: ListColumn[]; initialRouteId?: string; onClose: () => void; onSetUpWorkflow?: (workflowId: string) => void;
}) {
  const { currentOrganization } = useAuth();
  const client = useQueryClient();
  const sequences = useWorkflowSequenceOptions();
  const campaigns = useAutomationOptions();
  const profiles = useAgentProfiles();
  const workflows = useWorkflows();
  const routes = columns.filter(outreachRouteOf);
  const fields = useMemo(() => columns.filter((col) => !outreachRouteOf(col)), [columns]);
  const defaultMap = useMemo(() => guessContactMapping(fields), [fields]);
  const [form, setForm] = useState(!initialRouteId && routes.length === 0);
  const [kind, setKind] = useState<Kind | "workflow">("sequence");
  const [pickedWorkflow, setPickedWorkflow] = useState("");
  const [destination, setDestination] = useState("");
  const [identity, setIdentity] = useState(defaultMap.primary_email ?? "");
  const [rules, setRules] = useState<Rule[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [review, setReview] = useState<{ id: string; result: Preview } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const selection = kind === "sequence" ? sequences : campaigns;
  const available = selection.data?.filter((item) => item.status === "active") ?? [];
  const unavailable = selection.data?.filter((item) => item.status !== "active") ?? [];
  const liveWorkflows = workflows.data?.filter((item) => item.status === "live" && item.description !== "Managed by Table outreach routing.") ?? [];
  const target = selection.data?.find((item) => item.id === destination && item.status === "active");
  const replyTo = replyAgentOf(target);
  const profileName = replyTo?.kind === "profile" ? profiles.data?.find((p) => p.id === replyTo.id)?.name : null;
  const fieldKey = kind === "sequence" ? "primary_email" : "primary_linkedin_url";
  const request = {
    kind, destination_id: destination, name: target?.name?.slice(0,100) || "",
    mapping: { ...defaultMap, [fieldKey]: identity }, conditions: rules.map((r) => ({...r, value: r.value.trim()})),
  };
  const duplicate = routes.some((col) => {
    const route = outreachRouteOf(col);
    return route?.kind === kind && route.destination_id === destination;
  });
  const ready = kind !== "workflow" && !!target && !!identity && !!currentOrganization && !duplicate &&
    rules.every((rule) => !!rule.key && (!requiresValue(rule.op) || (isNumeric(rule.op)
      ? /^-?[0-9]{1,14}([.][0-9]{1,10})?$/.test(rule.value.trim()) : !!rule.value.trim())));
  const reset = () => { setPreview(null); setError(""); setResult(""); };
  useEffect(() => { if (error) errorRef.current?.focus({preventScroll:true}); }, [error]);

  async function call(mode: string, extra: Record<string, unknown>, apply: (data: any) => void) {
    if (busy || !currentOrganization) return;
    setError(""); setResult(""); setBusy(mode);
    try {
      const { data, error: responseError } = await supabase.functions.invoke("table-column-run", {
        body: { action: "outreach_route", mode, list_id: listId, organization_id: currentOrganization.id, ...extra },
      });
      if (responseError) {
        const detail = await responseError.context?.json?.().catch(() => null);
        throw new Error(detail?.error || responseError.message || "The routing request failed.");
      }
      if (!data?.success) throw new Error(data?.error || "The routing request failed.");
      if (mode !== "preview" && mode !== "review") {
        await client.invalidateQueries({ queryKey: ["data-table", currentOrganization.id, listId] });
        void client.invalidateQueries({ queryKey: ["column-runs", listId] });
        if (mode === "create") void client.invalidateQueries({ queryKey: ["workflows"] });
      }
      apply(data);
    } catch (e) { setError(e instanceof Error ? e.message : "The routing request failed."); }
    finally { setBusy(null); }
  }
  const add = () => {
    setForm(true); setReview(null); setConfirmed(false); setDestination(""); setPickedWorkflow(""); setRules([]);
    setIdentity(kind === "sequence" ? defaultMap.primary_email ?? "" : defaultMap.primary_linkedin_url ?? ""); reset();
  };
  const reviewResult = review?.result;
  const openReview = (id: string) => {
    setForm(false); setReview(null); setConfirmed(false);
    void call("review",{column_id:id},(data)=>setReview({id,result:data}));
  };

  return <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <SheetContent side="right" className="flex h-[100dvh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      onOpenAutoFocus={(event) => { event.preventDefault(); headingRef.current?.focus({preventScroll:true}); }}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <SheetHeader className="border-b px-4 pb-4 pt-5 pr-12 text-left sm:px-6 sm:pr-12">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><GitBranch className="h-4 w-4" aria-hidden="true" /> Tables</div>
          <SheetTitle ref={headingRef} tabIndex={-1} className="text-xl outline-none">Outreach routing</SheetTitle>
          <SheetDescription>Enroll matching rows in a campaign or sequence, or use an existing workflow for multiple steps.</SheetDescription>
        </SheetHeader>
        <div className="space-y-5 p-4 sm:p-6">
          {error && <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          {result && <p role="status" className="rounded-lg border p-3 text-sm font-medium">{result}</p>}
          {!form && !review && <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Routes on this Table</h3>
              <Button type="button" size="sm" onClick={add} className="gap-1.5"><Plus className="h-4 w-4" aria-hidden="true" /> New route</Button>
            </div>
            {routes.length === 0 && <p className="text-sm text-muted-foreground">No routes yet. Create one to enroll future rows once they qualify.</p>}
            {routes.map((column) => {
              const route = outreachRouteOf(column)!;
              const active = enabled(column);
              const targetRecord = (route.kind === "sequence" ? sequences.data : campaigns.data)?.find((item) => item.id === route.destination_id);
              return <section key={column.id} className={"space-y-3 rounded-xl border p-4 " + (column.id === initialRouteId ? "border-primary/50" : "")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0"><h4 className="break-words text-sm font-semibold">{route.destination_name}</h4>
                    <p className="mt-1 text-xs text-muted-foreground">{route.kind === "sequence" ? "Email sequence" : "Campaign"} · {active ? "Future rows only" : "Paused"}</p></div>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{active ? targetRecord && targetRecord.status !== "active" ? "Waiting for destination" : "On" : "Paused"}</span>
                </div>
                <p className="break-words text-xs text-muted-foreground">{((column.config as {run_if?: {filters?: Rule[]}}).run_if?.filters ?? []).map((rule) =>
                  `${fields.find((field) => field.key === rule.key)?.name ?? "Missing column"} ${comparisons[rule.op] ?? rule.op}${requiresValue(rule.op) ? " " + rule.value : ""}`).join(" · ")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={!!busy} onClick={() => openReview(column.id)}>Review existing rows</Button>
                  <Button type="button" variant="ghost" size="sm" disabled={!!busy} aria-label={(active ? "Pause " : "Resume ") + route.destination_name}
                    onClick={() => void call(active ? "pause" : "resume", { column_id: column.id },
                      () => setResult(active ? "Route paused. Enrollments already queued are not recalled." : "Route resumed for eligible rows added since it was enabled."))}>{active ? "Pause" : "Resume"}</Button>
                </div>
              </section>;
            })}
          </>}
          {form && <>
            <section aria-label="Destination" className="space-y-3 rounded-xl border p-4">
              <h3 className="text-sm font-semibold">1. Pick a destination</h3>
              <fieldset className="flex flex-wrap gap-x-4 gap-y-2 text-sm"><legend className="sr-only">Destination type</legend>
                {([["sequence","Email sequence"],["campaign","Campaign"],["workflow","Workflow"]] as const).map(([v,label]) =>
                  <label key={v} className="flex items-center gap-2"><input type="radio" name="outreach-kind" checked={kind === v}
                    onChange={() => {setKind(v); setDestination(""); setPickedWorkflow(""); setIdentity(v === "sequence" ? defaultMap.primary_email ?? "" : defaultMap.primary_linkedin_url ?? ""); reset();}} />{label}</label>)}
              </fieldset>
              {kind === "workflow" ? <>
                <label className="block space-y-1.5 text-sm"><span>Live workflow</span>
                  <select className={field} value={pickedWorkflow} onChange={(event) => setPickedWorkflow(event.target.value)}>
                    <option value="">{workflows.isPending ? "Loading workflows…" : "Choose a live workflow…"}</option>
                    {liveWorkflows.map((workflow) => <option key={workflow.id} value={workflow.id}>{workflow.name}</option>)}
                  </select>
                </label>
                {workflows.isError ? <p role="status" className="text-sm">Workflows didn’t load. <Button type="button" variant="link" onClick={() => void workflows.refetch()}>Retry</Button></p>
                  : !workflows.isPending && !liveWorkflows.length && <p className="text-sm text-muted-foreground">No live workflows yet. Publish one in <Link className="underline" to="/automations?kind=workflow">Automations</Link> first.</p>}
                <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">A workflow can qualify a lead, choose a destination, or do other work. It uses an action column in this Table, not a direct outreach route.</p>
              </> : <>
              <label className="block space-y-1.5 text-sm"><span>{kind === "sequence" ? "Email sequence" : "Campaign"}</span>
                <select className={field} value={destination} onChange={(event) => {setDestination(event.target.value); reset();}}>
                  <option value="">{selection.isPending ? "Loading destinations…" : "Choose a destination…"}</option>
                  {available.length > 0 && <optgroup label="Active">{available.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>}
                  {unavailable.length > 0 && <optgroup label="Not active">{unavailable.map((item) => <option key={item.id} value={item.id} disabled>{item.name} · {item.status === "paused" ? "Paused" : "Draft"}</option>)}</optgroup>}
                </select>
              </label>
              {selection.isError && <p role="status" className="text-xs text-muted-foreground">Destinations didn’t load. <Button type="button" size="sm" variant="link" onClick={() => void selection.refetch()}>Retry</Button></p>}
              {!selection.isPending && !selection.isError && available.length === 0 && <div role="status" className="rounded-lg bg-muted/50 p-3 text-sm">
                <p className="font-medium">No active {kind === "sequence" ? "email sequences" : "campaigns"}</p>
                <p className="mt-1 text-muted-foreground">Drafts and paused destinations won’t enroll rows. Start or resume one in <Link className="underline" to="/automations">Automations</Link>, or choose a different destination type.</p>
              </div>}
              {duplicate && <p role="status" className="text-sm text-amber-800 dark:text-amber-300">This Table already has a route to that destination. Manage the existing route instead.</p>}
              {target && <div className="rounded-lg bg-muted/50 p-3 text-xs leading-relaxed">
                <strong>Who answers replies:</strong> {profileName ?? (replyTo?.kind === "profile" ? "The selected AI agent" : replyTo?.kind === "custom" ? "The destination’s custom AI agent" : "Your team in the Inbox")}
                {kind === "sequence" && <Link className="ml-1.5 underline" to={`/email/sequences/${target.id}`}>Open sequence</Link>}
              </div>}
              </>}
            </section>
            {kind !== "workflow" && <>
            <section aria-label="Conditions" className="space-y-3 rounded-xl border p-4">
              <h3 className="text-sm font-semibold">2. Only enroll rows that qualify</h3>
              <label className="block space-y-1.5 text-sm"><span>{kind === "sequence" ? "Email column" : "LinkedIn profile column"} (required)</span>
                <select className={field} value={identity} onChange={(event) => {setIdentity(event.target.value); reset();}}>
                  <option value="">Choose a column…</option>
                  {fields.map((col) => <option key={col.key} value={col.key}>{col.name}</option>)}
                </select>
              </label>
              <p className="text-xs text-muted-foreground">Rows wait for a usable contact field and must match every condition you add.</p>
              {rules.map((rule,i) => {
                const update = (patch: Partial<Rule>) => {setRules((all) => all.map((r,j) => i===j ? {...r,...patch} : r)); reset();};
                return <div key={i} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 rounded-lg border p-2 min-[540px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                  <select aria-label={`Condition ${i+1} column`} className={field} value={rule.key} onChange={(e) => update({key:e.target.value})}><option value="">Pick a column…</option>{fields.map((col) => <option key={col.key} value={col.key}>{col.name}</option>)}</select>
                  <select aria-label={`Condition ${i+1} comparison`} className={field} value={rule.op} onChange={(e) => update({op:e.target.value as Rule["op"]})}>{Object.entries(comparisons).map(([op,label])=><option key={op} value={op}>{label}</option>)}</select>
                  {requiresValue(rule.op) ? <Input aria-label={`Condition ${i+1} value`} maxLength={200} value={rule.value} inputMode={isNumeric(rule.op) ? "decimal" : "text"} placeholder={isNumeric(rule.op) ? "Number" : "Value"} onChange={(e) => update({value:e.target.value})} /> : <span aria-hidden="true" />}
                  <Button type="button" size="icon" variant="ghost" aria-label={`Remove condition ${i+1}`} onClick={() => {setRules((all) => all.filter((_,j)=>i!==j)); reset();}}><X className="h-4 w-4" /></Button>
                </div>;
              })}
              <Button type="button" variant="outline" size="sm" disabled={rules.length>=12} className="gap-1.5"
                onClick={() => {setRules((all)=>[...all,{...emptyRule}]); reset();}}><Plus className="h-4 w-4" aria-hidden="true" /> Add condition</Button>
            </section>
            <section aria-label="When routing starts" className="space-y-2 rounded-xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">3. Review before enabling</h3>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">Future rows only</span>
              </div>
              <p className="text-sm text-muted-foreground">Nothing already in this Table will be enrolled. New rows can qualify later as their fields fill in.</p>
              {preview && <div role="status" className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm">
                <p><strong>{number(preview.matches)}</strong> existing rows match the Table rules. None will be enrolled by enabling this route.</p>
                {preview.already_connected && <p className="font-medium text-amber-800 dark:text-amber-300">This Table already feeds that destination. Manage the existing connection instead.</p>}
                {!preview.already_connected && preview.blocked_reason && <p className="font-medium text-amber-800 dark:text-amber-300">{preview.blocked_reason}</p>}
              </div>}
              <Button type="button" variant="outline" size="sm" disabled={!ready || !!busy} onClick={() => void call("preview",request,setPreview)}>
                {busy === "preview" ? "Checking…" : preview ? "Refresh preview" : "Preview matches"}
              </Button>
            </section>
            </>}
          </>}
          {review && <section aria-label="Review existing rows" className="space-y-3 rounded-xl border p-4">
            <h3 className="text-sm font-semibold">Existing rows → {review.result.name}</h3>
            <p className="text-sm"><strong>{number(review.result.matches)} rows</strong> match the route and haven’t been processed by it.</p>
            <p className="flex items-start gap-2 text-sm text-muted-foreground"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />This is a one-time enrollment. The destination still checks contact eligibility, exclusions and prior enrollment, and sends on its own schedule.</p>
            {review.result.blocked_reason && <p role="status" className="text-sm font-medium text-amber-800 dark:text-amber-300">{review.result.blocked_reason}</p>}
            {routes.some((route) => route.id === review.id && !enabled(route)) && <p className="text-sm text-muted-foreground">Resume this route before enrolling existing rows.</p>}
            {review.result.matches > 0 && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1"
              checked={confirmed} onChange={(event)=>setConfirmed(event.target.checked)} />Enroll these existing matches too.</label>}
            <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => openReview(review.id)}>Refresh count</Button>
          </section>}
        </div>
      </div>
      <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
        <Button type="button" variant="outline" disabled={!!busy} onClick={() => {
          if (review || (form && routes.length)) {setReview(null); setForm(false); reset();}
          else onClose();
        }}>{review || (form && routes.length) ? "Back" : "Close"}</Button>
        {form && kind === "workflow" && onSetUpWorkflow && <Button type="button" className="gap-2" disabled={!pickedWorkflow || !!busy}
          onClick={() => onSetUpWorkflow(pickedWorkflow)}>Set up workflow action <ArrowRight className="h-4 w-4" aria-hidden="true" /></Button>}
        {form && kind !== "workflow" && <Button type="button" className="gap-2" disabled={!ready || !preview || preview.blocked_reason || preview.already_connected || preview.status !== "active" || !!busy}
          onClick={() => void call("create",request,() => {setForm(false); setPreview(null); setResult("Route enabled for future rows. No existing rows were enrolled.");})}>
          {busy === "create" ? "Enabling…" : "Enable for future rows"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>}
        {review && <Button type="button" disabled={!confirmed || !reviewResult?.matches || reviewResult?.blocked_reason || reviewResult?.already_connected || reviewResult?.status !== "active" ||
          !routes.find((route) => route.id === review.id && enabled(route)) || !!busy}
          onClick={() => void call("backfill",{column_id:review.id,expected_count:review.result.matches},() => {
            setReview(null); setConfirmed(false); setResult("Existing rows queued for enrollment. The destination will apply its usual checks.");
          })}>{busy === "backfill" ? "Queueing…" : `Enroll up to ${number(review.result.matches)} rows`}</Button>}
      </footer>
    </SheetContent>
  </Sheet>;
}
