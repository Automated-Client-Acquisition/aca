import { ContactSignalsCard } from "@/components/inbox/ContactSignalsCard";
import { useAuth } from "@/contexts/AuthContext";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format, formatDistanceToNowStrict } from "date-fns";
import {
  Ban, Building2, ChevronDown, ChevronUp, Globe, Linkedin, Loader2, Mail, Maximize2, MessageSquare, MoreHorizontal, Phone, Play, Sparkles, Trash2, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { CompanyLogo, PersonAvatar, cleanDomain, flagOf } from "@/components/data-table/visuals";
import { StartAutomationDialog } from "@/components/automations/StartAutomationDialog";
import { FindEmailsDialog } from "@/components/lead-lists/FindEmailsDialog";
import { VerifyEmailsDialog } from "@/components/lead-lists/VerifyEmailsDialog";
import { AnalyzeCompaniesDialog } from "@/components/lead-lists/AnalyzeCompaniesDialog";
import { LinkedDealsCard } from "@/components/deals/LinkedDealsCard";
import { RecordFields, fieldCount, type FieldDef } from "@/components/audiences/RecordFields";
import { useContact, useDeleteContact, useUpdateContact, type CrmContact } from "@/hooks/crm/useContacts";
import { useAddNote } from "@/hooks/crm/useContact";
import { useContactSignals } from "@/hooks/useContactSignals";
import { useContactListMemberships } from "@/hooks/useLeadLists";
import { useLeadCampaignProgress } from "@/hooks/useCampaignProgress";
import { useVerifyEmails } from "@/hooks/useEmailSequences";

const ago = (iso?: string | null) => (iso ? formatDistanceToNowStrict(new Date(iso), { addSuffix: true }) : null);
const human = (s?: string | null) => (s ? s.replace(/_/g, " ") : null);
export const personName = (c: Pick<CrmContact, "display_name" | "first_name" | "last_name" | "primary_email">) =>
  c.display_name || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.primary_email || "Unnamed";

const OUTREACH: Record<string, { label: string; tone: string }> = {
  unreached: { label: "Not contacted", tone: "bg-muted-foreground/40" },
  reached: { label: "Contacted", tone: "bg-sky-500" },
  replied: { label: "Replied", tone: "bg-emerald-500" },
};
const STATUS_OPTIONS = [
  { value: "active", label: "Active" }, { value: "archived", label: "Archived" }, { value: "bounced", label: "Bounced" },
  { value: "unsubscribed", label: "Unsubscribed" }, { value: "do_not_contact", label: "Do not contact" },
];
const RUN_LABEL: Record<string, string> = {
  pending: "Waiting to start", in_progress: "Running", waiting: "Waiting", completed: "Finished", failed: "Failed", replied: "Replied, stopped",
  skipped: "Skipped", handed_off: "Handed to an agent", pending_review: "Waiting for review", sender_disconnected: "Sender disconnected",
};

/** The editable columns of crm_contacts, in the order a person reads them. */
const CORE: Array<{ key: keyof CrmContact; label: string; type?: FieldDef["type"] }> = [
  { key: "first_name", label: "First name" }, { key: "last_name", label: "Last name" }, { key: "job_title", label: "Job title" },
  { key: "company", label: "Company" }, { key: "company_website", label: "Company website", type: "url" },
  { key: "primary_email", label: "Work email", type: "email" }, { key: "primary_phone", label: "Phone", type: "phone" },
  { key: "primary_linkedin_url", label: "LinkedIn", type: "url" }, { key: "instagram_url", label: "Instagram", type: "url" },
  { key: "city", label: "City" }, { key: "state", label: "State or region" }, { key: "country", label: "Country" },
  { key: "lead_score", label: "Lead score", type: "number" }, { key: "linkedin_bio", label: "LinkedIn bio", type: "long" },
];

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>{action}
      </div>
      {children}
    </section>
  );
}

