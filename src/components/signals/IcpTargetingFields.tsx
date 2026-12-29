import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, List, Loader2, PenLine, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import { useCreatePlainTextIcp, useScrapeAndCreateIcp, type ICP } from "@/hooks/useICPs";
import { MATCH_QUALITY, type MatchQuality } from "@/lib/icp-match-quality";

type AudienceMode = "describe" | "ai" | "saved";

const SENIORITY_TO_DM_ID: Record<string, string> = {
  owner: "320",
  founder: "320",
  partner: "320",
  c_suite: "310",
  vp: "300",
  head: "220",
  director: "220",
  manager: "210",
  senior: "120",
  entry: "110",
};

const DEPARTMENT_TO_DM_ID: Record<string, string> = {
  sales: "25",
  marketing: "15",
  engineering: "8",
  operations: "21",
  finance: "10",
  hr: "12",
  product: "19",
  legal: "14",
};

function dmPatchFromIcp(icp: ICP): Partial<DmFilter> | null {
  const seniorities = Array.from(
    new Set(
      (icp.target_seniorities ?? [])
        .map((s) => SENIORITY_TO_DM_ID[s.toLowerCase()])
        .filter((v): v is string => !!v),
    ),
  );
  const functions = Array.from(
    new Set(
      (icp.target_departments ?? [])
        .map((d) => DEPARTMENT_TO_DM_ID[d.toLowerCase()])
        .filter((v): v is string => !!v),
    ),
  );
  if (seniorities.length === 0 && functions.length === 0) return null;
  const patch: Partial<DmFilter> = {};
  if (seniorities.length > 0) patch.seniorityLevelIds = seniorities;
  if (functions.length > 0) patch.functionIds = functions;
  return patch;
}

/**
 * The "who" half of targeting, shared by signals and list-building jobs:
 * plain-English audience description, AI-generated ICP, or a saved library ICP,
 * plus the score threshold and which decision-makers to pull at each matching company.
 */
