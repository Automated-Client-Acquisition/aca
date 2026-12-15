import { LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openCedricFeedbackWidget } from "@/components/CedricFeedbackWidget";

export function FeedbackPopover() {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="gap-2"
      onClick={() => openCedricFeedbackWidget("question")}
    >
      <LifeBuoy className="w-4 h-4" />
      Support
    </Button>
  );
}
