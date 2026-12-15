import { useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";
import { formatScheduledFor, toLocalInputValue } from "@/lib/scheduled-reply-format";
import { Clock, X, CalendarClock, MessageSquareReply, AlertTriangle, Loader2, CornerDownLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  useConversationScheduledReplies,
  useCancelQueueItem,
  useRescheduleQueueItem,
  type ScheduledReply,
} from "@/hooks/crm/useMessageQueue";

function preview(item: ScheduledReply): string {
  const text = (item.content || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text) return text;
  const count = Array.isArray(item.attachments) ? item.attachments.length : 0;
  return count ? `${count} attachment${count > 1 ? "s" : ""}` : "(empty)";
}

/**
 * Scheduled replies for the open conversation, shown at the top of the composer:
 * pending ones with Change time / Cancel, plus a 24h note when one was skipped
 * because the contact replied, or failed.
 */
export function ScheduledRepliesStrip({ conversationId }: { conversationId: string }) {
  const { data: items = [] } = useConversationScheduledReplies(conversationId);
  if (items.length === 0) return null;

  return (
    <div className="shrink-0 border-b bg-muted/40">
      {items.map((item) => (
        <ScheduledReplyRow key={item.id} item={item} />
      ))}
    </div>
  );
}

function ScheduledReplyRow({ item }: { item: ScheduledReply }) {
  const cancel = useCancelQueueItem();
  const reschedule = useRescheduleQueueItem();
  const [timeOpen, setTimeOpen] = useState(false);
  const [newTime, setNewTime] = useState(() => toLocalInputValue(new Date(item.scheduled_for)));

  const isPending = item.status === "pending" || item.status === "rate_limited";
  const isSending = item.status === "processing";
  const repliedFirst = item.status === "cancelled" && item.cancelled_reason === "contact_replied";
  const failed = item.status === "failed";

  const newTimeDate = newTime ? new Date(newTime) : null;
  const newTimeValid = !!newTimeDate && !Number.isNaN(newTimeDate.getTime()) && newTimeDate.getTime() > Date.now() + 60_000;

  return (
    <div className="flex min-w-0 items-center gap-2 px-3 py-1.5 text-xs">
      {repliedFirst ? (
        <MessageSquareReply className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : failed ? (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-destructive" />
      ) : isSending ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />
      ) : (
        <CalendarClock className="h-3.5 w-3.5 shrink-0 text-primary" />
      )}

      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1">
          <span className={cn("shrink-0 whitespace-nowrap font-medium", failed && "text-destructive")}>
            {repliedFirst
              ? "Not sent: they replied first"
              : failed
                ? "Scheduled send failed"
                : isSending
                  ? "Sending now"
                  : `Sends ${formatScheduledFor(item.scheduled_for)}`}
          </span>
          {isPending && item.cancel_on_reply && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex shrink-0 items-center text-muted-foreground" aria-label="Cancels if they reply">
                  <CornerDownLeft className="h-3 w-3" />
                </span>
              </TooltipTrigger>
              <TooltipContent>Won't send if they reply first</TooltipContent>
            </Tooltip>
          )}
          <span className="min-w-0 truncate text-muted-foreground" title={preview(item)}>· {preview(item)}</span>
        </p>
        {failed && item.error_message && (
          <p className="truncate text-[11px] text-muted-foreground">{item.error_message}</p>
        )}
      </div>

      {isPending && (
        <>
          <Popover open={timeOpen} onOpenChange={(open) => {
            setTimeOpen(open);
            if (open) setNewTime(toLocalInputValue(new Date(item.scheduled_for)));
          }}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-6 shrink-0 px-2 text-xs"
                title={`Sends in ${formatDistanceToNowStrict(new Date(item.scheduled_for))}`}
              >
                <Clock className="mr-1 h-3 w-3" />
                Change time
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 p-3">
              <label htmlFor={`reschedule-${item.id}`} className="mb-1 block text-xs text-muted-foreground">
                Send at
              </label>
              <input
                id={`reschedule-${item.id}`}
                type="datetime-local"
                className="w-full rounded border bg-background px-2 py-1.5 text-sm"
                min={toLocalInputValue(new Date())}
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
              />
              <Button
                variant="cta"
                size="sm"
                className="mt-2 w-full"
                disabled={!newTimeValid || reschedule.isPending}
                onClick={() => {
                  if (!newTimeDate) return;
                  reschedule.mutate(
                    { itemId: item.id, scheduledFor: newTimeDate.toISOString() },
                    { onSuccess: () => setTimeOpen(false) },
                  );
                }}
              >
                {reschedule.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Reschedule
              </Button>
            </PopoverContent>
          </Popover>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 shrink-0 px-2 text-xs text-muted-foreground hover:text-destructive"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(item.id)}
            aria-label="Cancel scheduled message"
          >
            <X className="mr-1 h-3 w-3" />
            Cancel
          </Button>
        </>
      )}
    </div>
  );
}
