import { useState, type ReactNode } from "react";
import { Check, Plus, Users, Zap } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Step2Leads } from "@/components/campaign-builder/Step2Leads";
import { StepTriggers } from "@/components/campaign-builder/StepTriggers";
import { CampaignExclusionsSection } from "@/components/campaign-builder/CampaignExclusionsSection";
import {
  activeInflowListIds,
  useEnrollmentInflows,
} from "@/hooks/useEnrollmentInflows";
import type { CampaignBuilderReturn } from "@/hooks/useCampaignBuilder";
import { cn } from "@/lib/utils";

type EntryMode = "triggers" | "lists";

interface StepEntryProps {
  builder: CampaignBuilderReturn;
  campaignId?: string;
  active: boolean;
}

/**
 * One place to answer "how do people get into this automation?".
 *
 * Triggers admit people one at a time as they act, so a trigger-driven
 * automation has no audience to configure. Lead lists are the other way in.
 * The user picks one; the other stays out of sight unless they already use
 * both or explicitly add it. Exclusions apply to every way in, so they always
 * show once a mode is chosen.
 */
export function StepEntry({ builder, campaignId, active }: StepEntryProps) {
  const { state, updateField, updateFields } = builder;
  const { data: inflows } = useEnrollmentInflows("linkedin_campaign", campaignId);
  const inflowCount = activeInflowListIds(inflows).size;

  const hasTriggers = state.entryTriggers.length > 0;
  const hasLists = state.leadListIds.length > 0 || inflowCount > 0;
  // What the user picked this session. Saved data always wins, so a campaign
  // that already uses both keeps showing both.
  const [chosen, setChosen] = useState<EntryMode | "both" | null>(null);
  const [pendingSwitch, setPendingSwitch] = useState<EntryMode | null>(null);

  const showTriggers = hasTriggers || chosen === "triggers" || chosen === "both";
  const showLists = hasLists || chosen === "lists" || chosen === "both";
  const usingBoth = showTriggers && showLists;

  const pick = (mode: EntryMode) => {
    const otherHasData =
      mode === "triggers" ? state.leadListIds.length > 0 : hasTriggers;
    if (otherHasData) {
      setPendingSwitch(mode);
      return;
    }
    setChosen(mode);
  };

  const confirmSwitch = () => {
    if (pendingSwitch === "triggers") {
      updateFields({ leadListIds: [], autoEnrollNewMembers: false });
    } else if (pendingSwitch === "lists") {
      updateField("entryTriggers", []);
    }
    setChosen(pendingSwitch);
    setPendingSwitch(null);
  };

  const listCount = state.leadListIds.length;
  const triggerCount = state.entryTriggers.length;

  return (
    <div className="space-y-6 pb-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">
          How do people get into this automation?
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Triggers add people the moment they act, so they don’t need a lead list.
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="How people enter"
        className="grid gap-3 sm:grid-cols-2"
      >
        <EntryChoice
          icon={<Zap className="h-4 w-4" />}
          title="When someone takes an action"
          description="A connection request, reply, post comment, keyword, buying signal or webhook. Each person joins as it happens."
          badge="No list needed"
          selected={showTriggers}
          onSelect={() => pick("triggers")}
        />
        <EntryChoice
          icon={<Users className="h-4 w-4" />}
          title="From a lead list"
          description="Enroll the people in a list or smart segment, plus new members as they’re added."
          selected={showLists}
          onSelect={() => pick("lists")}
        />
      </div>

      {!showTriggers && !showLists && (
        <p className="text-sm text-muted-foreground">
          Pick one to continue. You can combine both later.
        </p>
      )}

      {showTriggers && (
        <EntryPanel title={usingBoth ? "Triggers" : undefined}>
          <StepTriggers
            builder={builder}
            campaignId={campaignId}
            active={active}
            embedded
          />
          {!showLists && (
            <AddOtherLink onClick={() => setChosen("both")}>
              Also enroll people from a lead list
            </AddOtherLink>
          )}
        </EntryPanel>
      )}

      {showLists && (
        <EntryPanel title={usingBoth ? "Lead lists" : undefined}>
          <Step2Leads builder={builder} campaignId={campaignId} embedded />
          {!showTriggers && (
            <AddOtherLink onClick={() => setChosen("both")}>
              Also add a trigger
            </AddOtherLink>
          )}
        </EntryPanel>
      )}

      {(showTriggers || showLists) && <CampaignExclusionsSection builder={builder} />}

      <AlertDialog
        open={pendingSwitch !== null}
        onOpenChange={(open) => !open && setPendingSwitch(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingSwitch === "triggers"
                ? `Remove ${listCount} lead list${listCount === 1 ? "" : "s"}?`
                : `Remove ${triggerCount} trigger${triggerCount === 1 ? "" : "s"}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingSwitch === "triggers"
                ? "People will only enter when a trigger fires. Leads already enrolled stay in the automation."
                : "People will only enter from your lead lists. Leads already enrolled stay in the automation."}
              {" "}To keep both, cancel and use the “Also add” link instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={confirmSwitch}
            >
              Remove and switch
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EntryChoice({
  icon,
  title,
  description,
  badge,
  selected,
  onSelect,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  badge?: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        "relative flex items-start gap-3 rounded-xl border bg-card p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
        selected
          ? "border-amber-500 bg-amber-500/[0.04] ring-1 ring-amber-500/40"
          : "hover:border-amber-500/40 hover:bg-muted/40",
      )}
    >
      <span
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
          selected
            ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
            : "bg-background text-muted-foreground",
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{title}</span>
          {badge && (
            <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {badge}
            </span>
          )}
        </span>
        <span className="mt-1.5 block text-xs leading-relaxed text-muted-foreground">
          {description}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
          selected ? "border-amber-500 bg-amber-500 text-white" : "bg-background",
        )}
      >
        {selected && <Check className="h-3 w-3" />}
      </span>
    </button>
  );
}

function EntryPanel({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      {title && (
        <h3 className="border-b pb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h3>
      )}
      {children}
    </section>
  );
}

function AddOtherLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
      onClick={onClick}
    >
      <Plus className="mr-1.5 h-3.5 w-3.5" />
      {children}
    </Button>
  );
}
