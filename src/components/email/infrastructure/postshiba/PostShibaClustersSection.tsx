import { useState } from "react";
import { Loader2, MoreHorizontal, Plus, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  formatPostShibaClassification,
  usePostShibaClusterAction,
  usePostShibaTeamClusters,
  type PostShibaConnection,
} from "@/hooks/usePostShiba";
import { StatusPill } from "./postshiba-shared";

interface Props {
  connection: PostShibaConnection;
}

/**
 * The clusters the org sends through. Each domain picks one; new domains use the
 * default. Adding a cluster creates an SMTP credential for the org's tenant on it.
 */
export function PostShibaClustersSection({ connection }: Props) {
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState("");
  const teamClusters = usePostShibaTeamClusters(adding);
  const clusterAction = usePostShibaClusterAction();

  const clusters = connection.clusters ?? [];
  const available = (teamClusters.data ?? []).filter((c) => !c.added);
  const isActive = connection.status === "active";

  const add = async () => {
    if (!picked) return;
    try {
      await clusterAction.mutateAsync({ action: "add_cluster", clusterId: picked });
      setAdding(false);
      setPicked("");
    } catch {
      // usePostShibaClusterAction toasts the error.
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-medium">Clusters</h4>
          <p className="text-xs text-muted-foreground">
            Each domain sends through one cluster. New domains use the default.
          </p>
        </div>
        {isActive && !adding && (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add cluster
          </Button>
        )}
      </div>

      <ul className="divide-y rounded-lg border">
        {clusters.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium">{c.name || c.id}</span>
                {c.is_default && <StatusPill tone="blue">Default</StatusPill>}
                {c.status === "missing" && <StatusPill tone="red">Not in PostShiba</StatusPill>}
              </div>
              <p className="text-xs text-muted-foreground">
                {[
                  c.plan ? <span key="plan" className="capitalize">{c.plan}</span> : null,
                  c.classification ? formatPostShibaClassification(c.classification) : null,
                  c.emails_per_day != null ? `${c.emails_per_day.toLocaleString()} a day` : null,
                  `${c.domain_count} domain${c.domain_count === 1 ? "" : "s"}`,
                ]
                  .filter(Boolean)
                  .map((part, i) => (
                    <span key={i}>
                      {i > 0 && " · "}
                      {part}
                    </span>
                  ))}
              </p>
            </div>
            {isActive && !c.is_default && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8" disabled={clusterAction.isPending}>
                    <MoreHorizontal className="h-4 w-4" />
                    <span className="sr-only">Cluster actions</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem
                    disabled={c.status === "missing"}
                    onSelect={() => clusterAction.mutate({ action: "set_default_cluster", clusterId: c.id })}
                  >
                    <Star className="h-4 w-4" />
                    Make default
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={c.domain_count > 0}
                    onSelect={() => clusterAction.mutate({ action: "remove_cluster", clusterId: c.id })}
                    className="text-destructive focus:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                    {c.domain_count > 0 ? "Move its domains to remove it" : "Remove"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        ))}

        {adding && (
          <li className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center">
            {teamClusters.isLoading ? (
              <span className="flex flex-1 items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Loading your PostShiba team's clusters...
              </span>
            ) : available.length === 0 ? (
              <span className="flex-1 text-sm text-muted-foreground">
                Every cluster in your PostShiba team is already added. New clusters are created in PostShiba.
              </span>
            ) : (
              <Select value={picked} onValueChange={setPicked}>
                <SelectTrigger className="h-9 flex-1">
                  <SelectValue placeholder="Pick a cluster" />
                </SelectTrigger>
                <SelectContent>
                  {available.map((c) => (
                    <SelectItem key={c.id} value={c.id} disabled={!c.sending_ready}>
                      {c.name} · <span className="capitalize">{c.plan}</span> ·{" "}
                      {c.emails_per_day.toLocaleString()} a day
                      {!c.sending_ready && " (not ready to send)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={clusterAction.isPending}
                onClick={() => {
                  setAdding(false);
                  setPicked("");
                }}
              >
                Cancel
              </Button>
              {available.length > 0 && (
                <Button variant="cta" size="sm" disabled={!picked || clusterAction.isPending} onClick={add}>
                  {clusterAction.isPending ? "Adding..." : "Add"}
                </Button>
              )}
            </div>
          </li>
        )}
      </ul>
    </div>
  );
}
