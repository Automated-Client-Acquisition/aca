import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useLibraryIcps,
  DM_FILTER_SENIORITY_OPTIONS,
  DM_FILTER_FUNCTION_OPTIONS,
  type DmFilter,
} from "@/hooks/useDiscovery";
import { useScrapeAndCreateIcp } from "@/hooks/useICPs";
import { MATCH_QUALITY, type MatchQuality } from "@/lib/icp-match-quality";

/**
 * The "who" half of targeting, shared by signals and list-building jobs:
 * the library ICP companies are scored against, the score threshold, and
 * which decision-makers to pull at each matching company.
 */
export function IcpTargetingFields({
  context,
  icpId,
  onIcpChange,
  matchQuality,
  onMatchQualityChange,
  dmFilter,
  onDmFilterChange,
}: {
  context: "signal" | "job";
  icpId: string | null;
  onIcpChange: (id: string) => void;
  matchQuality: MatchQuality;
  onMatchQualityChange: (q: MatchQuality) => void;
  dmFilter: DmFilter;
  onDmFilterChange: (next: DmFilter) => void;
}) {
  const icpsQuery = useLibraryIcps();
  const icps = icpsQuery.data ?? [];
  const selectedIcp = icps.find((i) => i.id === icpId) ?? null;
  const scrapeIcp = useScrapeAndCreateIcp();
  const [icpWebsiteUrl, setIcpWebsiteUrl] = useState("");
  const [icpLinkedinUrl, setIcpLinkedinUrl] = useState("");
  const [icpScrapeMessage, setIcpScrapeMessage] = useState("");
  const [showAllSeniority, setShowAllSeniority] = useState(false);
  const [showAllFunctions, setShowAllFunctions] = useState(false);

  const patchDm = (patch: Partial<DmFilter>) => onDmFilterChange({ ...dmFilter, ...patch });
  const toggleIn = (list: string[], id: string) =>
    list.includes(id) ? list.filter((s) => s !== id) : [...list, id];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label>Target audience (ICP)</Label>
        {icpsQuery.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : icps.length === 0 ? (
          // No ICPs yet: generate one from a website + an example buyer, and
          // auto-select it so the user can continue without an extra click.
          <div className="space-y-3 p-4 rounded-md border border-dashed bg-muted/20">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-primary/15 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Generate your first ICP from two URLs</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  Paste your website (what you sell) and one LinkedIn profile that
                  represents your ideal buyer. AI will draft the ICP — you can refine
                  later in <Link to="/strategy/brand-kit?tab=icps" className="underline">Assets &gt; Target Audiences</Link>.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Input
                placeholder="https://yourcompany.com"
                value={icpWebsiteUrl}
                onChange={(e) => setIcpWebsiteUrl(e.target.value)}
                disabled={scrapeIcp.isPending}
                className="h-9"
              />
              <Input
                placeholder="https://www.linkedin.com/in/an-ideal-customer/"
                value={icpLinkedinUrl}
                onChange={(e) => setIcpLinkedinUrl(e.target.value)}
                disabled={scrapeIcp.isPending}
                className="h-9"
              />
            </div>

            {scrapeIcp.isPending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{icpScrapeMessage || "Working on it…"}</span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <Button
                variant="cta"
                size="sm"
                disabled={scrapeIcp.isPending || !icpWebsiteUrl.trim() || !icpLinkedinUrl.trim()}
                onClick={() => {
                  scrapeIcp.mutate(
                    {
                      websiteUrl: icpWebsiteUrl.trim(),
                      linkedinProfileUrl: icpLinkedinUrl.trim(),
                      onProgress: (_status, message) => setIcpScrapeMessage(message),
                    },
                    {
                      onSuccess: (created) => {
                        onIcpChange(created.id);
                        setIcpScrapeMessage("");
                      },
                      onError: () => setIcpScrapeMessage(""),
                    },
                  );
                }}
              >
                {scrapeIcp.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Generating…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Generate my ICP
                  </>
                )}
              </Button>
              <Button variant="outline" size="sm" asChild disabled={scrapeIcp.isPending}>
                <Link to="/strategy/brand-kit?tab=icps">Or build manually</Link>
              </Button>
            </div>

            <p className="text-[11px] text-muted-foreground">
              Takes ~30 seconds. We read both pages, then synthesise the audience profile —
              pain points, desired outcomes, language style, target seniorities.
            </p>
          </div>
        ) : (
          <Select value={icpId ?? ""} onValueChange={onIcpChange}>
            <SelectTrigger>
              <SelectValue placeholder="Choose an ICP" />
            </SelectTrigger>
            <SelectContent>
              {icps.map((i) => (
                <SelectItem key={i.id} value={i.id}>
                  {i.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {selectedIcp && (
          <Card className="bg-muted/30 border-dashed">
            <CardContent className="py-3 space-y-2">
              {selectedIcp.summary && <p className="text-sm leading-relaxed">{selectedIcp.summary}</p>}
              {selectedIcp.tags && selectedIcp.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedIcp.tags.slice(0, 8).map((t) => (
                    <Badge key={t} variant="secondary" className="text-[10px] font-normal">
                      {t}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <div className="space-y-2">
        <Label>Match quality</Label>
        <RadioGroup
          value={matchQuality}
          onValueChange={(v) => onMatchQualityChange(v as MatchQuality)}
          className="space-y-2"
        >
          {(Object.keys(MATCH_QUALITY) as MatchQuality[]).map((k) => (
            <Card
              key={k}
              className={`cursor-pointer transition ${matchQuality === k ? "border-primary" : ""}`}
              onClick={() => onMatchQualityChange(k)}
            >
              <CardContent className="py-3 flex items-start gap-3">
                <RadioGroupItem value={k} id={`q-${context}-${k}`} className="mt-1" />
                <div className="flex-1">
                  <Label htmlFor={`q-${context}-${k}`} className="font-medium cursor-pointer">
                    {MATCH_QUALITY[k].label}
                    {k === "strong" && (
                      <Badge variant="outline" className="ml-2 text-xs">
                        Recommended
                      </Badge>
                    )}
                  </Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {context === "signal" ? MATCH_QUALITY[k].signalDescription : MATCH_QUALITY[k].jobDescription}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </RadioGroup>
      </div>

      <div className="space-y-3 pt-2 border-t">
        <div>
          <Label>Decision-makers to find at each matched company</Label>
          <p className="text-xs text-muted-foreground mt-1">
            When a company matches, we scrape LinkedIn for the people you'd actually
            message. Defaults aim at senior decision-makers.
          </p>
        </div>

        <div>
          <Label className="text-xs">Seniority</Label>
          <div className="flex flex-wrap gap-2 mt-1">
            {DM_FILTER_SENIORITY_OPTIONS
              .filter((_opt, idx) => showAllSeniority || idx < 4)
              .map((opt) => {
                const active = dmFilter.seniorityLevelIds.includes(opt.id);
                return (
                  <Badge
                    key={opt.id}
                    variant={active ? "default" : "outline"}
                    className="cursor-pointer"
                    onClick={() => patchDm({ seniorityLevelIds: toggleIn(dmFilter.seniorityLevelIds, opt.id) })}
                  >
                    {opt.label}
                  </Badge>
                );
              })}
            <Badge
              variant="outline"
              className="cursor-pointer text-muted-foreground border-dashed"
              onClick={() => setShowAllSeniority((v) => !v)}
            >
              {showAllSeniority ? "Hide ICs" : "+ Show ICs"}
            </Badge>
          </div>
        </div>

        <div>
          <Label className="text-xs">Function (leave empty for all)</Label>
          <div className="flex flex-wrap gap-2 mt-1">
            {DM_FILTER_FUNCTION_OPTIONS
              .filter((opt) => showAllFunctions || opt.common)
              .map((opt) => {
                const active = dmFilter.functionIds.includes(opt.id);
                return (
                  <Badge
                    key={opt.id}
                    variant={active ? "default" : "outline"}
                    className="cursor-pointer"
                    onClick={() => patchDm({ functionIds: toggleIn(dmFilter.functionIds, opt.id) })}
                  >
                    {opt.label}
                  </Badge>
                );
              })}
            <Badge
              variant="outline"
              className="cursor-pointer text-muted-foreground border-dashed"
              onClick={() => setShowAllFunctions((v) => !v)}
            >
              {showAllFunctions ? "Hide" : "+ More"}
            </Badge>
          </div>
        </div>

        <div>
          <Label className="text-xs">Job titles (optional, fuzzy match — comma-separated)</Label>
          <Input
            className="h-8"
            placeholder='e.g. "Head of Sales", "VP Marketing"'
            value={dmFilter.jobTitles.join(", ")}
            onChange={(e) =>
              patchDm({
                jobTitles: e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Use sparingly — narrows the search. Empty = match any title at the chosen seniority.
          </p>
        </div>

        <div>
          <Label className="text-xs">
            Max decision-makers per company: <strong>{dmFilter.maxItemsPerCompany}</strong>
          </Label>
          <Slider
            value={[dmFilter.maxItemsPerCompany]}
            onValueChange={([v]) => patchDm({ maxItemsPerCompany: v })}
            min={1}
            max={context === "job" ? 5 : 25}
            step={1}
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Each result costs ~$0.012 in Full+email mode. 5 DMs ≈ $0.06 per company.
          </p>
        </div>
      </div>
    </div>
  );
}