/** Turn what was typed into the patch useUpdateContact takes, keeping display_name in step with the name parts. */
function patchFor(c: CrmContact, key: string, raw: string): Record<string, unknown> {
  const v = raw === "" ? null : raw;
  if (key.startsWith("cf:")) return { custom_fields: { ...(c.custom_fields ?? {}), [key.slice(3)]: v } };
  if (key === "tags") return { tags: raw.split(",").map((t) => t.trim()).filter(Boolean) };
  if (key === "lead_score") return { lead_score: v == null ? 0 : Number(v) };
  if (key === "first_name" || key === "last_name") {
    const first = key === "first_name" ? v : c.first_name;
    const last = key === "last_name" ? v : c.last_name;
    return { [key]: v, display_name: [first, last].filter(Boolean).join(" ") || c.display_name };
  }
  return { [key]: v };
}

export type PersonRecordProps = {
  contactId: string;
  /** The grid's copy, so the header shows at once while the full record loads. */
  initial?: CrmContact | null;
  variant?: "panel" | "page";
  position?: string;
  onPrev?: () => void;
  onNext?: () => void;
  onClose?: () => void;
  /** Called with the saved row after every edit, so the grid can show it without reloading. */
  onSaved?: (c: CrmContact) => void;
  onDeleted?: (id: string) => void;
};

