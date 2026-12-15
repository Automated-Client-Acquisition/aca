import { useId, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Bot, ChevronRight, Copy, FlaskConical, MoreHorizontal, Pencil, Plus, Search, Star, Trash2, X } from "lucide-react";
import { AgentSettingsPanel } from "@/components/autopilot/AgentSettingsPanel";
import { AgentTestChat } from "@/components/autopilot/AgentTestChat";
import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DEFAULT_REPLY_AGENT_CONFIG, useAgentProfiles, useAgentProfileUsage, useCreateAgentProfile,
  useDeleteAgentProfile, useSetDefaultAgentProfile, useUpdateAgentProfile, usagePhrase, type AgentProfile,
} from "@/hooks/useAgentProfiles";
import { LEAD_INTENT_LABELS } from "@/types/classification";
import type { AutopilotConfig, AutopilotRule } from "@/types/email";
import { cn } from "@/lib/utils";

const ACTION_LABELS: Record<AutopilotRule["action"], string> = {
  auto_reply: "Auto reply",
  draft_for_approval: "Draft for approval",
  send_calendly: "Send Calendly link",
  book_ghl_appointment: "Book appointment",
  auto_followup_after_return: "Follow up after return",
  escalate: "Hand over",
};

const ESCALATION_LABELS: Record<string, string> = {
  low_confidence: "Low confidence",
  hostile_sentiment: "Hostile reply",
  explicit_request: "Asks for a human",
  max_turns: "Turn limit reached",
  custom_keyword: "Custom keywords",
};

const ROW_GRID = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 lg:grid-cols-[minmax(0,2fr)_minmax(6rem,1fr)_minmax(7rem,1.3fr)_6.75rem_1rem] lg:gap-x-5";
const USAGE_GROUPS = [
  ["campaigns", "Campaigns", "campaign"],
  ["sequences", "Email sequences", "email sequence"],
  ["leadMagnets", "Lead magnets", "lead magnet"],
] as const;
const DATE_FORMAT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

function updatedLabel(value: string | null) {
  return value ? DATE_FORMAT.format(new Date(value)) : "—";
}

function replyMode(profile: AgentProfile) {
  if (!profile.config.enabled) return "Disabled";
  return profile.config.require_approval ? "Draft for approval" : "Auto-send";
}

function AgentIcon() {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-violet-500/15 bg-violet-500/10 text-violet-700 dark:text-violet-300">
      <Bot className="size-4" aria-hidden="true" />
    </span>
  );
}

type Editor = { profile?: AgentProfile; name: string; description: string; config: AutopilotConfig };

