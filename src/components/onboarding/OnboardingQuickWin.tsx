import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Lightbulb, Loader2, Check, Sparkles } from "lucide-react";
import { useIdeas } from "@/hooks/useIdeas";
import { cn } from "@/lib/utils";

interface OnboardingQuickWinProps {
  onNext: () => void;
  onBack: () => void;
}

const EXAMPLE_IDEAS = [
  "5 signs your ideal client is about to switch providers",
  "How we book 20 meetings a month without ads",
  "The cold email mistakes that kill reply rates",
  "Why referrals dry up (and what to do instead)",
  "The LinkedIn post that fills our calendar every time",
];

export function OnboardingQuickWin({ onNext, onBack }: OnboardingQuickWinProps) {
  const [idea, setIdea] = useState("");
  const [isCreated, setIsCreated] = useState(false);
  const { createIdea, isCreating } = useIdeas();

  const handleCreate = async () => {
    if (!idea.trim()) return;

    try {
      await createIdea({ title: idea.trim() });
      setIsCreated(true);
      // Auto-advance after a brief celebration
      setTimeout(() => {
        onNext();
      }, 1500);
    } catch (error) {
      // Error handled by hook
    }
  };

  const handleUseExample = (example: string) => {
    setIdea(example);
  };

  return (
    <div className="w-full space-y-6">
        {/* Header */}
        <div className="text-center space-y-3">
          <div className="flex justify-center">
            <div className="gs-echo">
              <span className="gs-echo__pill">
                <span className="gs-echo__dot" aria-hidden="true" />
                Step 3 · Optional first topic
              </span>
            </div>
          </div>
          <div className="space-y-1.5">
            <h2 className="gs-h1" style={{ fontSize: "clamp(26px, 3vw, 34px)" }}>
              Drop your <em>first content idea.</em>
            </h2>
            <p className="text-sm text-muted-foreground max-w-lg mx-auto">
              Content attracts warm inbound buyers. Add one topic for your content queue, or jump straight into your workspace.
            </p>
          </div>
        </div>

        {/* Success State */}
        {isCreated ? (
          <Card className="p-8 text-center space-y-4 border-green-500/50 bg-green-500/5">
            <div className="flex justify-center">
              <div className="p-3 rounded-full bg-green-500/10">
                <Check className="h-8 w-8 text-green-500" />
              </div>
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-semibold">Idea Created!</h3>
              <p className="text-muted-foreground">
                Taking you to your dashboard...
              </p>
            </div>
            <div className="flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          </Card>
        ) : (
          <>
            {/* Input */}
            <Card className="p-6 space-y-4">
              <Textarea
                placeholder="e.g., How we consolidated 5 outbound tools into one $67/mo workflow..."
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                className="min-h-[100px] resize-none text-lg"
                autoFocus
              />
              <button
                type="button"
                className="gs-btn gs-btn--primary"
                style={{ width: "100%" }}
                onClick={handleCreate}
                disabled={!idea.trim() || isCreating}
              >
                {isCreating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Save idea &amp; open workspace
                  </>
                )}
              </button>
            </Card>

            {/* Examples */}
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground text-center">
                Or click an example to use it:
              </p>
              <div className="flex flex-wrap gap-2 justify-center">
                {EXAMPLE_IDEAS.map((example, index) => (
                  <button
                    key={index}
                    onClick={() => handleUseExample(example)}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-sm border transition-all",
                      "hover:border-primary hover:bg-accent",
                      idea === example && "border-primary bg-accent"
                    )}
                  >
                    {example.length > 40
                      ? example.substring(0, 40) + "..."
                      : example}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Navigation */}
        {!isCreated && (
          <div className="flex justify-between pt-2">
            <button type="button" className="gs-btn gs-btn--outline gs-btn--sm" onClick={onBack}>
              Back
            </button>
            <button type="button" className="gs-btn gs-btn--outline gs-btn--sm" onClick={onNext}>
              Skip &amp; open workspace
            </button>
          </div>
        )}
    </div>
  );
}
