import { useState } from "react";
import { Link } from "react-router-dom";
import { Bot, Check, Loader2, Plus, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  DEFAULT_REPLY_AGENT_CONFIG, useAgentProfiles, useCreateAgentProfile, type AgentProfile,
} from "@/hooks/useAgentProfiles";

/** What a conversation agent is trying to get to, in the words the picker and the Agents page show. */
const GOALS: Array<{ id: string; label: string; d: string; goal: string }> = [
  { id: "call", label: "Book a call", d: "Qualify, then send your link", goal: "Book a call: qualify their interest, then send the booking link." },
  { id: "asset", label: "Deliver an asset", d: "Send it, ask one question", goal: "Deliver the promised resource, then ask one question about what they're working on." },
  { id: "qualify", label: "Qualify and route", d: "Find fit, hand over the good ones", goal: "Qualify the lead (need, size, timing) and hand over to a human when they are a fit." },
];

/** "Hands over when …": the escalation rules of a conversation agent, as one phrase. */
export function handOverPhrase(p: AgentProfile): string | null {
  const parts = (p.config.escalation_rules ?? []).map((r) =>
    r.condition === "explicit_request" ? "they ask for a human"
      : r.condition === "hostile_sentiment" ? "they turn hostile"
      : r.condition === "low_confidence" ? "it isn't sure"
      : r.condition === "max_turns" ? `${p.config.max_conversation_turns ?? 10} turns pass`
      : r.condition === "custom_keyword" && r.keywords?.length ? `they say ${r.keywords.slice(0, 3).map((k) => `"${k}"`).join(" or ")}`
      : null).filter(Boolean) as string[];
  return parts.length ? parts.join(", ") : null;
}

/**
 * Quick-create a conversation agent (an ai_agent_profiles row) without leaving the screen:
 * a name, what it should do with replies, its goal and approval. The full editor (intent rules,
 * escalation, knowledge) stays on Agents › Conversation agents.
 */
export function NewConversationAgentSheet({ open, onOpenChange, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (profile: AgentProfile) => void;
}) {
  const create = useCreateAgentProfile();
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [goal, setGoal] = useState<string>("call");
  const [approval, setApproval] = useState(true);
  const reset = () => { setName(""); setInstructions(""); setGoal("call"); setApproval(true); };
  const submit = () => {
    const g = GOALS.find((x) => x.id === goal);
    create.mutate({
      name: name.trim() || g?.label || "Reply agent",
      description: g?.label,
      config: { ...DEFAULT_REPLY_AGENT_CONFIG, require_approval: approval, conversation_goal: g?.goal, system_instructions: instructions.trim() || undefined },
    }, {
      onSuccess: (p) => { onCreated(p); reset(); onOpenChange(false); },
    });
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>New conversation agent</SheetTitle>
          <SheetDescription>It answers replies in the Inbox. Saved to Agents › Conversation agents, where edits apply everywhere it's used.</SheetDescription>
        </SheetHeader>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. SDR follow-up" className="h-9" autoFocus />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">What should it do with replies?</span>
          <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={5}
            placeholder="They commented on a competitor's post about cold email. Thank them, ask what they're testing, offer a 15 min call if they mention volume." />
        </label>
        <div className="space-y-1.5" role="radiogroup" aria-label="Goal">
          <span className="text-xs font-medium text-muted-foreground">Goal</span>
          <div className="grid gap-2">
            {GOALS.map((g) => (
              <button key={g.id} type="button" role="radio" aria-checked={goal === g.id} onClick={() => setGoal(g.id)}
                className={cn("rounded-lg border px-3 py-2 text-left", goal === g.id ? "border-primary bg-primary/[0.04]" : "hover:bg-muted/50")}>
                <span className="block text-sm font-medium">{g.label}</span><span className="block text-xs text-muted-foreground">{g.d}</span>
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={approval} onCheckedChange={(v) => setApproval(v === true)} /> Ask me before each reply goes out
        </label>
        <div className="mt-auto flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="cta" onClick={submit} disabled={create.isPending}>
            {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Create and use here
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * "Who answers their replies": one radio list of the org's conversation agents, plus "Nobody,
 * I reply myself" and "+ New conversation agent" (opens the quick-create sheet and selects the
 * new agent). `value` null = nobody. `extra` is an optional first option (e.g. a custom agent
 * set on the campaign itself).
 */
export function ConversationAgentPicker({ value, onChange, disabled, extra }: {
  value: string | null;
  onChange: (profileId: string | null) => void;
  disabled?: boolean;
  extra?: { id: string; label: string; d?: string };
}) {
  const { data: profiles, isLoading } = useAgentProfiles();
  const [creating, setCreating] = useState(false);
  const row = (on: boolean) => cn("flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition disabled:opacity-60", on ? "border-primary bg-primary/[0.04]" : "hover:bg-muted/50");
  const dot = (on: boolean) => (
    <span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border", on ? "border-primary" : "border-muted-foreground/40")}>
      {on && <span className="h-2 w-2 rounded-full bg-primary" />}
    </span>
  );
  return (
    <div className="space-y-1.5" role="radiogroup" aria-label="Who answers their replies">
      {isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      {extra && (
        <button type="button" role="radio" aria-checked={value === extra.id} disabled={disabled} onClick={() => onChange(extra.id)} className={row(value === extra.id)}>
          {dot(value === extra.id)}
          <span className="min-w-0"><span className="block text-sm">{extra.label}</span>{extra.d && <span className="block text-xs text-muted-foreground">{extra.d}</span>}</span>
        </button>
      )}
      {(profiles ?? []).map((p) => {
        const on = value === p.id;
        return (
          <button key={p.id} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(p.id)} className={row(on)}>
            {dot(on)}
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm">
                <Bot className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="truncate">{p.name}</span>
                {p.is_default && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400" aria-label="Default" />}
              </span>
              {(p.config.conversation_goal || p.description) && <span className="block truncate text-xs text-muted-foreground">Goal: {p.config.conversation_goal || p.description}</span>}
            </span>
          </button>
        );
      })}
      <button type="button" role="radio" aria-checked={value === null} disabled={disabled} onClick={() => onChange(null)} className={row(value === null)}>
        {dot(value === null)}<span className="text-sm">Nobody, I reply myself</span>
      </button>
      <button type="button" disabled={disabled} onClick={() => setCreating(true)}
        className="flex w-full items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-left text-sm text-muted-foreground hover:border-foreground/40 hover:text-foreground disabled:opacity-60">
        <Plus className="h-3.5 w-3.5" /> New conversation agent
      </button>
      <p className="text-xs text-muted-foreground">Edit agents in <Link to="/ai-agents?kind=conversation" className="underline">Agents › Conversation</Link>. Edits there apply everywhere they answer.</p>
      <NewConversationAgentSheet open={creating} onOpenChange={setCreating} onCreated={(p) => onChange(p.id)} />
    </div>
  );
}
