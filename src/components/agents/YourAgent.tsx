import { useEffect, useState } from "react";
import { Check, Copy, Loader2, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CompanyLogo } from "@/components/data-table/visuals";
import {
  AGENT_DOMAIN, AGENT_LABEL, agentOf, isOnline, useAgentEngine, useSetAgentEngine, watchCommand,
  type AgentKind, type TaskStatus,
} from "@/hooks/useAgentEngine";

const KINDS: AgentKind[] = ["claude", "codex", "grok", "gemini"];

export function AgentMark({ agent, label, size = 16, className }: { agent?: AgentKind | null; label?: string | null; size?: number; className?: string }) {
  const a = agent ?? agentOf(label);
  if (!a) return <span className={cn("grid shrink-0 place-items-center rounded bg-muted text-muted-foreground", className)} style={{ width: size, height: size }}><Terminal className="h-2.5 w-2.5" /></span>;
  return <span title={label ?? AGENT_LABEL[a]} className={cn("inline-flex shrink-0", className)}><CompanyLogo domain={AGENT_DOMAIN[a]} name={AGENT_LABEL[a]} size={size} className="!rounded-[4px] !shadow-none" /></span>;
}

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "less than a minute ago";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

export function CommandLine({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/40 py-1 pl-3 pr-1 font-mono text-xs">
      <span className="select-all text-muted-foreground">$</span>
      <code className="min-w-0 flex-1 break-words">{command}</code>
      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={copied ? "Command copied" : "Copy command"}
        onClick={() => { navigator.clipboard.writeText(command).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => toast.error("Could not copy")); }}>
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      </Button>
    </div>
  );
}

/** Connect a terminal watcher for the selected agent CLI. */
export function ConnectAgent({ initial = "claude" }: { initial?: AgentKind }) {
  const [kind, setKind] = useState<AgentKind>(initial);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label="Choose an agent CLI">
        {KINDS.map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={cn("flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs", kind === k ? "border-primary bg-primary/[0.05] font-medium" : "text-muted-foreground hover:bg-muted/60")}>
            <AgentMark agent={k} size={14} /> {AGENT_LABEL[k]}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {kind === "gemini"
          ? <>Use your Google AI Pro or Ultra sign-in through Antigravity CLI. It only takes your own manual AI jobs and stops at plan limits.</>
          : <>Run this in Terminal on a machine where {AGENT_LABEL[kind]} is installed and signed in.</>}
        {" "}Leave Terminal running to pick up new jobs.
      </p>
      <CommandLine command={watchCommand(kind)} />
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer font-medium hover:text-foreground">First-time setup or “unknown command”</summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-4">
          {kind === "gemini" && (
            <li>Install <a className="underline" href="https://antigravity.google/docs/getting-started?tab=cli" target="_blank" rel="noreferrer">Google Antigravity CLI</a> (<code>agy</code>).</li>
          )}
          <li>Install or update ACA CLI with <code className="break-all">npm i -g @seguelac/aca-cli</code>{kind === "gemini" ? " (0.16.0 or later)" : ""}.</li>
          {kind === "gemini" && <li>Run <code>aca work gemini-login</code> and sign in with the Google account that has your subscription.</li>}
          <li>Run <code>aca login</code> and select the same workspace as this table.</li>
          <li>If <code>aca work</code> is still unknown, run the watcher from npm’s install location.</li>
        </ol>
        <div className="mt-2"><CommandLine command={`"$(npm prefix -g)/bin/aca" work watch --agent ${kind}`} /></div>
      </details>
    </div>
  );
}

/**
 * Where the AI runs: the org's own agent CLI, with who is
 * connected and the command to connect one; or, when the org opted in, its OpenRouter key.
 */
