import { useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AdConnectionStatus } from "@/hooks/useCreativeStrategy";
import { useMetaAction, useMetaQuery, type MetaOperation, type MetaStatus } from "@/hooks/useMetaOperations";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Choice = { id: string; name: string };
type PagePost = { id: string; message: string | null; created_time: string | null; permalink_url: string | null };
type PageComment = {
  id: string; message: string | null; from: { name: string } | null; created_time: string | null;
  is_hidden: boolean | null; can_comment: boolean; can_edit: boolean;
};
type CursorPage<T> = { data: T[]; next: string | null };
type DeliveryItem = Choice & { status: string };
type Campaign = DeliveryItem & { objective: string };
type ImportResult = { scanned: number; created: number; matched: number; alreadyImported: number; skipped: number; nextCursor: string | null };

const OPERATIONS = {
  campaigns: { title: "Campaign management", description: "Create paused campaigns and Page ads, rename campaigns, and control delivery." },
  leads: { title: "Lead imports", description: "Bring submissions from Facebook Instant Forms into ACA Contacts." },
  comments: { title: "Page comments", description: "Reply to and moderate comments on posts from your Facebook Pages." },
} satisfies Record<MetaOperation, { title: string; description: string }>;

function StateMessage({ loading, error, empty }: { loading?: boolean; error?: Error | null; empty?: string }) {
  if (loading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden="true" />Loading…</p>;
  if (error) return <p role="alert" className="flex gap-2 text-sm text-destructive"><AlertCircle className="size-4 shrink-0" aria-hidden="true" />{error.message}</p>;
  if (empty) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return null;
}

function ChoiceField({ id, label, value, options, onChange, disabled }: {
  id: string; label: string; value: string; options: Choice[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-ring disabled:opacity-50">
        <option value="">Select…</option>
        {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
    </div>
  );
}

function useCursor() {
  const [history, setHistory] = useState<string[]>([]);
  return {
    after: history[history.length - 1],
    hasPrevious: !!history.length,
    previous: () => setHistory((values) => values.slice(0, -1)),
    next: (value: string) => setHistory((values) => [...values, value]),
    reset: () => setHistory([]),
  };
}

function Pagination({ cursor, next }: { cursor: ReturnType<typeof useCursor>; next?: string | null }) {
  if (!cursor.hasPrevious && !next) return null;
  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={!cursor.hasPrevious} onClick={cursor.previous}>Previous page</Button>
      <Button variant="outline" size="sm" disabled={!next} onClick={() => { if (next) cursor.next(next); }}>Next page</Button>
    </div>
  );
}

function ConfirmAction({ label, description, onConfirm, disabled, permanent = false }: {
  label: string; description: string; onConfirm: () => void; disabled?: boolean; permanent?: boolean;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button variant="outline" size="sm" disabled={disabled}>{label}</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{label}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction className={permanent ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined} onClick={onConfirm}>{label}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function MetaOperationPanel({ operation, status, accounts }: {
  operation: MetaOperation; status: MetaStatus[MetaOperation]; accounts: AdConnectionStatus["accounts"];
}) {
  const access = useMetaAction("meta-operations");
  const info = OPERATIONS[operation];
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">{info.title}</CardTitle>
          {status.connected && <Badge variant="outline">Connected</Badge>}
        </div>
        <CardDescription>{info.description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!status.connected ? (
          status.available ? (
            <Button variant="cta" disabled={access.isPending} onClick={() => access.mutate({ action: "connect", body: { capability: operation } }, {
              onSuccess: ({ url }) => { window.location.assign(url); },
            })}>Continue with Facebook</Button>
          ) : <StateMessage empty="Facebook has not enabled this connection for this workspace." />
        ) : (
          <>
            {operation === "campaigns" && <CampaignManager accounts={accounts} />}
            {operation === "leads" && <LeadImporter />}
            {operation === "comments" && <CommentManager />}
            {operation !== "campaigns" && (
              <div className="border-t pt-4">
                <ConfirmAction label="Disconnect Facebook Pages" description="ACA will stop using this connection. Information already imported into Contacts will stay there."
                  disabled={access.isPending} onConfirm={() => access.mutate({ action: "disconnect", body: { capability: operation } })} />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

const OBJECTIVES = [
  ["OUTCOME_AWARENESS", "Awareness"], ["OUTCOME_TRAFFIC", "Traffic"], ["OUTCOME_ENGAGEMENT", "Engagement"],
  ["OUTCOME_LEADS", "Leads"], ["OUTCOME_APP_PROMOTION", "App promotion"], ["OUTCOME_SALES", "Sales"],
].map(([id, name]) => ({ id, name }));
const SPECIAL_CATEGORIES = ["CREDIT", "EMPLOYMENT", "HOUSING", "ISSUES_ELECTIONS_POLITICS", "FINANCIAL_PRODUCTS_SERVICES"];

function CampaignManager({ accounts }: { accounts: AdConnectionStatus["accounts"] }) {
  const [selectedAccount, setSelectedAccount] = useState("");
  const account = selectedAccount || (accounts.length === 1 ? accounts[0].external_id : "");
  const cursor = useCursor();
  const list = useMetaQuery<{ campaigns: Campaign[]; next_cursor: string | null }>("meta-campaigns", { account, after: cursor.after }, !!account);
  const action = useMetaAction("meta-campaigns");
  const [name, setName] = useState("");
  const [objective, setObjective] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [countries, setCountries] = useState("");
  return (
    <div className="space-y-5">
      <ChoiceField id="meta-campaign-account" label="Ad account" value={account}
        options={accounts.map((entry) => ({ id: entry.external_id, name: entry.name ?? entry.external_id }))}
        onChange={(value) => { setSelectedAccount(value); cursor.reset(); }} />
      {!accounts.length && <StateMessage empty="Facebook returned no ad accounts." />}
      {account && (
        <>
          <form className="space-y-4 rounded-lg border p-4" onSubmit={(event) => {
            event.preventDefault();
            action.mutate({ action: "create", body: { account, name, objective, special_ad_categories: categories,
              special_ad_category_country: categories.length ? countries.toUpperCase().split(",").map((country) => country.trim()).filter(Boolean) : [] } },
            { onSuccess: () => { setName(""); setObjective(""); setCategories([]); setCountries(""); cursor.reset(); toast.success("Paused campaign created"); } });
          }}>
            <h4 className="font-medium">Create a paused campaign</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="meta-campaign-name">Campaign name</Label><Input id="meta-campaign-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} required /></div>
              <ChoiceField id="meta-campaign-objective" label="Objective" value={objective} options={OBJECTIVES} onChange={setObjective} />
            </div>
            <details className="space-y-3">
              <summary className="cursor-pointer text-sm font-medium">Special ad categories</summary>
              <div className="flex flex-wrap gap-3">
                {SPECIAL_CATEGORIES.map((category) => <label key={category} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={categories.includes(category)} onCheckedChange={(checked) => setCategories((values) => checked === true ? [...values, category] : values.filter((value) => value !== category))} />
                  {category.replace(/_/g, " ").toLowerCase()}
                </label>)}
              </div>
              {!!categories.length && <div className="space-y-2"><Label htmlFor="meta-special-countries">Country codes</Label><Input id="meta-special-countries" placeholder="US, FR" value={countries} onChange={(event) => setCountries(event.target.value)} required /></div>}
            </details>
            <Button type="submit" variant="cta" disabled={action.isPending || !name.trim() || !objective}>Create paused campaign</Button>
          </form>
          <div className="space-y-3">
            <h4 className="font-medium">Campaigns</h4>
            <StateMessage loading={list.isLoading} error={list.error} empty={list.data?.campaigns.length === 0 ? "No campaigns in this account." : undefined} />
            {list.data?.campaigns.map((campaign) => <DeliveryRow key={campaign.id} item={campaign} account={account} kind="campaign" />)}
            <Pagination cursor={cursor} next={list.data?.next_cursor} />
          </div>
          <PageAdForm key={account} account={account} currency={accounts.find((entry) => entry.external_id === account)?.currency}
            engagementCampaigns={(list.data?.campaigns ?? []).filter((entry) => entry.objective === "OUTCOME_ENGAGEMENT")} />
        </>
      )}
    </div>
  );
}

function DeliveryRow({ item, account, kind, page }: { item: DeliveryItem; account: string; kind: "campaign" | "ad set" | "ad"; page?: string }) {
  const change = useMetaAction("meta-campaigns");
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(item.name);
  const action = kind === "campaign" ? "update" : kind === "ad set" ? "update-adset" : "update-page-ad";
  const changeStatus = (status: "ACTIVE" | "PAUSED") =>
    change.mutate({ action, id: item.id, body: { account, page, status, confirm_resume: status === "ACTIVE" } },
      { onSuccess: () => toast.success(status === "ACTIVE" ? "Enabled on Meta" : "Paused on Meta") });
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <span className="break-all text-sm font-medium">{item.name}</span>
        <Badge variant="outline">{item.status}</Badge>
      </div>
      {renaming ? (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          change.mutate({ action, id: item.id, body: { account, page, name: draftName } },
            { onSuccess: () => { setRenaming(false); toast.success("Name updated"); } });
        }}>
          <Input className="min-w-36 flex-1" aria-label="New name" value={draftName} onChange={(event) => setDraftName(event.target.value)} maxLength={200} required />
          <Button type="submit" variant="cta" size="sm" disabled={!draftName.trim() || change.isPending}>Save name</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setRenaming(false)}>Cancel</Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => { setDraftName(item.name); setRenaming(true); }}>Rename</Button>
          {item.status === "ACTIVE" && <Button variant="outline" size="sm" disabled={change.isPending} onClick={() => changeStatus("PAUSED")}>Pause</Button>}
          {item.status === "PAUSED" && <ConfirmAction label={`Enable ${kind}`} description="Meta may begin delivering eligible ads and charging the connected ad account when the campaign, ad set, and ad are all active."
            disabled={change.isPending} onConfirm={() => changeStatus("ACTIVE")} />}
        </div>
      )}
    </div>
  );
}

function postChoices(posts: PagePost[]) {
  return posts.map((post) => ({ id: post.id, name: post.message?.slice(0, 100) || (post.created_time ? new Date(post.created_time).toLocaleDateString() : post.id) }));
}

function PageAdForm({ account, currency, engagementCampaigns }: { account: string; currency?: string | null; engagementCampaigns: Campaign[] }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState("");
  const [post, setPost] = useState("");
  const [adset, setAdset] = useState("");
  const [name, setName] = useState("");
  const [newAdSet, setNewAdSet] = useState<DeliveryItem>();
  const postCursor = useCursor();
  const adsetCursor = useCursor();
  const adsCursor = useCursor();
  const pages = useMetaQuery<{ pages: Choice[] }>("meta-campaigns", { action: "pages" }, open);
  const posts = useMetaQuery<CursorPage<PagePost>>("meta-campaigns", { action: "posts", page, after: postCursor.after }, open && !!page);
  const adsets = useMetaQuery<{ adsets: DeliveryItem[]; next_cursor: string | null }>("meta-campaigns", { action: "adsets", account, after: adsetCursor.after }, open);
  const ads = useMetaQuery<{ ads: DeliveryItem[]; next_cursor: string | null }>("meta-campaigns", { action: "page-ads", account, page, adset, after: adsCursor.after }, open && !!page && !!adset);
  const availableAdSets = adsets.data?.adsets ?? [];
  const selectedAdSet = availableAdSets.find((entry) => entry.id === adset) ?? (newAdSet?.id === adset ? newAdSet : undefined);
  const action = useMetaAction("meta-campaigns");
  const chooseAdSet = (value: string) => { setAdset(value); adsCursor.reset(); };
  return (
    <details className="rounded-lg border p-4" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">Ad sets and Page ads</summary>
      {open && <div className="mt-4 space-y-4">
        <StateMessage loading={pages.isLoading || adsets.isLoading || posts.isLoading} error={pages.error ?? adsets.error ?? posts.error} />
        <ChoiceField id="meta-page-ad-page" label="Facebook Page" value={page} options={pages.data?.pages ?? []} onChange={(value) => { setPage(value); setPost(""); postCursor.reset(); adsCursor.reset(); }} />
        {page && <AdSetForm account={account} page={page} currency={currency} campaigns={engagementCampaigns} onCreated={(created) => {
          setNewAdSet(created); adsetCursor.reset(); chooseAdSet(created.id);
        }} />}
        <ChoiceField id="meta-page-ad-set" label="Ad set" value={adset}
          options={newAdSet && !availableAdSets.some((entry) => entry.id === newAdSet.id) ? [newAdSet, ...availableAdSets] : availableAdSets}
          onChange={chooseAdSet} />
        <Pagination cursor={adsetCursor} next={adsets.data?.next_cursor} />
        {selectedAdSet && <DeliveryRow key={selectedAdSet.id} item={selectedAdSet} account={account} kind="ad set" />}
        {page && adset && <div className="space-y-4">
          <form className="space-y-3 rounded-lg border p-4" onSubmit={(event) => {
            event.preventDefault();
            action.mutate({ action: "create-page-ad", body: { account, page, post_id: post, adset_id: adset, name } },
              { onSuccess: () => { setName(""); adsCursor.reset(); toast.success("Paused Page ad created"); } });
          }}>
            <h4 className="font-medium">Create a paused ad from a Page post</h4>
            <div className="space-y-2"><Label htmlFor="meta-page-ad-name">Ad name</Label><Input id="meta-page-ad-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} required /></div>
            <ChoiceField id="meta-page-ad-post" label="Page post" value={post} options={postChoices(posts.data?.data ?? [])} onChange={setPost} />
            <Pagination cursor={postCursor} next={posts.data?.next} />
            <Button type="submit" variant="cta" disabled={action.isPending || !post || !name.trim()}>Create paused ad</Button>
          </form>
          <StateMessage loading={ads.isLoading} error={ads.error} empty={ads.data?.ads.length === 0 ? "No ads for this Page in the selected ad set." : undefined} />
          {ads.data?.ads.map((ad) => <DeliveryRow key={ad.id} item={ad} account={account} kind="ad" page={page} />)}
          <Pagination cursor={adsCursor} next={ads.data?.next_cursor} />
        </div>}
      </div>}
    </details>
  );
}

function AdSetForm({ account, page, currency, campaigns, onCreated }: {
  account: string; page: string; currency?: string | null; campaigns: Campaign[]; onCreated: (adset: DeliveryItem) => void;
}) {
  const [campaign, setCampaign] = useState("");
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("");
  const [countries, setCountries] = useState("");
  const [beneficiary, setBeneficiary] = useState("");
  const [payer, setPayer] = useState("");
  const action = useMetaAction("meta-campaigns");
  const minorDigits = currency && /^[A-Z]{3}$/.test(currency)
    ? new Intl.NumberFormat(undefined, { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2 : 2;
  const scale = 10 ** minorDigits;
  const budgetMinor = Math.round(Number(budget) * scale);
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Create a paused Engagement ad set</summary>
      {!campaigns.length ? <p className="mt-3 text-sm text-muted-foreground">Create or select an Engagement campaign from the current campaigns page first.</p> : (
        <form className="mt-3 space-y-3" onSubmit={(event) => {
          event.preventDefault();
          action.mutate({ action: "create-adset", body: {
            account, page, name, campaign_id: campaign, daily_budget: budgetMinor, currency,
            countries: countries.toUpperCase().split(",").map((value) => value.trim()).filter(Boolean),
            dsa_beneficiary: beneficiary.trim() || undefined, dsa_payor: payer.trim() || undefined,
          } }, { onSuccess: (payload) => {
            onCreated(payload as DeliveryItem);
            setName(""); setBudget(""); setCountries(""); setBeneficiary(""); setPayer("");
            toast.success("Paused ad set created");
          } });
        }}>
          <ChoiceField id="meta-new-adset-campaign" label="Engagement campaign" value={campaign} options={campaigns} onChange={setCampaign} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="meta-new-adset-name">Ad set name</Label><Input id="meta-new-adset-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} required /></div>
            <div className="space-y-2"><Label htmlFor="meta-new-adset-budget">{currency ? `Daily budget (${currency})` : "Daily budget"}</Label><Input id="meta-new-adset-budget" type="number" step={1 / scale} min={1 / scale} value={budget} onChange={(event) => setBudget(event.target.value)} required disabled={!currency} /></div>
          </div>
          <div className="space-y-2"><Label htmlFor="meta-new-adset-countries">Target countries</Label><Input id="meta-new-adset-countries" placeholder="Country codes, e.g. FR, US" value={countries} onChange={(event) => setCountries(event.target.value)} required /></div>
          <details className="space-y-3">
            <summary className="cursor-pointer text-sm font-medium">Beneficiary and payer disclosures</summary>
            <p className="text-sm text-muted-foreground">Meta requires these names for certain locations, including the EU.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2"><Label htmlFor="meta-new-adset-beneficiary">Beneficiary</Label><Input id="meta-new-adset-beneficiary" value={beneficiary} onChange={(event) => setBeneficiary(event.target.value)} /></div>
              <div className="space-y-2"><Label htmlFor="meta-new-adset-payer">Payer</Label><Input id="meta-new-adset-payer" value={payer} onChange={(event) => setPayer(event.target.value)} /></div>
            </div>
          </details>
          <Button type="submit" variant="cta" disabled={action.isPending || !currency || !campaign || !name.trim() || !countries.trim() || !Number.isSafeInteger(budgetMinor) || budgetMinor <= 0}>Create paused ad set</Button>
        </form>
      )}
    </details>
  );
}

function LeadImporter() {
  const [page, setPage] = useState("");
  const [form, setForm] = useState("");
  const [test, setTest] = useState(false);
  const [result, setResult] = useState<ImportResult>();
  const pages = useMetaQuery<{ pages: Choice[] }>("meta-leads", { action: "pages" });
  const forms = useMetaQuery<{ forms: Choice[] }>("meta-leads", { action: "forms", page }, !!page);
  const action = useMetaAction("meta-leads");
  const importPage = () => action.mutate({
    action: "import", body: { page, form, test, after: result?.nextCursor },
  }, {
    onSuccess: (payload) => {
      const previous = result?.nextCursor ? result : undefined;
      const current = payload as ImportResult;
      setResult({
        ...current,
        created: (previous?.created ?? 0) + current.created,
        matched: (previous?.matched ?? 0) + current.matched,
        alreadyImported: (previous?.alreadyImported ?? 0) + current.alreadyImported,
        skipped: (previous?.skipped ?? 0) + current.skipped,
      });
    },
  });
  return (
    <div className="space-y-4">
      <StateMessage loading={pages.isLoading || forms.isLoading} error={pages.error ?? forms.error}
        empty={pages.data?.pages.length === 0 ? "No Facebook Pages are available to import from." : forms.data?.forms.length === 0 ? "This Page has no Instant Forms." : undefined} />
      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceField id="meta-lead-page" label="Facebook Page" value={page} options={pages.data?.pages ?? []} disabled={action.isPending}
          onChange={(value) => { setPage(value); setForm(""); setResult(undefined); }} />
        <ChoiceField id="meta-lead-form" label="Instant Form" value={form} options={forms.data?.forms ?? []} disabled={!page || action.isPending}
          onChange={(value) => { setForm(value); setResult(undefined); }} />
      </div>
      <label className="flex items-center gap-2 text-sm text-muted-foreground">
        <Checkbox checked={test} disabled={action.isPending} onCheckedChange={(checked) => { setTest(checked === true); setResult(undefined); }} />
        Import Meta test leads into Contacts
      </label>
      <Button variant="cta" disabled={action.isPending || !form} onClick={importPage}>
        {action.isPending ? "Importing…" : result?.nextCursor ? "Import next batch" : result ? "Check for new leads" : "Import leads"}
      </Button>
      {result && <div role="status" className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
        <p className="font-medium">{result.nextCursor ? "Batch imported" : "Import complete"}</p>
        <p>{result.created} new contacts · {result.matched} matched · {result.alreadyImported} already imported · {result.skipped} skipped</p>
        <a href="/contacts" className="font-medium underline underline-offset-2">Open Contacts</a>
      </div>}
    </div>
  );
}

function CommentManager() {
  const [page, setPage] = useState("");
  const [post, setPost] = useState("");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState<PageComment>();
  const postCursor = useCursor();
  const commentCursor = useCursor();
  const pages = useMetaQuery<{ pages: Choice[] }>("meta-comments", { action: "pages" });
  const posts = useMetaQuery<CursorPage<PagePost>>("meta-comments", { action: "posts", page, after: postCursor.after }, !!page);
  const comments = useMetaQuery<CursorPage<PageComment>>("meta-comments", { action: "comments", page, post, after: commentCursor.after }, !!post);
  const action = useMetaAction("meta-comments");
  const choosePost = (value: string) => {
    setPost(value);
    setReply(undefined);
    setMessage("");
    commentCursor.reset();
  };
  return (
    <div className="space-y-4">
      <StateMessage loading={pages.isLoading || posts.isLoading} error={pages.error ?? posts.error}
        empty={pages.data?.pages.length === 0 ? "No Facebook Pages are available to moderate." : posts.data?.data.length === 0 ? "This Page has no posts." : undefined} />
      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceField id="meta-comments-page" label="Facebook Page" value={page} options={pages.data?.pages ?? []}
          onChange={(value) => { setPage(value); choosePost(""); postCursor.reset(); }} />
        <ChoiceField id="meta-comments-post" label="Page post" value={post} options={postChoices(posts.data?.data ?? [])} onChange={choosePost} disabled={!page} />
      </div>
      <Pagination cursor={postCursor} next={posts.data?.next} />
      {post && <>
        <form className="space-y-3 rounded-lg border p-4" onSubmit={(event) => {
          event.preventDefault();
          action.mutate({ action: "publish", body: { page, post, message, parent: reply?.id, after: commentCursor.after } },
            { onSuccess: () => { setMessage(""); setReply(undefined); toast.success("Comment published"); } });
        }}>
          <Label htmlFor="meta-comment-message">{reply ? `Reply to ${reply.from?.name ?? "comment"}` : "Write a comment as your Page"}</Label>
          <Textarea id="meta-comment-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={8000} required />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="cta" disabled={action.isPending || !message.trim()}>{reply ? "Publish reply" : "Publish comment"}</Button>
            {reply && <Button type="button" variant="ghost" onClick={() => setReply(undefined)}>Cancel reply</Button>}
          </div>
        </form>
        <StateMessage loading={comments.isLoading} error={comments.error} empty={comments.data?.data.length === 0 ? "There are no comments on this post yet." : undefined} />
        {comments.data?.data.map((comment) => <CommentRow key={comment.id} comment={comment} page={page} post={post} after={commentCursor.after} onReply={() => setReply(comment)} />)}
        <Pagination cursor={commentCursor} next={comments.data?.next} />
      </>}
    </div>
  );
}

function CommentRow({ comment, page, post, after, onReply }: { comment: PageComment; page: string; post: string; after?: string; onReply: () => void }) {
  const action = useMetaAction("meta-comments");
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.message ?? "");
  const target = { page, post, comment: comment.id, after };
  return (
    <article className="space-y-3 rounded-lg border p-3">
      <header className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{comment.from?.name ?? "Facebook user"}</span>
        {comment.created_time && <time className="text-xs text-muted-foreground" dateTime={comment.created_time}>{new Date(comment.created_time).toLocaleString()}</time>}
        {comment.is_hidden && <Badge variant="outline">Hidden</Badge>}
      </header>
      {editing ? (
        <form className="space-y-2" onSubmit={(event) => {
          event.preventDefault();
          action.mutate({ action: "edit", body: { ...target, message: text } }, { onSuccess: () => { setEditing(false); toast.success("Comment updated"); } });
        }}>
          <Textarea aria-label="Edit comment" value={text} onChange={(event) => setText(event.target.value)} maxLength={8000} />
          <div className="flex gap-2">
            <Button variant="cta" type="submit" size="sm" disabled={action.isPending || !text.trim()}>Save comment</Button>
            <Button variant="ghost" type="button" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <>
          <p className="whitespace-pre-wrap break-words text-sm">{comment.message || "Attachment or unavailable text"}</p>
          <div className="flex flex-wrap gap-2">
            {comment.can_comment && <Button variant="outline" size="sm" onClick={onReply}>Reply</Button>}
            {comment.can_edit && <Button variant="outline" size="sm" onClick={() => { setText(comment.message ?? ""); setEditing(true); }}>Edit</Button>}
            {comment.is_hidden !== null && <Button variant="outline" size="sm" disabled={action.isPending}
              onClick={() => action.mutate({ action: "visibility", body: { ...target, hidden: !comment.is_hidden } })}>
              {comment.is_hidden ? "Unhide" : "Hide"}
            </Button>}
            <ConfirmAction label="Delete comment" description="This removes the comment from Facebook permanently." permanent
              disabled={action.isPending} onConfirm={() => action.mutate({ action: "delete", body: { ...target, confirm: true } })} />
          </div>
        </>
      )}
    </article>
  );
}