export function IcpTargetingFields({
  context,
  icpId,
  onIcpChange,
  plainText,
  onPlainTextChange,
  matchQuality,
  onMatchQualityChange,
  dmFilter,
  onDmFilterChange,
  showDmFilter = true,
}: {
  context: "signal" | "job";
  icpId: string | null;
  onIcpChange: (id: string | null) => void;
  /** Optional controlled plain-English audience text (used by SignalSetup so Next works immediately). */
  plainText?: string;
  onPlainTextChange?: (text: string) => void;
  matchQuality: MatchQuality;
  onMatchQualityChange: (q: MatchQuality) => void;
  dmFilter: DmFilter;
  onDmFilterChange: (next: DmFilter) => void;
  /** Set false for people-first LinkedIn signals where company DM scraping does not apply. */
  showDmFilter?: boolean;
}) {
  const icpsQuery = useLibraryIcps();
  const icps = icpsQuery.data ?? [];
  const selectedIcp = icps.find((i) => i.id === icpId) ?? null;
  const scrapeIcp = useScrapeAndCreateIcp();
  const createPlainIcp = useCreatePlainTextIcp();

  const [mode, setMode] = useState<AudienceMode>(icpId ? "saved" : "describe");
  const [localPlainText, setLocalPlainText] = useState("");
  const [aiBrief, setAiBrief] = useState("");
  const [icpWebsiteUrl, setIcpWebsiteUrl] = useState("");
  const [icpLinkedinUrl, setIcpLinkedinUrl] = useState("");
  const [icpScrapeMessage, setIcpScrapeMessage] = useState("");
  const [showAllSeniority, setShowAllSeniority] = useState(false);
  const [showAllFunctions, setShowAllFunctions] = useState(false);

  const isControlledPlainText = typeof onPlainTextChange === "function";
  const currentPlainText = isControlledPlainText ? (plainText ?? "") : localPlainText;
  const setPlainText = (val: string) => {
    if (isControlledPlainText) {
      onPlainTextChange(val);
    } else {
      setLocalPlainText(val);
    }
  };

  // If edit mode hydrates an existing icpId after mount, switch to Saved ICPs so it is visible.
  useEffect(() => {
    if (icpId && mode === "describe" && !currentPlainText.trim()) {
      setMode("saved");
    }
  }, [icpId, mode, currentPlainText]);

  const patchDm = (patch: Partial<DmFilter>) => onDmFilterChange({ ...dmFilter, ...patch });
  const toggleIn = (list: string[], id: string) =>
    list.includes(id) ? list.filter((s) => s !== id) : [...list, id];

  const handleModeSwitch = (next: AudienceMode) => {
    setMode(next);
    if (next === "describe" && isControlledPlainText && icpId) {
      onIcpChange(null);
    }
  };

  const applyGeneratedIcp = (created: ICP) => {
    onIcpChange(created.id);
    const dmPatch = dmPatchFromIcp(created);
    if (dmPatch) patchDm(dmPatch);
    setIcpScrapeMessage("");
    setMode("saved");
  };

  const runAiGenerate = (opts: { description?: string; websiteUrl?: string; linkedinProfileUrl?: string }) => {
    scrapeIcp.mutate(
      {
        description: opts.description?.trim() || undefined,
        websiteUrl: opts.websiteUrl?.trim() || undefined,
        linkedinProfileUrl: opts.linkedinProfileUrl?.trim() || undefined,
        onProgress: (_status, message) => setIcpScrapeMessage(message),
      },
      {
        onSuccess: applyGeneratedIcp,
        onError: () => setIcpScrapeMessage(""),
      },
    );
  };

  const isBusy = scrapeIcp.isPending || createPlainIcp.isPending;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label>Target audience (ICP)</Label>
          <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleModeSwitch("describe")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                mode === "describe"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              Plain English
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleModeSwitch("ai")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                mode === "ai"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Generate with AI
            </button>
            {icps.length > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleModeSwitch("saved")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  mode === "saved"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Saved ({icps.length})
              </button>
            )}
          </div>
        </div>

        {/* Mode 1: Plain English */}
        {mode === "describe" && (
          <div className="space-y-2.5">
            <Textarea
              rows={3}
              disabled={isBusy}
              placeholder="e.g. Series A–B B2B SaaS companies in the US or Europe (20–200 employees), targeting Founders or VP of Sales who are scaling outbound."
              value={currentPlainText}
              onChange={(e) => setPlainText(e.target.value)}
            />

            {scrapeIcp.isPending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{icpScrapeMessage || "Building structured ICP…"}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {isControlledPlainText
                  ? "Type who you want to find and click Next — or let AI expand it into a full ICP."
                  : "Describe your ideal buyer in plain English, then save or expand it with AI."}
              </p>
              <div className="flex items-center gap-2">
                {!isControlledPlainText && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isBusy || currentPlainText.trim().length < 5}
                    onClick={() =>
                      createPlainIcp.mutate(
                        { description: currentPlainText },
                        {
                          onSuccess: (created) => {
                            onIcpChange(created.id);
                            setMode("saved");
                          },
                        },
                      )
                    }
                  >
                    {createPlainIcp.isPending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Saving…
                      </>
                    ) : (
                      <>
                        <Check className="h-3.5 w-3.5 mr-1.5" /> Use this audience
                      </>
                    )}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy || currentPlainText.trim().length < 5}
                  onClick={() => runAiGenerate({ description: currentPlainText })}
                >
                  {scrapeIcp.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Expanding…
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Expand with AI
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Generate with AI */}
        {mode === "ai" && (
          <div className="space-y-3 p-4 rounded-md border border-dashed bg-muted/20">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-primary/15 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">Let AI build your ICP</p>
                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                  Describe what you sell, paste your website, or both. AI generates a structured
                  audience profile (pain points, tags, geographies, and decision-maker roles) and
                  saves it to{" "}
                  <Link to="/strategy/brand-kit?tab=icps" className="underline">
                    Target Audiences
                  </Link>
                  .
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div>
                <Label className="text-xs">What you sell or who you want to reach</Label>
                <Textarea
                  rows={2}
                  className="mt-1"
                  placeholder="e.g. We sell SOC 2 automation to fast-growing B2B fintech startups in the US"
                  value={aiBrief}
                  onChange={(e) => setAiBrief(e.target.value)}
                  disabled={isBusy}
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <Label className="text-xs">Your website URL (optional)</Label>
                  <Input
                    placeholder="https://yourcompany.com"
                    value={icpWebsiteUrl}
                    onChange={(e) => setIcpWebsiteUrl(e.target.value)}
                    disabled={isBusy}
                    className="h-9 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs">Example buyer LinkedIn (optional)</Label>
                  <Input
                    placeholder="https://www.linkedin.com/in/ideal-buyer/"
                    value={icpLinkedinUrl}
                    onChange={(e) => setIcpLinkedinUrl(e.target.value)}
                    disabled={isBusy}
                    className="h-9 mt-1"
                  />
                </div>
              </div>
            </div>

            {scrapeIcp.isPending && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{icpScrapeMessage || "Working on it…"}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="cta"
                size="sm"
                disabled={isBusy || (!aiBrief.trim() && !icpWebsiteUrl.trim())}
                onClick={() =>
                  runAiGenerate({
                    description: aiBrief,
                    websiteUrl: icpWebsiteUrl,
                    linkedinProfileUrl: icpLinkedinUrl,
                  })
                }
              >
                {scrapeIcp.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Generating…
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Generate ICP
                  </>
                )}
              </Button>
              <Button variant="outline" size="sm" asChild disabled={isBusy}>
                <Link to="/strategy/brand-kit?tab=icps">Manage ICPs</Link>
              </Button>
            </div>
          </div>
        )}

        {/* Mode 3: Saved ICPs */}
        {mode === "saved" && (
          <div className="space-y-2.5">
            {icpsQuery.isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Select value={icpId ?? ""} onValueChange={(id) => onIcpChange(id)}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a saved ICP" />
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

      {showDmFilter && (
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
      )}
    </div>
  );
}
