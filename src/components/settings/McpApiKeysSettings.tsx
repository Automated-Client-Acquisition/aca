import { useState } from "react";
import { useMcpApiKeys, McpApiKey } from "@/hooks/useMcpApiKeys";
import { useFeatureAccess } from "@/hooks/useFeatureAccess";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Terminal, Copy, ExternalLink, Clock, ShieldCheck, ShieldOff, Trash2, BookOpen, Lock, Plug, KeyRound } from "lucide-react";
import { Link } from "react-router-dom";
import { CreateMcpApiKeyDialog } from "./CreateMcpApiKeyDialog";
import { McpRecipeBookDialog } from "./McpRecipeBookDialog";
import { UpgradePrompt } from "@/components/UpgradePrompt";
import { formatDistanceToNow } from "date-fns";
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "sonner";
import { MCP_CONNECTOR_URL, MCP_SERVER_URL } from "@/config/site";


export function McpApiKeysSettings() {
  const { keys, isLoading, revokeKey, deleteKey, isRevoking, isDeleting } = useMcpApiKeys();
  const { hasFeature, showUpgradePrompts } = useFeatureAccess();
  const canUseMcpApiKeys = hasFeature("mcp_api_keys");
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showRecipeBook, setShowRecipeBook] = useState(false);
  const [keyToRevoke, setKeyToRevoke] = useState<McpApiKey | null>(null);
  const [keyToDelete, setKeyToDelete] = useState<McpApiKey | null>(null);

  const handleRevoke = () => {
    if (keyToRevoke) {
      revokeKey(keyToRevoke.id);
      setKeyToRevoke(null);
    }
  };

  const handleDelete = () => {
    if (keyToDelete) {
      deleteKey(keyToDelete.id);
      setKeyToDelete(null);
    }
  };

  const apiKeyConfig = `{
  "mcpServers": {
    "aca": {
      "url": "${MCP_SERVER_URL}",
      "transport": "streamable-http",
      "headers": {
        "Authorization": "Bearer YOUR_API_KEY_HERE"
      }
    }
  }
}`;

  const copy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  const connectorCard = (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Plug className="h-5 w-5" />
              Connect ACA to Claude
            </CardTitle>
            <CardDescription>
              Add ACA as a custom connector in Claude, then sign in to ACA to approve access. No API key needed.
            </CardDescription>
          </div>
          <Button variant="outline" onClick={() => setShowRecipeBook(true)}>
            <BookOpen className="h-4 w-4 mr-2" />
            Recipe Book
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div>
          <label className="text-xs font-medium text-muted-foreground">Connector URL</label>
          <div className="relative mt-1">
            <code className="block text-sm bg-muted/50 p-3 pr-12 rounded border break-all">
              {MCP_CONNECTOR_URL}
            </code>
            <Button
              variant="ghost"
              size="sm"
              className="absolute top-1.5 right-1.5"
              onClick={() => copy(MCP_CONNECTOR_URL, "Connector URL")}
              aria-label="Copy connector URL"
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <ol className="space-y-3">
          {[
            {
              title: "Open Claude's connector settings",
              body: "On claude.ai or in the Claude desktop app, go to Settings → Connectors and click Add custom connector.",
            },
            {
              title: "Paste the URL",
              body: "Name it ACA and paste the connector URL above. Leave the advanced OAuth fields empty.",
            },
            {
              title: "Click Connect and sign in",
              body: "Claude opens ACA. Sign in, check the workspace and approve access. ACA's tools then show up in your chats.",
            },
          ].map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-medium">{step.title}</p>
                <p className="text-sm text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-2">
          <Button variant="cta" asChild className="font-medium">
            <a href="https://claude.ai/settings/connectors" target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-4 w-4 mr-2" />
              Open Claude Connectors
            </a>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/mcp">Setup for Cursor, Codex and others</Link>
          </Button>
        </div>

        <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
          <p>
            Claude Code:{" "}
            <code className="px-1 py-0.5 rounded bg-background break-all">
              claude mcp add --transport http aca {MCP_CONNECTOR_URL}
            </code>
            , then run <code className="px-1 py-0.5 rounded bg-background">/mcp</code> to sign in.
          </p>
          <p>To disconnect, remove the ACA connector in Claude's settings.</p>
        </div>
      </CardContent>
    </Card>
  );

  const dialogs = (
    <>
      <CreateMcpApiKeyDialog open={showCreateDialog} onOpenChange={setShowCreateDialog} />
      <McpRecipeBookDialog open={showRecipeBook} onOpenChange={setShowRecipeBook} />
    </>
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        {connectorCard}
        <div className="text-center py-8 text-sm text-muted-foreground">Loading API keys...</div>
        {dialogs}
      </div>
    );
  }

  // Show upgrade prompt for free plan users
  if (!canUseMcpApiKeys && showUpgradePrompts) {
    return (
      <div className="space-y-6">
      {connectorCard}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5" />
                API keys for other MCP clients
                <Badge variant="outline" className="ml-2 border-amber-300 text-amber-700 bg-amber-50">
                  <Lock className="h-3 w-3 mr-1" />
                  Pro
                </Badge>
              </CardTitle>
              <CardDescription>
                For clients that can't sign in with a connector and need a bearer key instead
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <UpgradePrompt feature="mcp_api_keys" variant="card" />
        </CardContent>
      </Card>
      {dialogs}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {connectorCard}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5" />
                API keys for other MCP clients
              </CardTitle>
              <CardDescription>
                Only needed for clients that can't sign in with a connector (Codex, Hermes, OpenClaw, scripts). Claude doesn't need one.
              </CardDescription>
            </div>
            <Button variant="outline" onClick={() => setShowCreateDialog(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Create API Key
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Point the client at this server and send the key as a bearer header:
            </p>
            <div className="relative">
              <pre className="text-xs bg-muted/50 p-3 rounded border overflow-x-auto">{apiKeyConfig}</pre>
              <Button
                variant="ghost"
                size="sm"
                className="absolute top-2 right-2"
                onClick={() => copy(apiKeyConfig, "Config")}
                aria-label="Copy config"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* API Keys List */}
          {!keys || keys.length === 0 ? (
            <div className="text-center py-8 border-t">
              <Terminal className="h-8 w-8 mx-auto text-muted-foreground mb-3" />
              <p className="text-sm text-muted-foreground">
                No API keys yet. You only need one for clients that can't use the connector.
              </p>
            </div>
          ) : (
            <div className="space-y-3 border-t pt-6">
              <h3 className="text-sm font-medium text-muted-foreground mb-3">Your API Keys</h3>
              {keys.map((key) => (
                <div
                  key={key.id}
                  className={`flex items-center justify-between p-4 border rounded-lg transition-colors ${
                    key.is_active
                      ? 'bg-background hover:bg-muted/30'
                      : 'bg-muted/20 opacity-60'
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                      <h4 className="font-semibold truncate">{key.name}</h4>
                      {key.is_active ? (
                        <Badge className="gap-1 bg-green-600 hover:bg-green-700 text-white shrink-0">
                          <ShieldCheck className="h-3 w-3" />
                          Active
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1 shrink-0">
                          <ShieldOff className="h-3 w-3" />
                          Revoked
                        </Badge>
                      )}
                      {key.expires_at && new Date(key.expires_at) < new Date() && (
                        <Badge variant="destructive" className="shrink-0">Expired</Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground font-mono truncate">
                      {key.key_prefix}
                    </p>
                    <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Created {formatDistanceToNow(new Date(key.created_at), { addSuffix: true })}
                          </TooltipTrigger>
                          <TooltipContent>
                            {new Date(key.created_at).toLocaleString()}
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                      {key.last_used_at && (
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger className="flex items-center gap-1">
                              Last used {formatDistanceToNow(new Date(key.last_used_at), { addSuffix: true })}
                            </TooltipTrigger>
                            <TooltipContent>
                              {new Date(key.last_used_at).toLocaleString()}
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      )}
                      {key.expires_at && (
                        <span>
                          Expires {formatDistanceToNow(new Date(key.expires_at), { addSuffix: true })}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 ml-4 shrink-0">
                    {key.is_active && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setKeyToRevoke(key)}
                        disabled={isRevoking}
                      >
                        Revoke
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setKeyToDelete(key)}
                      disabled={isDeleting}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {dialogs}

      {/* Revoke Confirmation */}
      <AlertDialog open={!!keyToRevoke} onOpenChange={(open) => !open && setKeyToRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke API Key</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to revoke "{keyToRevoke?.name}"? This will immediately stop any applications using this key from accessing your ACA data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRevoke}>Revoke Key</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!keyToDelete} onOpenChange={(open) => !open && setKeyToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete API Key</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete "{keyToDelete?.name}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
              Delete Key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
