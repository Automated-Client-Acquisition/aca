import { McpApiKeysSettings } from "@/components/settings/McpApiKeysSettings";
import { CliApiTokensSettings } from "@/components/settings/CliApiTokensSettings";

/**
 * Everything another tool uses to reach ACA, on one page: the Claude
 * connector and MCP keys, then the tokens for the aca CLI and the /v1 API.
 * Provider keys (OpenRouter, Apify...) are the other direction and live in
 * the Provider API keys tab.
 */
export function DeveloperAccessSettings() {
  return (
    <div className="space-y-10">
      <div className="max-w-2xl">
        <h2 className="text-lg font-semibold">ACA API &amp; MCP</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Let Claude, the aca CLI, n8n or your own scripts work in this workspace. These are keys you give
          to other tools so they can reach ACA.
        </p>
      </div>
      <section id="mcp" className="space-y-4 scroll-mt-6">
        <h3 className="text-xs font-medium tracking-wider text-muted-foreground">CLAUDE &amp; MCP CLIENTS</h3>
        <McpApiKeysSettings />
      </section>
      <section id="tokens" className="space-y-4 scroll-mt-6">
        <h3 className="text-xs font-medium tracking-wider text-muted-foreground">CLI &amp; REST API TOKENS</h3>
        <CliApiTokensSettings />
      </section>
    </div>
  );
}
