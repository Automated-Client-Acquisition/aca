import { Plus } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { SurfaceCard } from "@/components/surfaces";
import { Button } from "@/components/ui/button";

const assets = {
  brands: {
    title: "Add your first brand voice",
    description: "Save the tone and style you want to use in blueprints, autopilots, and AI-generated ideas.",
    action: "Add brand voice",
  },
  characters: {
    title: "Add a person for your visuals",
    description: "Save a reference for the face and voice you want to reuse in images and videos.",
    action: "Add person",
  },
  products: {
    title: "Add your first product",
    description: "Tell blueprints what you sell and why it matters so they can mention it when it's relevant.",
    action: "Add product",
  },
  icps: {
    title: "Define your first audience",
    description: "Describe who you write for, their pains, and their goals so content speaks to the right people.",
    action: "Add audience",
  },
  blocks: {
    title: "Save a hook or call to action",
    description: "Save an opener, angle, or call to action that your blueprints can reuse.",
    action: "Add hook or CTA",
  },
  strategies: {
    title: "Add your first strategy",
    description: "Save a strategy document for your playbooks and onboarding emails.",
    action: "Add strategy",
  },
  images: {
    title: "Add an image reference",
    description: "Upload an image or save one from Research so your blueprints can refer to it in future work.",
    action: "Add images",
  },
  knowledge: {
    title: "Upload your first document",
    description: "Add a document about your business so the AI can refer to it in ideas, email sequences, and drafted replies.",
    action: "Upload document",
  },
};

interface AssetActionProps {
  type: keyof typeof assets;
  onAdd: () => void;
}

export function AssetAddButton({ type, onAdd }: AssetActionProps) {
  return (
    <Button variant="outline" className="shrink-0" onClick={onAdd}>
      <Plus className="h-4 w-4" />
      {assets[type].action}
    </Button>
  );
}

export function AssetEmptyState({ type, onAdd }: AssetActionProps) {
  const { title, description } = assets[type];
  return (
    <SurfaceCard>
      <EmptyState
        concept="strategy"
        title={title}
        description={description}
        actions={<AssetAddButton type={type} onAdd={onAdd} />}
      />
    </SurfaceCard>
  );
}

export function AssetLoadError() {
  return (
    <SurfaceCard>
      <div role="alert">
        <EmptyState
          concept="strategy"
          size="compact"
          title="Couldn't load these assets"
          description="Reload the page to try again."
        />
      </div>
    </SurfaceCard>
  );
}