/** A person, Clay-style: who they are and what to do next, what happened, and every field, editable in place. */
export function PersonRecord({ contactId, initial, variant = "panel", position, onPrev, onNext, onClose, onSaved, onDeleted }: PersonRecordProps) {
  const navigate = useNavigate();
  const q = useContact(contactId);
  const contact = (q.data ?? initial ?? null) as (CrmContact & { activities?: Array<{ id: string; title: string; description: string | null; created_at: string; activity_type: string }>; notes?: Array<{ id: string; content: string; created_at: string }>; company_id?: string | null }) | null;
  const update = useUpdateContact();
  const del = useDeleteContact();
  const { currentOrganization } = useAuth();
  const [tab, setTab] = useState<"overview" | "activity" | "fields">("overview");
  const [dialog, setDialog] = useState<null | "start" | "find" | "verify" | "research" | "delete">(null);
  const { run: runVerify } = useVerifyEmails();

  const save = async (key: string, raw: string) => {
    if (!contact) return;
    const saved = await update.mutateAsync({ id: contact.id, ...patchFor(contact, key, raw) } as Parameters<typeof update.mutateAsync>[0]).catch(() => null);
    if (saved) onSaved?.(saved);
  };

  const fields = useMemo<FieldDef[]>(() => {
    if (!contact) return [];
    const enr = (contact.enrichment_data ?? {}) as Record<string, unknown>;
    const emailSource = typeof enr.email_source === "string" ? enr.email_source : null;
    const out: FieldDef[] = CORE.map((f) => ({
      key: f.key, label: f.label, type: f.type, value: contact[f.key] as string | number | null,
      source: f.key === "primary_email" ? human(emailSource) : null,
    }));
    out.push(
      { key: "status", label: "Status", type: "select", options: STATUS_OPTIONS, value: contact.status },
      { key: "tags", label: "Tags", value: (contact.tags ?? []).join(", ") },
      { key: "email_verification_status", label: "Email status", value: human(contact.email_verification_status), readOnly: true, source: contact.email_verified_at ? "Verifier" : null },
      { key: "source", label: "Lead source", value: human(contact.source), readOnly: true },
      { key: "created_at", label: "Added", value: contact.created_at ? format(new Date(contact.created_at), "d MMM yyyy") : null, readOnly: true },
    );
    for (const [k, v] of Object.entries(contact.custom_fields ?? {})) {
      if (v == null || typeof v !== "object") out.push({ key: `cf:${k}`, label: human(k) ?? k, value: v as string | number | null, source: "Custom field" });
    }
    for (const [k, v] of Object.entries(enr)) {
      if (k === "email_source" || v == null || typeof v === "object" || String(v).length > 300) continue;
      out.push({ key: `enr:${k}`, label: human(k) ?? k, value: String(v), readOnly: true, source: human(contact.enrichment_data?.source as string) ?? "Enrichment" });
    }
    return out;
  }, [contact]);

  if (!contact) {
    return (
      <aside className={cn("flex shrink-0 flex-col items-center justify-center border-l bg-background text-sm text-muted-foreground", variant === "panel" ? "w-[480px]" : "flex-1")}>
        {q.isError ? "This person could not be loaded." : <Loader2 className="h-5 w-5 animate-spin" />}
      </aside>
    );
  }

  const name = personName(contact);
  const domain = contact.company_website ? cleanDomain(contact.company_website) : "";
  const place = [contact.city, contact.country].filter(Boolean).join(", ");
  const outreach = OUTREACH[contact.outreach_status] ?? null;
  const verified = contact.email_verification_status === "valid";

  return (
    <aside className={cn("flex min-h-0 shrink-0 flex-col bg-background", variant === "panel" ? "w-[480px] border-l" : "w-full")} aria-label={`${name} record`}>
      {variant === "panel" && (
        <div className="flex h-11 shrink-0 items-center gap-1 border-b px-2">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onPrev} disabled={!onPrev} aria-label="Previous person"><ChevronUp className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onNext} disabled={!onNext} aria-label="Next person"><ChevronDown className="h-4 w-4" /></Button>
          <span className="flex-1 text-xs tabular-nums text-muted-foreground">{position}</span>
          <Button asChild variant="ghost" size="sm" className="h-8 text-muted-foreground"><Link to={`/audiences/p/${contact.id}`}><Maximize2 className="h-3.5 w-3.5" /> Open full page</Link></Button>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label="Close record"><X className="h-4 w-4" /></Button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={cn("space-y-3 px-5 pb-3 pt-5", variant === "page" && "mx-auto max-w-3xl")}>
          <div className="flex items-start gap-3.5">
            {contact.avatar_url
              ? <img src={contact.avatar_url} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }} />
              : <PersonAvatar name={name} size={56} />}
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold leading-tight">{name}</h1>
              {(contact.job_title || contact.company) && (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {contact.job_title}{contact.job_title && contact.company ? " at " : ""}
                  {contact.company && <span className="font-medium text-foreground">{contact.company}</span>}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {place && <span>{flagOf(contact.country) ? `${flagOf(contact.country)} ` : ""}{place}</span>}
                {contact.primary_linkedin_url && <a href={contact.primary_linkedin_url} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 hover:underline"><Linkedin className="h-3 w-3" />LinkedIn</a>}
                {contact.primary_email && <a href={`mailto:${contact.primary_email}`} className="flex items-center gap-1 hover:underline"><Mail className="h-3 w-3" />{contact.primary_email}{verified ? " ✓" : ""}</a>}
                {contact.primary_phone && <a href={`tel:${contact.primary_phone}`} className="flex items-center gap-1 hover:underline"><Phone className="h-3 w-3" />{contact.primary_phone}</a>}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {outreach && <span className="flex items-center gap-1.5 rounded-full border px-2 py-0.5"><span className={cn("h-1.5 w-1.5 rounded-full", outreach.tone)} />{outreach.label}</span>}
            {contact.stage?.name && <span className="rounded-full border px-2 py-0.5">Stage: {contact.stage.name}</span>}
            {contact.status !== "active" && <span className="rounded-full border border-destructive/40 px-2 py-0.5 text-destructive">{human(contact.status)}</span>}
            {(contact.tags ?? []).slice(0, 4).map((t) => <span key={t} className="rounded-full bg-muted px-2 py-0.5">{t}</span>)}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant="cta" size="sm" onClick={() => setDialog("start")}><Play className="h-3.5 w-3.5" /> Start an automation</Button>
            <Button variant="outline" size="sm" asChild><Link to={`/inbox?contact=${contact.id}`}><MessageSquare className="h-3.5 w-3.5" /> Message</Link></Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Sparkles className="h-3.5 w-3.5" /> Enrich</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => setDialog("find")}>Find work email</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog("verify")} disabled={!contact.primary_email}>Verify email</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog("research")}>Research company</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="h-8 w-8" aria-label="More actions"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => save("status", contact.status === "do_not_contact" ? "active" : "do_not_contact")}>
                  <Ban className="mr-2 h-4 w-4" /> {contact.status === "do_not_contact" ? "Allow contact again" : "Do not contact"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onSelect={() => setDialog("delete")}><Trash2 className="mr-2 h-4 w-4" /> Delete person</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className={cn("sticky top-0 z-10 flex gap-5 border-b bg-background px-5 text-sm", variant === "page" && "justify-center")}>
          {([["overview", "Overview"], ["activity", "Activity"], ["fields", `Fields ${fieldCount(fields)}`]] as const).map(([k, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={cn("-mb-px border-b-2 py-2", tab === k ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>{label}</button>
          ))}
        </div>

        <div className={cn("space-y-5 px-5 py-4", variant === "page" && "mx-auto max-w-3xl")}>
          {tab === "overview" && (
            <>
              {currentOrganization && contact.organization_id === currentOrganization.id && (
                <ContactSignalsCard contactId={contact.id} organizationId={currentOrganization.id} hasEmail={Boolean(contact.primary_email)} />
              )}
              <Overview contact={contact} domain={domain} onOpenActivity={() => setTab("activity")} />
            </>
          )}
          {tab === "activity" && <Activity contact={contact} />}
          {tab === "fields" && <RecordFields fields={fields} onSave={save} saving={update.isPending} />}
        </div>
      </div>

      {dialog === "start" && <StartAutomationDialog open contactIds={[contact.id]} onOpenChange={(o) => { if (!o) setDialog(null); }} />}
      {dialog === "find" && <FindEmailsDialog open contactIds={[contact.id]} onOpenChange={(o) => { if (!o) setDialog(null); }} onComplete={() => q.refetch()} />}
      {dialog === "verify" && <VerifyEmailsDialog open contactIds={[contact.id]} onOpenChange={(o) => { if (!o) setDialog(null); }} onConfirm={(p) => runVerify([contact.id], p)} />}
      {dialog === "research" && <AnalyzeCompaniesDialog open contactIds={[contact.id]} onOpenChange={(o) => { if (!o) setDialog(null); }} onComplete={() => q.refetch()} />}
      <AlertDialog open={dialog === "delete"} onOpenChange={(o) => { if (!o) setDialog(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes them, their activity and their place in every segment and automation. It can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => del.mutate(contact.id, { onSuccess: () => { onDeleted?.(contact.id); if (variant === "page") navigate("/audiences"); } })}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </aside>
  );
}

function Overview({ contact, domain, onOpenActivity }: { contact: CrmContact & { activities?: Array<{ id: string; title: string; created_at: string }>; company_id?: string | null }; domain: string; onOpenActivity: () => void }) {
  const runs = useLeadCampaignProgress(contact.id);
  const signals = useContactSignals(contact);
  const memberships = useContactListMemberships([contact.id]);
  const lists = ((memberships.data as Record<string, Array<{ list_id: string; list_name: string }>> | undefined)?.[contact.id] ?? []);
  const recent = (contact.activities ?? []).slice(0, 4);

  return (
    <>
      <Section title="Automations">
        {runs.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : runs.data?.length ? (
          <div className="space-y-1.5">
            {runs.data.slice(0, 5).map((r) => (
              <Link key={r.id} to={`/campaigns/${r.campaign.id}`} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm hover:bg-muted/50">
                <span className="truncate">{r.campaign.name}</span>
                <span className={cn("shrink-0 text-xs", r.status === "replied" ? "text-emerald-600" : r.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{RUN_LABEL[r.status] ?? human(r.status)}</span>
              </Link>
            ))}
          </div>
        ) : <p className="text-sm text-muted-foreground">Not in any automation yet.</p>}
      </Section>

      <Section title="Signals">
        {signals.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : signals.data?.length ? (
          <ul className="space-y-1.5">
            {signals.data.slice(0, 4).map((s) => (
              <li key={s.id} className="rounded-lg border px-3 py-2 text-sm">
                <div className="flex items-center gap-2"><span className="flex-1 truncate font-medium capitalize">{human(s.signalType)}</span><span className="shrink-0 text-xs text-muted-foreground">{ago(s.signalDate ?? s.createdAt)}</span></div>
                {s.detail && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{s.detail}</p>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No signals on this person yet.</p>}
      </Section>

      {contact.company && (
        <Section title="Company">
          <div className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
            <CompanyLogo domain={domain} name={contact.company} size={28} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{contact.company}</div>
              {domain && <a href={`https://${domain}`} target="_blank" rel="noreferrer noopener" className="flex items-center gap-1 text-xs text-muted-foreground hover:underline"><Globe className="h-3 w-3" />{domain}</a>}
            </div>
            {contact.company_id && <Button asChild variant="ghost" size="sm" className="h-7"><Link to={`/audiences/c/${contact.company_id}`}><Building2 className="h-3.5 w-3.5" /> Open company</Link></Button>}
          </div>
        </Section>
      )}

      <Section title="Latest activity" action={recent.length ? <button type="button" onClick={onOpenActivity} className="text-xs text-muted-foreground hover:text-foreground">See all</button> : undefined}>
        {recent.length ? (
          <ul className="space-y-1.5 text-sm">
            {recent.map((a) => <li key={a.id} className="flex gap-3"><span className="min-w-0 flex-1 truncate">{a.title}</span><span className="shrink-0 text-xs text-muted-foreground">{ago(a.created_at)}</span></li>)}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nothing has happened with this person yet.</p>}
      </Section>

      <Section title="Segments">
        {memberships.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : lists.length ? (
          <div className="flex flex-wrap gap-1.5">
            {lists.map((l) => <Link key={l.list_id} to={`/audiences/s/${l.list_id}`} className="rounded-md border px-2 py-0.5 text-xs hover:bg-muted">{l.list_name}</Link>)}
          </div>
        ) : <p className="text-sm text-muted-foreground">Not added to any fixed segment.</p>}
      </Section>

      <LinkedDealsCard contact={{ id: contact.id, display_name: personName(contact), company: contact.company, primary_email: contact.primary_email, company_id: contact.company_id ?? null }} />
    </>
  );
}

function Activity({ contact }: { contact: CrmContact & { activities?: Array<{ id: string; title: string; description: string | null; created_at: string; activity_type: string }>; notes?: Array<{ id: string; content: string; created_at: string }> } }) {
  const addNote = useAddNote();
  const [note, setNote] = useState("");
  const items = useMemo(() => [
    ...(contact.activities ?? []).filter((a) => a.activity_type !== "note_added").map((a) => ({ id: a.id, at: a.created_at, title: a.title, body: a.description, note: false })),
    ...(contact.notes ?? []).map((n) => ({ id: n.id, at: n.created_at, title: "Note", body: n.content, note: true })),
  ].sort((a, b) => b.at.localeCompare(a.at)), [contact.activities, contact.notes]);

  const submit = () => {
    const content = note.trim();
    if (!content) return;
    addNote.mutate({ contact_id: contact.id, content }, { onSuccess: () => setNote("") });
  };

  return (
    <>
      <div className="space-y-2">
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" rows={2} aria-label="Add a note"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(); }} />
        {note.trim() && <div className="flex justify-end"><Button size="sm" variant="cta" onClick={submit} disabled={addNote.isPending}>{addNote.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save note</Button></div>}
      </div>
      {items.length ? (
        <ol className="space-y-3 border-l pl-4">
          {items.map((i) => (
            <li key={i.id} className="relative text-sm">
              <span className={cn("absolute -left-[21px] top-1.5 h-2 w-2 rounded-full", i.note ? "bg-amber-500" : "bg-muted-foreground/50")} />
              <div className="flex gap-3"><span className="min-w-0 flex-1 font-medium">{i.title}</span><span className="shrink-0 text-xs text-muted-foreground">{ago(i.at)}</span></div>
              {i.body && <p className="mt-0.5 whitespace-pre-wrap text-muted-foreground">{i.body}</p>}
            </li>
          ))}
        </ol>
      ) : <p className="text-sm text-muted-foreground">No activity yet.</p>}
    </>
  );
}

