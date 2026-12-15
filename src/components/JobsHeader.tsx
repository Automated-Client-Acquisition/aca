import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";

interface JobsHeaderProps {
  onAddClick: () => void;
  hideAdd?: boolean;
}

export function JobsHeader({ onAddClick, hideAdd }: JobsHeaderProps) {
  return (
    <PageHeader
      concept="calendar"
      title="Runs"
      description="See created content and publishing results."
      actions={!hideAdd ? <Button variant="outline" onClick={onAddClick}><Plus className="mr-2 h-4 w-4" />New run</Button> : undefined}
    />
  );
}
