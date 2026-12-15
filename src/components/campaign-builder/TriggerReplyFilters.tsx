import { useMemo, useState } from "react";
import { Check, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useReplyTriggerOptions, type ReplyTriggerOption } from "@/hooks/useReplyTriggerOptions";
import {
  REPLY_INTENT_OPTIONS,
  REPLY_CONFIDENCE_OPTIONS,
  type CampaignEntryRule,
} from "@/lib/campaign-entry";
import { cn } from "@/lib/utils";

const PICKER_LIMIT = 50;

function OptionPicker({
  id,
  label,
  hint,
  options,
  selected,
  onChange,
  emptyLabel,
}: {
  id: string;
  label: string;
  hint: string;
  options: ReplyTriggerOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  emptyLabel: string;
}) {
  const [search, setSearch] = useState("");
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const matches = term ? options.filter((o) => o.name.toLowerCase().includes(term)) : options;
    // Selected options stay visible even when the search hides them
    const picked = options.filter((o) => selected.includes(o.id) && !matches.includes(o));
    return [...picked, ...matches.slice(0, PICKER_LIMIT)];
  }, [options, search, selected]);
  const hidden = Math.max(0, options.length - visible.length);
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <span className="text-xs text-muted-foreground">
          {selected.length ? `${selected.length} selected` : emptyLabel}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {options.length > 8 && (
        <Input id={id} value={search} placeholder="Search" onChange={(e) => setSearch(e.target.value)} />
      )}
      <div className="max-h-56 divide-y overflow-y-auto rounded-lg border">
        {visible.map((option) => (
          <label key={option.id} className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
            <Checkbox
              checked={selected.includes(option.id)}
              onCheckedChange={(checked) =>
                onChange(checked ? [...selected, option.id] : selected.filter((v) => v !== option.id))
              }
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{option.name}</span>
              {option.detail && <span className="text-xs text-muted-foreground">{option.detail}</span>}
            </span>
          </label>
        ))}
        {!visible.length && <div className="p-3 text-sm text-muted-foreground">Nothing found</div>}
      </div>
      {hidden > 0 && (
        <p className="text-xs text-muted-foreground">{hidden} more. Search to narrow the list.</p>
      )}
      {selected.length > 0 && (
        <Button variant="outline" size="sm" onClick={() => onChange([])}>
          Clear
        </Button>
      )}
    </div>
  );
}

const GUARDS: { key: keyof NonNullable<CampaignEntryRule["guards"]>; label: string; detail: string }[] = [
  {
    key: "followupSequence",
    label: "An email follow-up sequence is running",
    detail: "Someone your reply rules already put into a follow-up sequence.",
  },
  {
    key: "aiActive",
    label: "The AI agent is already handling them",
    detail: "AI is on for one of their conversations, or it drafted a reply to this one.",
  },
  {
    key: "teammateReplied",
    label: "A teammate already answered",
    detail: "Someone on your team messaged them after the reply came in.",
  },
];

