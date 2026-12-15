import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Globe, Linkedin } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DiscoveredCompany } from "@/hooks/useListBuilding";

interface DiscoveredCompaniesTableProps {
  companies: DiscoveredCompany[];
  isLoading: boolean;
}

const SOURCE_LABELS: Record<string, string> = {
  google_maps: "Maps",
  google_search: "Search",
  directory: "Directory",
  linkedin: "LinkedIn",
  common_crawl: "Common Crawl",
  whois: "WHOIS",
};

function humanizeSource(source: string) {
  const words = source.replace(/^pack:/, "").replace(/_/g, " ").replace(/\blinkedin\b/gi, "LinkedIn").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function scoreTone(score: number) {
  if (score >= 80) return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400";
  if (score >= 60) return "bg-sky-500/10 text-sky-700 dark:text-sky-400";
  if (score >= 40) return "bg-amber-500/10 text-amber-700 dark:text-amber-400";
  return "bg-red-500/10 text-red-700 dark:text-red-400";
}

function CompanyMark({ company }: { company: DiscoveredCompany }) {
  const initial = company.company_name?.trim()?.[0]?.toUpperCase() ?? "?";
  return (
    <div className="relative h-8 w-8 shrink-0 rounded-lg border bg-muted flex items-center justify-center text-xs font-semibold text-muted-foreground overflow-hidden">
      {initial}
      {company.domain && (
        <img
          src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(company.domain)}&sz=64`}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full bg-background object-contain p-1"
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      )}
    </div>
  );
}

export function DiscoveredCompaniesTable({ companies, isLoading }: DiscoveredCompaniesTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  const hasScores = companies.some((c) => c.icp_score != null);

  return (
    <div className="rounded-lg border max-h-[460px] overflow-y-auto">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-background">
          <TableRow className="hover:bg-transparent">
            <TableHead>Company</TableHead>
            <TableHead>Location</TableHead>
            {hasScores && <TableHead className="text-right">ICP</TableHead>}
            <TableHead>Source</TableHead>
            <TableHead className="w-[72px]" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {companies.map((c) => {
            const skipped = c.dm_dead_reason === "below_icp_threshold";
            return (
              <TableRow key={c.id} className={cn(skipped && "opacity-60")}>
                <TableCell>
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyMark company={c} />
                    <div className="min-w-0">
                      <div className="font-medium truncate max-w-[260px]">{c.company_name}</div>
                      <div className="text-xs text-muted-foreground truncate max-w-[260px]">
                        {c.domain || c.phone || "No website"}
                      </div>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {[c.city, c.state, c.country].filter(Boolean).join(", ") || "—"}
                </TableCell>
                {hasScores && (
                  <TableCell className="text-right">
                    {c.icp_score != null ? (
                      <div className="inline-flex flex-col items-end gap-0.5" title={c.icp_reasoning ?? undefined}>
                        <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums", scoreTone(c.icp_score))}>
                          {c.icp_score}
                        </span>
                        {skipped && <span className="text-[10px] text-muted-foreground">Skipped</span>}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                )}
                <TableCell>
                  <span className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground whitespace-nowrap">
                    {SOURCE_LABELS[c.source] || humanizeSource(c.source)}
                  </span>
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1">
                    {c.website_url && (
                      <a
                        href={c.website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition"
                        aria-label="Website"
                      >
                        <Globe className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {c.linkedin_url && (
                      <a
                        href={c.linkedin_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition"
                        aria-label="LinkedIn"
                      >
                        <Linkedin className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
