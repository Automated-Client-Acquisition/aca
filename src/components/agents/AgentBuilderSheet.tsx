import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { AgentBuilderPanel } from "@/pages/agents/AgentBuilder";
import type { AiAgent } from "@/hooks/useAiAgents";

/**
 * The research-agent builder in a wide sheet, so a workflow step or a table column can create or
 * edit an agent without leaving the screen. `agentId` edits that agent; none builds a new one.
 * `onSaved` hands back the saved agent (pick it in the step or column).
 */
export function AgentBuilderSheet({ open, onOpenChange, agentId, initialRequest, onSaved, onCloseAutoFocus }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agentId?: string;
  initialRequest?: string;
  onSaved?: (agent: AiAgent, created: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" onCloseAutoFocus={onCloseAutoFocus} className="flex w-full flex-col gap-0 p-0 sm:max-w-[min(1100px,calc(100vw-48px))] [&>button.absolute]:hidden">
        <SheetTitle className="sr-only">{agentId ? "Edit research agent" : "New research agent"}</SheetTitle>
        <SheetDescription className="sr-only">Describe it, test it on real rows, then save. It's saved to Agents and picked here.</SheetDescription>
        {open && (
          <div className="min-h-0 flex-1">
            <AgentBuilderPanel
              agentId={agentId}
              initialRequest={initialRequest}
              onClose={() => onOpenChange(false)}
              onSaved={(a, created) => { onSaved?.(a, created); if (created) onOpenChange(false); }}
            />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
