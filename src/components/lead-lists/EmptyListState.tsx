import { useNavigate } from "react-router-dom";
import {
  Search,
  Calendar,
  ThumbsUp,
  FileSpreadsheet,
  Plus,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";

interface ImportOption {
  id: string;
  title: string;
  description: string;
  icon: React.ElementType;
}

const importOptions: ImportOption[] = [
  {
    id: "linkedin_search",
    title: "LinkedIn Search",
    description: "Import from LinkedIn search results",
    icon: Search,
  },
  {
    id: "post_reactors",
    title: "Post Reactors",
    description: "Import people who reacted to a post",
    icon: ThumbsUp,
  },
  {
    id: "event_attendees",
    title: "Event Attendees",
    description: "Import attendees from an event",
    icon: Calendar,
  },
  {
    id: "csv",
    title: "Import CSV",
    description: "Upload contacts from a CSV file",
    icon: FileSpreadsheet,
  },
  {
    id: "manual",
    title: "Add Manually",
    description: "Create a single lead by hand",
    icon: UserPlus,
  },
];

interface EmptyListStateProps {
  listId: string;
  listName: string;
}

export function EmptyListState({ listId, listName }: EmptyListStateProps) {
  const navigate = useNavigate();

  const handleImport = (sourceType: string) => {
    // Navigate to import page with list pre-selected
    navigate(`/leads/import?listId=${listId}&source=${sourceType}`);
  };

  return (
    <div className="pb-12">
      <EmptyState
        concept="leadLists"
        className="pb-10"
        title="Build your list"
        description={`Start adding people to "${listName}" by importing from LinkedIn or uploading a CSV file.`}
        actions={
          <Button variant="cta" size="lg" onClick={() => navigate(`/leads/import?listId=${listId}`)}>
            <Plus className="h-4 w-4 mr-2" />
            Add People to List
          </Button>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 max-w-5xl mx-auto">
        {importOptions.map((option) => {
          const Icon = option.icon;
          return (
            <SurfaceCard
              key={option.id}
              interactive
              role="button"
              tabIndex={0}
              className="p-4 text-center"
              onClick={() => handleImport(option.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleImport(option.id); } }}
            >
              <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-xl bg-muted text-foreground/70 ring-1 ring-inset ring-border/60">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-medium">{option.title}</h3>
              <p className="mt-1 text-xs text-muted-foreground">{option.description}</p>
            </SurfaceCard>
          );
        })}
      </div>
    </div>
  );
}