export function TriggerReplyFilters({
  rule,
  patch,
}: {
  rule: CampaignEntryRule;
  patch: (values: Partial<CampaignEntryRule>) => void;
}) {
  const options = useReplyTriggerOptions();
  const intents = rule.intents ?? [];
  const steps = rule.stepNumbers ?? [];
  const guards = rule.guards ?? {};
  const email = rule.channel === "email" || rule.channel === "any";
  const linkedin = rule.channel === "linkedin" || rule.channel === "any";

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="trigger-reply-channel">Replies on</Label>
        <Select
          value={rule.channel}
          onValueChange={(value) =>
            patch({
              channel: value,
              ...(value === "linkedin" ? { sequenceIds: [], mailboxIds: [], stepNumbers: [] } : {}),
              ...(value === "email" ? { sourceCampaignIds: [] } : {}),
            })
          }
        >
          <SelectTrigger id="trigger-reply-channel">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="email">Cold email</SelectItem>
            <SelectItem value="linkedin">LinkedIn</SelectItem>
            <SelectItem value="any">Email or LinkedIn</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Reply type</Label>
        <div className="flex flex-wrap gap-2">
          {REPLY_INTENT_OPTIONS.map((option) => {
            const on = intents.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  patch({ intents: on ? intents.filter((v) => v !== option.value) : [...intents, option.value] })
                }
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors",
                  on ? "border-amber-500/40 bg-amber-500/5 text-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {on && <Check className="h-3 w-3" />}
                {option.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          The AI reads every reply. Opt-outs and unsubscribes never start outreach.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="trigger-reply-confidence">How sure the AI must be</Label>
        <Select
          value={String(rule.minConfidence ?? 0.6)}
          onValueChange={(value) => patch({ minConfidence: Number(value) })}
        >
          <SelectTrigger id="trigger-reply-confidence">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {REPLY_CONFIDENCE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={String(option.value)}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {options.isLoading ? (
        <Skeleton className="h-40" />
      ) : options.error ? (
        <div role="alert" className="rounded-lg border p-3 text-xs">
          Sequences and mailboxes could not be loaded.{" "}
          <Button variant="outline" size="sm" className="ml-2" onClick={() => void options.refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          {email && (
            <>
              <OptionPicker
                id="trigger-reply-sequences"
                label="From these sequences"
                hint="The email sequence they replied to."
                emptyLabel="Any sequence"
                options={options.data?.sequences ?? []}
                selected={rule.sequenceIds ?? []}
                onChange={(sequenceIds) => patch({ sequenceIds })}
              />
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <Label>Replying to email number</Label>
                  <span className="text-xs text-muted-foreground">
                    {steps.length ? [...steps].sort((a, b) => a - b).join(", ") : "Any email"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
                    const on = steps.includes(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={on}
                        aria-label={`Email ${n}`}
                        onClick={() => patch({ stepNumbers: on ? steps.filter((v) => v !== n) : [...steps, n] })}
                        className={cn(
                          "h-8 w-8 rounded-full border text-xs transition-colors",
                          on ? "border-amber-500/40 bg-amber-500/5 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
              <OptionPicker
                id="trigger-reply-mailboxes"
                label="Received by these senders"
                hint="The mailbox the reply landed in."
                emptyLabel="Any mailbox"
                options={options.data?.mailboxes ?? []}
                selected={rule.mailboxIds ?? []}
                onChange={(mailboxIds) => patch({ mailboxIds })}
              />
            </>
          )}
          {linkedin && (
            <OptionPicker
              id="trigger-reply-automations"
              label="From these LinkedIn automations"
              hint="The automation they were in when they replied on LinkedIn."
              emptyLabel="Any automation"
              options={options.data?.automations ?? []}
              selected={rule.sourceCampaignIds ?? []}
              onChange={(sourceCampaignIds) => patch({ sourceCampaignIds })}
            />
          )}
        </>
      )}

      <div className="space-y-3 rounded-lg border p-3">
        <div>
          <p className="text-sm font-medium">Skip people already being followed up</p>
          <p className="text-xs text-muted-foreground">
            People already in a reply follow-up automation are always skipped. Also skip when:
          </p>
        </div>
        {GUARDS.map((guard) => (
          <label key={guard.key} className="flex cursor-pointer items-start justify-between gap-3">
            <span>
              <span className="block text-sm">{guard.label}</span>
              <span className="text-xs text-muted-foreground">{guard.detail}</span>
            </span>
            <Switch
              checked={guards[guard.key] !== false}
              onCheckedChange={(checked) => patch({ guards: { ...guards, [guard.key]: checked } })}
            />
          </label>
        ))}
        <div className="flex items-center justify-between gap-3 border-t pt-3">
          <Label htmlFor="trigger-reply-cooldown" className="font-normal">
            Don't start again for the same person within
          </Label>
          <div className="flex items-center gap-2">
            <Input
              id="trigger-reply-cooldown"
              type="number"
              min={0}
              max={365}
              className="w-20"
              value={rule.cooldownDays ?? 30}
              onChange={(e) => patch({ cooldownDays: Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0))) })}
            />
            <span className="text-sm text-muted-foreground">days</span>
          </div>
        </div>
      </div>

      <div className="flex gap-2 rounded-lg bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
        <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Phone numbers in email signatures are saved to the contact automatically, so a Route by Channel step can
          text them on SMS or WhatsApp. Add a "Hand off to AI agent" step after the first message to let the agent
          carry the conversation. It sees the email thread.
        </span>
      </div>
    </div>
  );
}