export function RunsOnYourAgent({ className }: { className?: string }) {
  const { data, isLoading, isError } = useAgentEngine();
  const setEngine = useSetAgentEngine();
  const runners = (data?.runners ?? []).filter((r) => !r.kinds || r.kinds.includes("research_rows"));
  const online = runners.filter(isOnline);
  const recent = runners.filter((r) => !isOnline(r)).slice(0, 3);

  return (
    <section className={cn("space-y-3 rounded-lg border bg-card p-3", className)}>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-sm font-semibold">AI runner</h3>
        {isLoading ? <Loader2 aria-label="Checking runner status" className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : data?.engine === "agent" && (
          <span className={cn("flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs", online.length ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/10 text-amber-700 dark:text-amber-400")} role="status">
            <span className={cn("h-1.5 w-1.5 rounded-full", online.length ? "bg-emerald-500" : "bg-amber-500")} />
            {online.length ? `${online.length} recently active` : "No watcher detected"}
          </span>
        )}
      </div>

      {isError && <p className="text-sm text-muted-foreground">Couldn’t check the runner status. ACA will retry automatically.</p>}
      {data?.engine === "api" && (
        <>
          <p className="text-sm text-muted-foreground">ACA runs AI jobs with this workspace’s OpenRouter key. OpenRouter bills each call.</p>
          <Button variant="outline" size="sm" onClick={() => setEngine.mutate("agent")} disabled={setEngine.isPending}>Use my own agent</Button>
        </>
      )}
      {data?.engine === "agent" && (
        <>
          <p className="text-sm text-muted-foreground">
            {online.length
              ? "A terminal watcher uses your CLI’s configured credentials to pick up jobs from ACA."
              : "ACA queues AI jobs until you start a terminal watcher. A one-time watcher exits after it clears the queue."}
          </p>
          {online.map((r) => (
            <div key={`${r.label}|${r.kinds?.join(",") ?? ""}`} className="flex items-center gap-2 text-sm">
              <AgentMark label={r.label} />
              <span className="min-w-0 flex-1 truncate">{r.label}</span>
              <span className="text-right text-xs text-muted-foreground">Last checked {ago(r.last_seen_at)}</span>
            </div>
          ))}
          {online.length ? (
            <details className="space-y-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium hover:text-foreground">Connect another watcher</summary>
              <p>Gemini only takes your own manual jobs. Other watchers can still pick up jobs from the workspace queue.</p>
              <ConnectAgent />
            </details>
          ) : <ConnectAgent initial={recent[0]?.agent ?? agentOf(recent[0]?.label) ?? "claude"} />}
          {recent.length > 0 && (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer font-medium hover:text-foreground">Previously seen watchers</summary>
              <ul className="mt-2 space-y-1.5">
                {recent.map((r) => (
                  <li key={`${r.label}|${r.kinds?.join(",") ?? ""}`} className="flex items-center gap-2">
                    <AgentMark label={r.label} size={14} className="opacity-60" />
                    <span className="min-w-0 flex-1 truncate">{r.label}</span>
                    <span className="text-right">Last checked {ago(r.last_seen_at)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setEngine.mutate("api")} disabled={setEngine.isPending}>
            Switch workspace to OpenRouter
          </button>
        </>
      )}
    </section>
  );
}

/**
 * Show the queue state before a watcher claims a task, then identify the runner.
 */
export function AgentWait({ status, working = "is on it", className }: { status: TaskStatus | null; working?: string; className?: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  if (!status) return null;
  const secs = Math.round((Date.now() - status.since) / 1000);
  if (status.phase === "working") {
    return (
      <div className={cn("flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm", className)}>
        <AgentMark label={status.by} />
        <span className="min-w-0 flex-1 truncate"><span className="font-medium">{status.by ?? "Your agent"}</span> {working}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{secs}s</span>
      </div>
    );
  }
  return (
    <div className={cn("space-y-2 rounded-md border bg-muted/30 px-3 py-2 text-sm", className)}>
      <div className="flex items-center gap-2">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
        <span className="flex-1" role="status">Queued · waiting for a terminal watcher</span>
        <span className="text-xs tabular-nums text-muted-foreground">{secs}s</span>
      </div>
      {secs >= 20 && (
        <>
          <p className="text-xs text-muted-foreground">Start a watcher for this workspace to pick up this job.</p>
          <ConnectAgent />
        </>
      )}
    </div>
  );
}
