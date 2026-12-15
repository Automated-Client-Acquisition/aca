import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";
import { Button } from "@/components/ui/button";

const states = {
  creators: {
    title: "Follow your first creator",
    description: "Add a creator to collect their posts and save the ones that inspire your own content.",
    action: "Follow a creator",
  },
  search: {
    title: "Track your first search",
    description: "Add a keyword to collect posts about a topic your audience cares about.",
    action: "Add a search",
  },
  scraped: {
    title: "Collect your first research post",
    description: "Import a post by URL, or follow creators and save searches to collect more posts.",
    action: "Import a post",
  },
};

export function IdeasEmptyState({ type, onAdd }: { type: keyof typeof states; onAdd?: () => void }) {
  const { title, description, action } = states[type];

  return (
    <SurfaceCard>
      <EmptyState
        concept="strategy"
        title={title}
        description={description}
        actions={onAdd && <Button variant="outline" onClick={onAdd}>{action}</Button>}
      />
    </SurfaceCard>
  );
}

export function IdeasLoadError({ type, onRetry }: { type: "creators" | "search"; onRetry: () => void }) {
  return (
    <SurfaceCard>
      <div role="alert">
        <EmptyState
          concept="strategy"
          size="compact"
          title={type === "creators" ? "Couldn't load creators" : "Couldn't load searches"}
          actions={<Button variant="outline" size="sm" onClick={onRetry}>Try again</Button>}
        />
      </div>
    </SurfaceCard>
  );
}
