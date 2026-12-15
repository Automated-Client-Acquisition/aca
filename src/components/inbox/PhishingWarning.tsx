import { useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { PhishingWarningData } from "@/lib/phishing-warning";
import { useDismissPhishingWarning } from "@/hooks/crm/usePhishingWarning";

const HEADLINE: Record<PhishingWarningData["kind"], string> = {
  hacked_mailbox: "Likely phishing from a hacked mailbox. Don't open links or attachments.",
  impersonation: "Likely phishing from a look-alike sender. Don't open links or attachments.",
  scam: "Likely a scam. Don't open links or attachments.",
};

interface PhishingBannerProps {
  warning: PhishingWarningData;
  conversationId: string;
  contactId?: string | null;
  className?: string;
}

export function PhishingBanner({ warning, conversationId, contactId, className }: PhishingBannerProps) {
  const lureHost = warning.lure_hosts?.[0];
  const [open, setOpen] = useState(false);
  const dismiss = useDismissPhishingWarning();

  const confirmDismiss = async (event: React.MouseEvent) => {
    // Keep the dialog open until the RPC answers.
    event.preventDefault();
    try {
      await dismiss.mutateAsync({ conversationId, contactId });
      setOpen(false);
      toast.success("Marked as not phishing");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't update this conversation");
    }
  };

  return (
    <div
      role="alert"
      className={cn(
        "mx-3 mt-3 flex flex-wrap items-start gap-x-2.5 gap-y-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-red-900 sm:mx-4",
        "dark:border-red-800 dark:bg-red-950/40 dark:text-red-200",
        className,
      )}
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-56 text-sm">
        <p className="font-semibold">{HEADLINE[warning.kind]}</p>
        <p className="mt-0.5 text-xs text-red-800/80 dark:text-red-300/80">
          Links in this conversation are disabled.
          {lureHost && (
            <>
              {" "}Lure link: <span className="break-all font-mono">{lureHost}</span>
            </>
          )}
        </p>
      </div>
      <AlertDialog open={open} onOpenChange={(next) => !dismiss.isPending && setOpen(next)}>
        <AlertDialogTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-7 shrink-0 border-red-300 bg-transparent px-2.5 text-xs text-red-800 hover:bg-red-100 dark:border-red-800 dark:text-red-200 dark:hover:bg-red-900/40"
          >
            Not phishing
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark this conversation as not phishing?</AlertDialogTitle>
            <AlertDialogDescription>
              The warning goes away and links in this conversation work again. The contact loses its
              hacked-mailbox or phishing tag, unless another message from them is still flagged. New
              suspicious mail from this sender will be flagged again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={dismiss.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "cta" })}
              disabled={dismiss.isPending}
              onClick={confirmDismiss}
            >
              {dismiss.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              Not phishing
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function PhishingBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 rounded-md bg-red-600/10 px-1.5 text-[11px] font-medium text-red-700",
        "dark:bg-red-500/15 dark:text-red-400",
        className,
      )}
      title="Likely phishing. Don't open links or attachments."
    >
      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
      Phishing
    </span>
  );
}
