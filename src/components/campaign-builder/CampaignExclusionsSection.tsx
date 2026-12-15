import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertCircle, Plus, X } from "lucide-react";
import { CampaignSetupSection } from "@/components/campaign-builder/CampaignSetupSection";
import { useLeadLists } from "@/hooks/useLeadLists";
import type { CampaignBuilderReturn } from "@/hooks/useCampaignBuilder";

/**
 * Exclusion lists + duplicate protection. Shared by every way into a campaign:
 * list enrollment and trigger admission both check these (see
 * campaign_entry_triggers / campaign_list_entry_trigger migrations).
 */
export function CampaignExclusionsSection({ builder }: { builder: CampaignBuilderReturn }) {
  const { state, updateField, validation } = builder;
  const { leadLists } = useLeadLists();
  const warnings = validation.steps.leads.warnings;
  // A list can't be both a source and an exclusion.
  const availableExclusionLists = leadLists.filter(
    (l) => !state.leadListIds.includes(l.id),
  );
  const addExclusionList = (listId: string) => {
    if (!state.exclusionListIds.includes(listId)) {
      updateField("exclusionListIds", [...state.exclusionListIds, listId]);
    }
  };
  const removeExclusionList = (listId: string) => {
    updateField(
      "exclusionListIds",
      state.exclusionListIds.filter((id) => id !== listId),
    );
  };

  return (
    <CampaignSetupSection
      title="Exclusions & duplicate protection"
      description="Keep opted-out contacts and existing outreach out of this campaign."
    >
      <Label>
        Exclusion lists{" "}
        <span className="font-normal text-muted-foreground">(optional)</span>
      </Label>
      <p className="text-xs text-muted-foreground">
        Members of these lists never enter this campaign.
      </p>

      {/* Selected exclusion lists */}
      {state.exclusionListIds.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {state.exclusionListIds.map((listId) => {
            const list = leadLists.find((l) => l.id === listId);
            return (
              <Badge
                key={listId}
                variant="secondary"
                className="flex items-center gap-1"
              >
                {list?.name || "Unavailable list"}
                <button
                  type="button"
                  onClick={() => removeExclusionList(listId)}
                  aria-label={`Remove ${list?.name || "unavailable list"} from exclusions`}
                  className="ml-1 hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            );
          })}
        </div>
      )}

      {/* Add exclusion list dropdown */}
      {availableExclusionLists.length > 0 && (
        <Select value="" onValueChange={addExclusionList}>
          <SelectTrigger className="w-full" aria-label="Add exclusion list">
            <SelectValue placeholder="Add exclusion list..." />
          </SelectTrigger>
          <SelectContent>
            {availableExclusionLists
              .filter((l) => !state.exclusionListIds.includes(l.id))
              .map((list) => (
                <SelectItem key={list.id} value={list.id}>
                  <div className="flex items-center gap-2">
                    <Plus className="h-4 w-4" />
                    <span>{list.name}</span>
                    <Badge variant="secondary" className="ml-auto">
                      {list.lead_count}
                    </Badge>
                  </div>
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      )}
      <div className="space-y-4 border-t pt-4">
        <div className="flex items-start space-x-3">
          <Checkbox
            id="exclude-other-campaigns"
            checked={state.excludeOtherCampaigns}
            onCheckedChange={(checked) =>
              updateField("excludeOtherCampaigns", checked === true)
            }
          />
          <div className="grid gap-1.5 leading-none">
            <label
              htmlFor="exclude-other-campaigns"
              className="text-sm font-medium cursor-pointer"
            >
              Exclude leads from other campaigns
            </label>
            <p className="text-xs text-muted-foreground">
              Don't contact leads that are already in another active campaign
            </p>
          </div>
        </div>

        <div className="flex items-start space-x-3">
          <Checkbox
            id="exclude-same-sender"
            checked={state.excludeSameSender}
            onCheckedChange={(checked) =>
              updateField("excludeSameSender", checked === true)
            }
          />
          <div className="grid gap-1.5 leading-none">
            <label
              htmlFor="exclude-same-sender"
              className="text-sm font-medium cursor-pointer"
            >
              Exclude leads contacted by the same sender
            </label>
            <p className="text-xs text-muted-foreground">
              Don't use a sender account that has already contacted a lead
            </p>
          </div>
        </div>

        {warnings.map((warning, i) => (
          <p
            key={i}
            className="text-sm text-amber-700 dark:text-amber-400 flex items-center gap-1"
          >
            <AlertCircle className="h-4 w-4" />
            {warning}
          </p>
        ))}
      </div>
    </CampaignSetupSection>
  );
}
