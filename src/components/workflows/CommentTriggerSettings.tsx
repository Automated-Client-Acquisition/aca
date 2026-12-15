import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Loader2, Plus, Table2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUnipileAccounts } from "@/hooks/useUnipileAccounts";
import { useAddPost, useMonitoredPosts, useRemovePost } from "@/hooks/useUnipileCampaigns";
import { useCommentWatcher, useCreateCommentWatcher, useUpdateCommentWatcher } from "@/hooks/useCommentWatcher";

/**
 * Settings of the "When someone comments a keyword" trigger: whose posts to watch,
 * which posts, and the keywords. The watcher is created the first time the trigger
 * is picked and saved as the trigger's watcher_id.
 */
export function CommentTriggerSettings({ workflowId, workflowName, watcherId, onWatcher }: {
  workflowId: string;
  workflowName: string;
  watcherId: string | undefined;
  onWatcher: (id: string) => void;
}) {
  const { data: accountData } = useUnipileAccounts();
  const accounts = (accountData?.accounts ?? []).filter((a) => (a.provider === "LINKEDIN" || a.provider === "INSTAGRAM") && a.status === "active");
  const { data: w, isLoading } = useCommentWatcher(watcherId);
  const create = useCreateCommentWatcher();
  const update = useUpdateCommentWatcher(watcherId);
  const { data: posts } = useMonitoredPosts(w?.id ?? null);
  const addPost = useAddPost();
  const removePost = useRemovePost();
  const [keywords, setKeywords] = useState("");
  const [postUrl, setPostUrl] = useState("");
  useEffect(() => { setKeywords(w?.trigger_keywords ?? ""); }, [w?.id, w?.trigger_keywords]);

  const setUp = () => create.mutate(
    { workflowId, name: workflowName, accountId: accounts.length === 1 ? accounts[0].id : null },
    { onSuccess: (x) => onWatcher(x.id) },
  );
  // First time this trigger is picked: make its watcher.
  const missing = !watcherId;
  const started = useRef(false);
  useEffect(() => {
    if (missing && accountData && !started.current) { started.current = true; setUp(); }
  }, [missing, accountData]); // eslint-disable-line react-hooks/exhaustive-deps

  if (missing || isLoading || create.isPending) return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
  if (!w) {
    return (
      <div className="space-y-2 text-xs text-muted-foreground">
        <p>This trigger's settings were deleted.</p>
        <Button size="sm" variant="outline" className="h-7" onClick={setUp}>Set it up again</Button>
      </div>
    );
  }
  if (w.workflow_id && w.workflow_id !== workflowId) {
    return (
      <div className="space-y-2 text-xs text-muted-foreground">
        <p>These settings belong to another automation (this one was probably duplicated). Set up this trigger on its own.</p>
        <Button size="sm" variant="outline" className="h-7" onClick={setUp}>Set up a new one</Button>
      </div>
    );
  }

  const account = accounts.find((a) => a.id === w.account_id);
  const saveKeywords = () => {
    const clean = keywords.split(",").map((k) => k.trim()).filter(Boolean).join(", ");
    if (clean !== (w.trigger_keywords ?? "")) update.mutate({ trigger_keywords: clean });
  };

  return (
    <div className="space-y-4">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Whose posts</span>
        <Select value={w.account_id ?? ""} onValueChange={(account_id) => update.mutate({ account_id })}>
          <SelectTrigger className="h-8"><SelectValue placeholder="Pick a LinkedIn or Instagram account" /></SelectTrigger>
          <SelectContent>
            {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.display_name || a.username || a.provider} · {a.provider === "LINKEDIN" ? "LinkedIn" : "Instagram"}</SelectItem>)}
          </SelectContent>
        </Select>
        {!accounts.length && <span className="block text-xs text-muted-foreground">No LinkedIn or Instagram account connected. <Link to="/settings?tab=senders" className="underline">Connect one</Link>.</span>}
        <span className="block text-xs text-muted-foreground">This account also sends the replies and DMs.</span>
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Keywords (comma separated)</span>
        <Input value={keywords} onChange={(e) => setKeywords(e.target.value)} onBlur={saveKeywords} placeholder="guide, playbook" className="h-8" />
        <span className="block text-xs text-muted-foreground">A comment containing any of them starts a run, once per person and post.</span>
      </label>

      <div className="space-y-1.5">
        <span className="text-xs font-medium text-muted-foreground">Which posts</span>
        <div className="grid grid-cols-2 gap-1.5">
          {[{ v: true, l: "All my posts" }, { v: false, l: "Specific posts" }].map((o) => (
            <button key={String(o.v)} type="button" onClick={() => o.v !== w.auto_add_posts && update.mutate({ auto_add_posts: o.v })}
              className={`rounded-md border px-3 py-1.5 text-sm ${w.auto_add_posts === o.v ? "border-primary bg-primary/[0.04]" : "hover:bg-muted/50"}`}>{o.l}</button>
          ))}
        </div>
        {w.auto_add_posts
          ? <p className="text-xs text-muted-foreground">New posts from {account ? (account.display_name || account.username) : "the account"} are watched as they go out.</p>
          : (
            <div className="space-y-1.5">
              <div className="flex gap-1.5">
                <Input value={postUrl} onChange={(e) => setPostUrl(e.target.value)} placeholder="Paste a post link" className="h-8 text-xs" />
                <Button size="sm" variant="outline" className="h-8 shrink-0" disabled={!postUrl.trim() || addPost.isPending}
                  onClick={() => addPost.mutate({ postUrl: postUrl.trim(), campaignId: w.id }, { onSuccess: () => setPostUrl("") })}>
                  {addPost.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Add
                </Button>
              </div>
              {!posts?.length && <p className="text-xs text-muted-foreground">No posts yet.</p>}
            </div>
          )}
        {!!posts?.length && (
          <ul className="max-h-48 divide-y overflow-auto rounded-md border text-xs">
            {posts.map((p) => (
              <li key={p.id} className="flex items-center gap-2 px-2 py-1.5">
                <span className="min-w-0 flex-1 truncate" title={p.post_content ?? p.post_url}>{p.post_title || p.post_content || p.post_url}</span>
                <a href={p.post_url} target="_blank" rel="noreferrer" aria-label="Open the post" className="text-muted-foreground hover:text-foreground"><ExternalLink className="h-3.5 w-3.5" /></a>
                {!w.auto_add_posts && (
                  <button type="button" aria-label="Stop watching this post" onClick={() => removePost.mutate(p.id)} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex items-start gap-2 rounded-md bg-muted/50 p-2.5 text-xs text-muted-foreground">
        <Table2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Everyone who comments lands in your {w.table_id ? <Link to={`/tables/${w.table_id}`} className="underline">Post commenters</Link> : "Post commenters"} table, with this automation's name as the Source.
          Later steps can use their comment, keyword and profile as variables.
        </span>
      </div>
    </div>
  );
}
