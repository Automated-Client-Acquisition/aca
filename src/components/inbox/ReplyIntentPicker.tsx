import { ChevronDown, Loader2 } from "lucide-react";
import { IntentBadge } from "@/components/inbox/IntentBadge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSetConversationIntent } from "@/hooks/crm/useConversations";
import { LEAD_INTENT_LABELS, type LeadIntent } from "@/types/classification";

const replyIntents = ["interested", "neutral", "not_interested"] as const;

export function ReplyIntentPicker({ conversationId, intent }: {
  conversationId: string;
  intent: string | null;
}) {
  const updateIntent = useSetConversationIntent();
  const label = intent ? LEAD_INTENT_LABELS[intent as LeadIntent] : undefined;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={label ? `Change reply intent from ${label}` : "Set reply intent"}
          className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded px-0.5 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          disabled={updateIntent.isPending}
        >
          {label ? <IntentBadge intent={intent!} /> : <span className="px-1 text-[10px]">Set reply intent</span>}
          {updateIntent.isPending ? (
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>Reply intent</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={intent ?? undefined}>
          {replyIntents.map((option) => (
            <DropdownMenuRadioItem
              key={option}
              value={option}
              onSelect={() => {
                if (option !== intent) updateIntent.mutate({ id: conversationId, intent: option });
              }}
            >
              {LEAD_INTENT_LABELS[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