export function AIAgentsSettings() {
  const { data: profiles, isLoading, isError, isFetching, refetch } = useAgentProfiles();
  const { data: usage, isLoading: isUsageLoading, isFetching: isUsageFetching, refetch: refetchUsage } = useAgentProfileUsage();
  const create = useCreateAgentProfile();
  const update = useUpdateAgentProfile();
  const remove = useDeleteAgentProfile();
  const setDefault = useSetDefaultAgentProfile();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AgentProfile | null>(null);
  const [testingProfile, setTestingProfile] = useState<AgentProfile | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const testButton = useRef<HTMLButtonElement | null>(null);
  const fieldId = useId();

  const selected = profiles?.find((profile) => profile.id === selectedId);
  const selectedUsage = selected ? usage?.[selected.id] : undefined;
  const saving = create.isPending || update.isPending;
  const term = search.trim().toLowerCase();
  const shown = profiles?.flatMap((profile) => {
    const { id, name, description, config } = profile;
    if (!term) return [{ profile, matches: [] }];

    const matchesProfile = [name, description, config.conversation_goal]
      .some((value) => value?.toLowerCase().includes(term));
    const assignments = usage?.[id];
    const matches = assignments ? USAGE_GROUPS.flatMap(([group, , label]) => {
      const byName = new Map<string, (typeof assignments)[typeof group]>();
      for (const item of assignments[group]) {
        if (!item.name.toLowerCase().includes(term)) continue;
        const sameName = byName.get(item.name);
        if (sameName) sameName.push(item);
        else byName.set(item.name, [item]);
      }
      return [...byName.values()].flatMap((items) => items.map((item, index) => ({
        key: `${group}-${item.id}`,
        name: item.name,
        href: item.href,
        label,
        position: items.length > 1 ? `(${index + 1} of ${items.length})` : null,
      })));
    }) : [];
    return matchesProfile || matches.length ? [{ profile, matches }] : [];
  }) ?? [];
  const firstAgent = !!profiles && profiles.length === 0;

  function createAgent(event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget;
    openEditor();
  }

  function usedIn(profile: AgentProfile) {
    if (isUsageLoading) return "Loading usage…";
    if (!usage) return "Usage unavailable";
    return usagePhrase(usage[profile.id]) ?? "Unused";
  }

  function openEditor(profile?: AgentProfile, duplicate = false) {
    setEditor({
      profile: duplicate ? undefined : profile,
      name: profile ? duplicate ? `${profile.name} (copy)` : profile.name : "",
      description: profile?.description ?? "",
      config: profile?.config ?? DEFAULT_REPLY_AGENT_CONFIG,
    });
  }

  function closePanel() {
    if (saving) return;
    setEditor(null);
    setSelectedId(null);
  }

  function save() {
    if (!editor || saving || !editor.name.trim()) return;
    const values = {
      name: editor.name.trim(),
      description: editor.description.trim(),
      config: editor.config,
    };
    if (editor.profile) {
      update.mutate({ ...values, id: editor.profile.id, description: values.description || null }, {
        onSuccess: () => setEditor(null),
      });
    } else {
      create.mutate(values, {
        onSuccess: (profile) => {
          setSearch("");
          setSelectedId(profile.id);
          setEditor(null);
        },
      });
    }
  }

  const panelTitle = editor ? editor.profile ? "Edit agent" : "New conversation agent" : selected?.name;
  const panelDescription = editor
    ? editor.profile?.name ?? "Configure how this agent answers Inbox replies."
    : selected?.description ?? "Conversation agent";

  return (
    <>
      <SurfaceCard className="overflow-hidden">
        {!firstAgent && <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5">
          <h2 className="text-[15px] font-semibold tracking-tight">Your conversation agents</h2>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative min-w-32 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
              <Input ref={searchInput} className="h-9 pl-8 pr-8 sm:w-56" aria-label="Search conversation agents"
                placeholder="Search agents" value={search} onChange={(event) => setSearch(event.target.value)} />
              {search && shown.length > 0 && (
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search" onClick={() => { setSearch(""); searchInput.current?.focus(); }}>
                  <X className="size-4" />
                </button>
              )}
            </div>
            {shown.length > 0 && (
              <Button variant="outline" size="sm" onClick={createAgent}>
                <Plus className="size-4" /> New agent
              </Button>
            )}
          </div>
        </div>}

        {isLoading ? (
          <div className="divide-y" aria-label="Loading conversation agents" aria-busy="true">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex h-[72px] items-center gap-3 px-5">
                <Skeleton className="size-9" />
                <div className="space-y-2"><Skeleton className="h-3 w-36" /><Skeleton className="h-3 w-24" /></div>
              </div>
            ))}
          </div>
        ) : isError && !profiles ? (
          <EmptyState size="compact" title="Conversation agents couldn’t load"
            actions={<Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>Try again</Button>} />
        ) : !shown.length ? (
          !firstAgent && term ? (
            isUsageLoading ? (
              <p role="status" className="px-4 py-8 text-center text-sm text-muted-foreground">Searching linked assignments…</p>
            ) : !usage ? (
              <EmptyState size="compact" title="Linked assignments couldn’t load"
                actions={<Button variant="outline" size="sm" disabled={isUsageFetching} onClick={() => void refetchUsage()}>Try again</Button>} />
            ) : (
              <EmptyState size="compact" title="No matching agents"
                description="Search by agent name, description, goal, or linked campaign, sequence, or lead magnet name."
                actions={<Button variant="outline" size="sm" onClick={() => { setSearch(""); searchInput.current?.focus(); }}>Clear search</Button>} />
            )
          ) : (
            <EmptyState concept="aiAgents" title="Create your first conversation agent"
              description="Set a goal and decide which replies need your approval, then use the agent to reply to conversations."
              actions={<Button variant="outline" onClick={createAgent}>Create conversation agent</Button>}
            />
          )
        ) : (
          <>
            <div aria-hidden="true" className={cn(ROW_GRID, "hidden border-b bg-muted/35 px-5 py-2 text-xs font-medium text-muted-foreground lg:grid")}>
              <span>Agent</span><span>Reply mode</span><span>Used in</span><span>Updated</span><span />
            </div>
            <ul className="divide-y">
              {shown.map(({ profile, matches }) => (
                <li key={profile.id}
                  className={cn(ROW_GRID, "relative isolate min-h-[72px] w-full px-4 py-3 text-sm transition-colors hover:bg-muted/50 sm:px-5")}>
                  <span className={cn("flex min-w-0 gap-3", matches.length ? "items-start" : "items-center")}>
                    <AgentIcon />
                    <span className="min-w-0">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <button type="button" aria-haspopup="dialog" aria-describedby={`${fieldId}-summary-${profile.id}`}
                          className="min-w-0 text-left font-medium [overflow-wrap:anywhere] after:absolute after:inset-0 after:z-10 after:cursor-pointer focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                          onClick={(event) => { opener.current = event.currentTarget; setSelectedId(profile.id); }}>
                          {profile.name}
                        </button>
                        {profile.is_default && <Badge variant="secondary" className="gap-1 px-1.5 py-0 font-normal"><Star className="size-3 text-amber-600 dark:text-amber-400" /> Default</Badge>}
                      </span>
                      {(profile.config.conversation_goal || profile.description) && (
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{profile.config.conversation_goal || profile.description}</span>
                      )}
                      {matches.length > 0 && (
                        <span className="mt-2 block space-y-0.5 text-xs leading-relaxed">
                          {matches.map(({ key, name, href, label, position }) => (
                            <span key={key} className="block [overflow-wrap:anywhere]">
                              <span className="mr-1.5 text-muted-foreground">Matched {label}</span>{" "}
                              {href ? (
                                <Link to={href} target="_blank" rel="noopener"
                                  className="relative z-20 inline-block max-w-full rounded-sm align-top font-medium underline decoration-muted-foreground/50 underline-offset-2 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                  {name}{position && <span className="ml-1.5 text-muted-foreground">{position}</span>}
                                  <span className="sr-only"> (opens in a new tab)</span>
                                </Link>
                              ) : (
                                <span className="font-medium">{name}{position && ` ${position}`}</span>
                              )}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                  </span>
                  <span id={`${fieldId}-summary-${profile.id}`} className="col-start-1 row-start-2 mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pl-12 text-xs text-muted-foreground lg:contents">
                    <span className="lg:text-sm">{replyMode(profile)}</span>
                    <span className="lg:col-start-3 lg:text-sm max-lg:order-last max-lg:w-full">{usedIn(profile)}</span>
                    <time className="tabular-nums before:mr-2 before:content-['·'] lg:col-start-4 lg:before:hidden" dateTime={profile.updated_at ?? undefined}>{updatedLabel(profile.updated_at)}</time>
                  </span>
                  <ChevronRight className="col-start-2 row-start-1 size-4 text-muted-foreground lg:col-start-5" aria-hidden="true" />
                </li>
              ))}
            </ul>
          </>
        )}
      </SurfaceCard>

      <Sheet open={!!(editor || selected)} onOpenChange={(open) => { if (!open) closePanel(); }}>
        <SheetContent side="right" className="flex h-dvh w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current?.isConnected) opener.current.focus();
            else searchInput.current?.focus();
          }}>
          <div className="shrink-0 border-b px-4 py-4 pr-11 sm:px-6 sm:pr-12">
            <SheetTitle className="flex flex-wrap items-center gap-x-2 gap-y-1 break-words [overflow-wrap:anywhere]">
              {panelTitle}
              {!editor && selected?.is_default && <Badge variant="secondary" className="gap-1 font-normal"><Star className="size-3 text-amber-600 dark:text-amber-400" /> Default</Badge>}
            </SheetTitle>
            <SheetDescription className="mt-1 break-words [overflow-wrap:anywhere]">{panelDescription}</SheetDescription>
          </div>

          {editor ? (
            <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); save(); }}>
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6">
                <div className="space-y-2">
                  <Label htmlFor={`${fieldId}-name`}>Name</Label>
                  <Input id={`${fieldId}-name`} placeholder="e.g. Inbound qualifier" value={editor.name}
                    onChange={(event) => setEditor({ ...editor, name: event.target.value })} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${fieldId}-description`}>Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Textarea id={`${fieldId}-description`} value={editor.description} rows={2}
                    onChange={(event) => setEditor({ ...editor, description: event.target.value })} />
                </div>
                <AgentSettingsPanel config={editor.config} onChange={(config) => setEditor({ ...editor, config })} context="conversation" />
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t px-4 py-3 sm:px-6">
                <Button type="button" variant="outline" disabled={saving} onClick={() => setEditor(null)}>Cancel</Button>
                <Button type="submit" variant="cta" disabled={saving || !editor.name.trim()}>
                  {saving ? "Saving…" : editor.profile ? "Save changes" : "Create agent"}
                </Button>
              </div>
            </form>
          ) : selected && (
            <>
              <div className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-3 sm:px-6">
                <Button variant="outline" size="sm" onClick={() => openEditor(selected)}><Pencil className="size-4" /> Edit agent</Button>
                <Button ref={testButton} variant="outline" size="sm" onClick={() => setTestingProfile(selected)}><FlaskConical className="size-4" /> Test agent</Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="ml-auto size-9" aria-label="More agent actions"><MoreHorizontal className="size-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => openEditor(selected, true)}><Copy className="mr-2 size-4" /> Duplicate</DropdownMenuItem>
                    {!selected.is_default && (
                      <DropdownMenuItem disabled={setDefault.isPending} onSelect={() => setDefault.mutate(selected.id)}>
                        <Star className="mr-2 size-4" /> Set as default
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleteTarget(selected)}>
                      <Trash2 className="mr-2 size-4" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
                <section aria-labelledby={`${fieldId}-usage`} className="space-y-2.5">
                  <h3 id={`${fieldId}-usage`} className="text-sm font-semibold">Used in</h3>
                  {isUsageLoading ? (
                    <Skeleton className="h-10 w-full" aria-label="Loading linked items" />
                  ) : !usage ? (
                    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <p>Linked items couldn’t load.</p>
                      <Button variant="outline" size="sm" disabled={isUsageFetching} onClick={() => void refetchUsage()}>Try again</Button>
                    </div>
                  ) : selectedUsage ? (
                    <div className="divide-y rounded-lg border">
                      {USAGE_GROUPS.map(([key, label]) => {
                        const items = selectedUsage[key];
                        if (!items.length) return null;
                        return (
                          <details key={`${selected.id}-${key}`} open>
                            <summary className="cursor-pointer px-4 py-2.5 text-xs font-medium text-muted-foreground hover:bg-muted/40">{label}</summary>
                            <ul className="px-4 pb-2 pl-5 text-sm">
                              {items.map(({ id, name, href }) => (
                                <li key={id} className="[overflow-wrap:anywhere]">
                                  {href ? (
                                    <Link to={href} target="_blank" rel="noopener" className="block rounded-md px-2 py-1.5 underline decoration-muted-foreground/50 underline-offset-4 hover:bg-muted/50 hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                                      {name}
                                      <span className="sr-only"> (opens in a new tab)</span>
                                    </Link>
                                  ) : (
                                    <div className="px-2 py-1.5">
                                      {name} <span className="text-xs text-muted-foreground">· Workflow unavailable</span>
                                    </div>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </details>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">No linked campaigns, sequences, or lead magnets.</p>
                  )}
                </section>
                <dl className="grid grid-cols-2 gap-3 rounded-xl border bg-muted/25 p-4 text-sm sm:grid-cols-3">
                  <div><dt className="text-xs text-muted-foreground">Reply mode</dt><dd className="mt-1 font-medium">{replyMode(selected)}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Limits</dt><dd className="mt-1 font-medium">{selected.config.max_auto_replies} replies · {selected.config.max_conversation_turns ?? 10} turns</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Last updated</dt><dd className="mt-1 font-medium">{updatedLabel(selected.updated_at)}</dd></div>
                </dl>
                {(selected.config.use_knowledge_base || selected.config.use_tone_profile) && (
                  <div className="flex flex-wrap gap-2">
                    {selected.config.use_knowledge_base && <Badge variant="secondary"><BookOpen className="mr-1 size-3" /> Knowledge base</Badge>}
                    {selected.config.use_tone_profile && <Badge variant="secondary">Tone matching</Badge>}
                  </div>
                )}
                {selected.config.conversation_goal && (
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">Conversation goal</h3>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{selected.config.conversation_goal}</p>
                  </section>
                )}
                {selected.config.system_instructions && (
                  <details className="rounded-lg border">
                    <summary className="cursor-pointer rounded-lg px-4 py-3 text-sm font-medium hover:bg-muted/40">System instructions</summary>
                    <p className="whitespace-pre-wrap break-words px-4 pb-4 text-sm leading-relaxed text-muted-foreground">{selected.config.system_instructions}</p>
                  </details>
                )}
                <section className="space-y-2">
                  <h3 className="text-sm font-semibold">Reply rules</h3>
                  {selected.config.rules.length ? (
                    <ul className="divide-y rounded-lg border">
                      {selected.config.rules.map((rule, index) => (
                        <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-3 py-2.5 text-sm">
                          <span>{LEAD_INTENT_LABELS[rule.intent as keyof typeof LEAD_INTENT_LABELS] || rule.intent}</span>
                          <span className="text-muted-foreground">{rule.action === "auto_reply" && selected.config.require_approval ? "Draft for approval" : ACTION_LABELS[rule.action] || rule.action}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-muted-foreground">No reply rules configured.</p>}
                </section>
                {!!selected.config.escalation_rules?.length && (
                  <section className="space-y-2">
                    <h3 className="text-sm font-semibold">Handoff rules</h3>
                    <ul className="divide-y rounded-lg border">
                      {selected.config.escalation_rules.map((rule, index) => (
                        <li key={index} className="px-3 py-2.5 text-sm">
                          <span>{ESCALATION_LABELS[rule.condition] || rule.condition}</span>
                          {typeof rule.threshold === "number" && <span className="ml-2 text-muted-foreground">{rule.threshold.toFixed(2)}</span>}
                          {!!rule.keywords?.length && <p className="mt-0.5 break-words text-xs text-muted-foreground">{rule.keywords.join(", ")}</p>}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete agent?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes “{deleteTarget?.name}”. Conversations using it keep their current configuration.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                if (deleteTarget) remove.mutate(deleteTarget.id, {
                  onSuccess: () => { setDeleteTarget(null); closePanel(); },
                });
              }}>
              {remove.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AgentTestChat open={!!testingProfile} onOpenChange={(open) => { if (!open) setTestingProfile(null); }} profile={testingProfile}
        onCloseAutoFocus={(event) => { event.preventDefault(); testButton.current?.focus(); }} />
    </>
  );
}
