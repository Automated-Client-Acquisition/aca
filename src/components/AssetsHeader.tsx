import { Sparkles, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { useFeatureAccess, UPGRADE_URL } from "@/hooks/useFeatureAccess";

interface AssetsHeaderProps {
  onStarterPackClick?: () => void;
}

export function AssetsHeader({ onStarterPackClick }: AssetsHeaderProps) {
  const { hasFeature, showUpgradePrompts } = useFeatureAccess();
  const canUseStarterPacks = hasFeature("starter_packs");
  // Only show upgrade prompts for non-client organizations
  const showLockedState = !canUseStarterPacks && showUpgradePrompts;

  return (
    <PageHeader
      concept="strategy"
      title="Brand kit"
      description="Who you are, who you write for and what you sell. Set it once; everything you make writes with it."
      className="mb-5"
      // Starter pack: enabled if has access, locked with upgrade for non-clients, hidden for clients without access
      actions={onStarterPackClick && (canUseStarterPacks || showLockedState) ? (
        <Button
          variant="outline"
          onClick={canUseStarterPacks ? onStarterPackClick : () => window.open(UPGRADE_URL, "_blank")}
          className={`shrink-0 ${canUseStarterPacks ? "border-primary/30 hover:bg-primary/10" : "border-cta/30 hover:bg-cta/10"}`}
        >
          {canUseStarterPacks ? (
            <Sparkles className="w-4 h-4 mr-2 text-primary" />
          ) : (
            <Lock className="w-4 h-4 mr-2 text-cta" />
          )}
          Starter pack
          {showLockedState && (
            <Badge variant="outline" className="ml-2 text-xs py-0 px-1.5 border-cta/50 text-cta bg-cta/10">
              Pro
            </Badge>
          )}
        </Button>
      ) : undefined}
    />
  );
}
