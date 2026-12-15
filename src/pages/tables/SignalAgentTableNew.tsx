import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AppLayout } from "@/components/AppLayout";
import { PageHeader } from "@/components/PageHeader";
import { UserProfileMenu } from "@/components/UserProfileMenu";
import { SurfaceCard } from "@/components/surfaces";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_AGENT, SignalAgentFields } from "@/components/signals/SignalAgentFields";
import { useCreateSignalAgentTable, type SignalAgentSettings } from "@/hooks/useDataTables";

/** A short table name from the description: its first few words. */
function nameFrom(prompt: string) {
  const words = prompt.trim().replace(/[.,;:].*$/s, "").split(/\s+/).slice(0, 6).join(" ");
  return words || "AI signal agent";
}

/** New table > From an AI agent: describe a signal, and an agent fills the table on a schedule. */
export default function SignalAgentTableNew() {
  const navigate = useNavigate();
  const create = useCreateSignalAgentTable();
  const [settings, setSettings] = useState<SignalAgentSettings>(DEFAULT_AGENT);
  const [name, setName] = useState("");
  const ready = settings.prompt.trim().length >= 15;

  return (
    <AppLayout header={<div className="ml-auto"><UserProfileMenu /></div>}>
      <div className="container mx-auto max-w-3xl space-y-6 py-6">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/tables"><ArrowLeft className="mr-2 h-4 w-4" />Back to tables</Link>
        </Button>
        <PageHeader
          concept="aiAgents"
          title="New table from an AI agent"
          description="Describe the signal in plain words. An AI agent searches news, job boards, LinkedIn and company sites on a schedule, checks each hit, and adds a row with what happened and the source."
        />
        <SurfaceCard className="space-y-6 p-6">
          <SignalAgentFields value={settings} onChange={setSettings} />
          <div className="space-y-2">
            <Label htmlFor="agent-name">Table name</Label>
            <Input id="agent-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={nameFrom(settings.prompt)} />
          </div>
          <p className="text-xs text-muted-foreground">
            It runs on your own agent (Claude, Codex or Grok) when one is connected, otherwise on your OpenRouter key.
            The first run starts as soon as the table is built.
          </p>
          <div className="flex justify-end">
            <Button variant="cta" disabled={!ready || create.isPending}
              onClick={() => create.mutate({ ...settings, name: name.trim() || nameFrom(settings.prompt) }, { onSuccess: (id) => navigate(`/tables/${id}`) })}>
              {create.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Building table</> : "Build table and run"}
            </Button>
          </div>
        </SurfaceCard>
      </div>
    </AppLayout>
  );
}
