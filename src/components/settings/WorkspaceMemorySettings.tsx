import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Brain, FlaskConical, Gavel, Lightbulb, Pencil, Plus, Trash2, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useWorkspaceContext, useWorkspaceLog } from "@/hooks/useWorkspaceContext";
import { LIMITS, LOG_KIND_LABEL, SECTIONS, type ContextSection, type LogEntry, type LogKind } from "@/lib/workspace-context";

const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });

function SectionCard({
  title,
  hint,
  section,
  saving,
  onSave,
  onRemove,
}: {
  title: string;
  hint?: string;
  section?: ContextSection;
  saving: boolean;
  onSave: (content: string) => Promise<unknown>;
  onRemove?: () => void;
}) {
  const content = section?.content ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(content);
  const [expanded, setExpanded] = useState(false);
  const long = content.length > 420;
  const tooLong = draft.length > LIMITS.sectionChars;

  const start = () => {
    setDraft(content);
    setEditing(true);
  };
  const save = async () => {
    await onSave(draft);
    setEditing(false);
  };

  return (
    <Card className={cn("flex flex-col", !content && !editing && "border-dashed")}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-base">{title}</CardTitle>
            {hint && <CardDescription className="mt-1">{hint}</CardDescription>}
          </div>
          {!editing && (
            <div className="flex shrink-0 gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={start} aria-label={`Edit ${title}`}>
                <Pencil className="h-4 w-4" />
              </Button>
              {onRemove && (
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onRemove} aria-label={`Remove ${title}`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {editing ? (
          <>
            <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={8} autoFocus placeholder={hint} />
            <div className="flex items-center justify-between gap-2">
              <span className={cn("text-xs", tooLong ? "text-destructive" : "text-muted-foreground")}>
                {draft.length.toLocaleString()} / {LIMITS.sectionChars.toLocaleString()}
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
                <Button variant="cta" size="sm" onClick={save} disabled={saving || tooLong}>Save</Button>
              </div>
            </div>
          </>
        ) : content ? (
          <>
            <p className={cn("whitespace-pre-wrap text-sm", long && !expanded && "line-clamp-6")}>{content}</p>
            {long && (
              <button type="button" className="self-start text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setExpanded((v) => !v)}>
                {expanded ? "Show less" : "Show all"}
              </button>
            )}
            {section && (
              <p className="mt-auto text-xs text-muted-foreground">
                Updated {ago(section.updated_at)}{section.updated_by_label ? ` by ${section.updated_by_label}` : ""}
              </p>
            )}
          </>
        ) : (
          <Button variant="outline" size="sm" className="self-start" onClick={start}>
            <Plus className="mr-1 h-4 w-4" /> Add
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

const KIND_ICON: Record<LogKind, typeof Lightbulb> = { research: FlaskConical, learning: Lightbulb, decision: Gavel };

function LogRow({ entry, onDelete }: { entry: LogEntry; onDelete: () => void }) {
  const Icon = KIND_ICON[entry.kind];
  return (
    <li className="flex gap-3 py-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap text-sm">{entry.summary}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <Badge variant="secondary" className="font-normal">{LOG_KIND_LABEL[entry.kind]}</Badge>
          {entry.tags.map((t) => (
            <Badge key={t} variant="outline" className="font-normal">{t}</Badge>
          ))}
          <span>{ago(entry.created_at)}{entry.created_by_label ? ` · ${entry.created_by_label}` : ""}</span>
        </div>
      </div>
      <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onDelete} aria-label="Delete entry">
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}

/** Settings › AI memory: what every agent reads first (get_context / aca context). */
export function WorkspaceMemorySettings() {
  const { data, isLoading, saveSection, removeSection, addCompetitor, removeCompetitor } = useWorkspaceContext();
  const [kind, setKind] = useState<LogKind | "all">("all");
  const log = useWorkspaceLog(kind);
  const [newCustom, setNewCustom] = useState("");
  const [domain, setDomain] = useState("");
  const [notes, setNotes] = useState("");
  const [toDelete, setToDelete] = useState<LogEntry | null>(null);

  const bySlug = new Map((data?.sections ?? []).map((s) => [s.slug, s]));
  const custom = (data?.sections ?? []).filter((s) => s.is_custom);
  const filled = SECTIONS.filter((s) => bySlug.get(s.slug)?.content.trim()).length;

  const addCustom = async () => {
    const title = newCustom.trim();
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
    if (slug.length < 2) return;
    await saveSection.mutateAsync({ slug, title, content: "", isCustom: true });
    setNewCustom("");
  };

  const addComp = async () => {
    if (!domain.trim()) return;
    await addCompetitor.mutateAsync({ domain, notes });
    setDomain("");
    setNotes("");
  };

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-2">
          <Brain className="h-5 w-5 text-muted-foreground" aria-hidden />
          <h2 className="text-xl font-semibold">AI memory</h2>
        </div>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          What your agent knows about this business. Claude reads it before every task (<code className="text-xs">get_context</code>,{" "}
          <code className="text-xs">aca context</code>) and adds what it learns. Correct anything here and every session picks it up.
        </p>
        {!isLoading && (
          <p className="mt-2 text-sm">
            {filled} of {SECTIONS.length} sections filled
            {filled < SECTIONS.length && <span className="text-muted-foreground"> · run <code className="text-xs">/aca:setup</code> in Claude Code to fill the rest by interview</span>}
          </p>
        )}
      </div>

      <section className="space-y-3">
        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {SECTIONS.map((s) => <Skeleton key={s.slug} className="h-40" />)}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {SECTIONS.map((s) => (
              <SectionCard
                key={s.slug}
                title={s.title}
                hint={s.hint}
                section={bySlug.get(s.slug)}
                saving={saveSection.isPending}
                onSave={(content) => saveSection.mutateAsync({ slug: s.slug, title: s.title, content, isCustom: false })}
              />
            ))}
            {custom.map((s) => (
              <SectionCard
                key={s.id}
                title={s.title ?? s.slug}
                section={s}
                saving={saveSection.isPending}
                onSave={(content) => saveSection.mutateAsync({ slug: s.slug, title: s.title ?? s.slug, content, isCustom: true })}
                onRemove={() => removeSection.mutate(s.id)}
              />
            ))}
          </div>
        )}
        <div className="flex max-w-md gap-2">
          <Input value={newCustom} onChange={(e) => setNewCustom(e.target.value)} placeholder="New section, e.g. Pricing notes" onKeyDown={(e) => e.key === "Enter" && addCustom()} />
          <Button variant="outline" onClick={addCustom} disabled={newCustom.trim().length < 2 || saveSection.isPending}>
            <Plus className="mr-1 h-4 w-4" /> Section
          </Button>
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Competitors</CardTitle>
          <CardDescription>Who buyers compare you with, and what you answer to their claims.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {(data?.competitors ?? []).length > 0 && (
            <ul className="divide-y">
              {data!.competitors.map((c) => (
                <li key={c.id} className="flex items-start gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{c.name || c.domain}{c.name && <span className="ml-2 font-normal text-muted-foreground">{c.domain}</span>}</p>
                    {c.notes && <p className="text-sm text-muted-foreground">{c.notes}</p>}
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => removeCompetitor.mutate(c.id)} aria-label={`Remove ${c.domain}`}>
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="lemlist.com" className="sm:w-48" />
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What they claim, how we answer (optional)" maxLength={LIMITS.competitorNotes} />
            <Button variant="cta" onClick={addComp} disabled={!domain.trim() || addCompetitor.isPending}>Add</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
          <div>
            <CardTitle className="text-base">Log</CardTitle>
            <CardDescription className="mt-1">
              Research (so it isn't bought twice), learnings (what worked, with numbers) and decisions (so nobody asks again). Agents add entries; delete one to correct it.
            </CardDescription>
          </div>
          <Tabs value={kind} onValueChange={(v) => setKind(v as LogKind | "all")}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="learning">Learnings</TabsTrigger>
              <TabsTrigger value="research">Research</TabsTrigger>
              <TabsTrigger value="decision">Decisions</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent>
          {log.isLoading ? (
            <Skeleton className="h-24" />
          ) : (log.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing yet. Agents write here as they work: <code className="text-xs">append_log</code> or <code className="text-xs">aca log add</code>.
            </p>
          ) : (
            <ul className="divide-y">
              {log.data!.map((e) => <LogRow key={e.id} entry={e} onDelete={() => setToDelete(e)} />)}
            </ul>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!toDelete} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>Agents stop seeing it. This can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (toDelete) log.removeEntry.mutate(toDelete.id);
                setToDelete(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
