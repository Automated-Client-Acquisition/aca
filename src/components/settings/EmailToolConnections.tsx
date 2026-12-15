import { useState } from "react";
import {
  useToolConnections,
  useCreateToolConnection,
  useDeleteToolConnection,
  type ToolConnection,
  type ExternalWorkspace,
} from "@/hooks/useToolConnections";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  Plus,
  Mail,
  AlertCircle,
  CheckCircle2,
  Trash2,
  ExternalLink,
  Loader2,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { EmailToolLogo } from "@/components/icons/EmailToolLogos";
import { PlusVibeCampaignsDialog } from "@/components/plusvibe/PlusVibeCampaignsDialog";
import { PlusVibeMailboxesDialog } from "@/components/plusvibe/PlusVibeMailboxesDialog";

const TOOL_INFO: Record<string, { name: string; color: string; docsUrl: string; description: string }> = {
  smartlead: {
    name: "Smartlead",
    color: "blue",
    docsUrl: "https://help.smartlead.ai/API-Documentation",
    description: "Cold email outreach platform with AI personalization",
  },
  instantly: {
    name: "Instantly",
    color: "orange",
    docsUrl: "https://developer.instantly.ai/",
    description: "Email outreach and lead generation platform",
  },
  successai: {
    name: "Success.ai",
    color: "purple",
    docsUrl: "https://api.success.ai/api/docs",
    description: "AI-powered cold email outreach platform",
  },
  plusvibe: {
    name: "PlusVibe",
    color: "violet",
    docsUrl: "https://app.plusvibe.ai/v2/settings/api-access/",
    description: "Cold email platform. Replies, labels and bounces sync back into ACA. API access needs the Business plan.",
  },
};

type EmailToolType = "smartlead" | "instantly" | "successai" | "plusvibe";

export function EmailToolConnections() {
  const { data: allConnections, isLoading, isError, refetch } = useToolConnections();
  const connections = allConnections?.filter(c => c.tool_type !== 'notion');
  const createConnection = useCreateToolConnection();
  const deleteConnection = useDeleteToolConnection();
  const { toast } = useToast();

  const [showAddDialog, setShowAddDialog] = useState(false);
  const [deletingConnection, setDeletingConnection] = useState<string | null>(null);

  // Form state for adding new connection
  const [toolType, setToolType] = useState<EmailToolType>("smartlead");
  const [connectionName, setConnectionName] = useState("");
  const [apiKey, setApiKey] = useState("");
  // PlusVibe: a key can reach several workspaces; the user picks one.
  const [workspaces, setWorkspaces] = useState<ExternalWorkspace[] | null>(null);
  const [workspaceId, setWorkspaceId] = useState("");

  const resetForm = () => {
    setConnectionName("");
    setApiKey("");
    setToolType("smartlead");
    setWorkspaces(null);
    setWorkspaceId("");
  };

  const handleAdd = async () => {
    if (!connectionName.trim() || !apiKey.trim()) {
      toast({
        title: "Missing fields",
        description: "Please fill in all required fields",
        variant: "destructive",
      });
      return;
    }

    if (workspaces && !workspaceId) {
      toast({
        title: "Pick a workspace",
        description: "Choose which PlusVibe workspace this connection uses",
        variant: "destructive",
      });
      return;
    }

    try {
      const result = await createConnection.mutateAsync({
        toolType,
        name: connectionName.trim(),
        apiKey: apiKey.trim(),
        workspaceId: toolType === "plusvibe" && workspaceId ? workspaceId : undefined,
      });

      if (result.needsWorkspace && result.workspaces) {
        setWorkspaces(result.workspaces);
        return;
      }

      if (toolType === "plusvibe" && result.webhookRegistered === false) {
        toast({
          title: "Connected, but replies won't sync yet",
          description: result.webhookError || "The PlusVibe webhook could not be registered. Reconnect to retry.",
          variant: "destructive",
        });
      } else {
        toast({
          title: "Connection added",
          description: result.connection?.workspaceName
            ? `Connected to ${TOOL_INFO[toolType].name} workspace "${result.connection.workspaceName}"`
            : `Successfully connected to ${TOOL_INFO[toolType].name}`,
        });
      }

      setShowAddDialog(false);
      resetForm();
    } catch (error) {
      toast({
        title: "Connection failed",
        description: error instanceof Error ? error.message : "Failed to connect to email tool",
        variant: "destructive",
      });
    }
  };

  const handleDelete = async () => {
    if (!deletingConnection) return;

    try {
      await deleteConnection.mutateAsync(deletingConnection);
      toast({
        title: "Connection removed",
        description: "Email tool connection has been deleted",
      });
      setDeletingConnection(null);
    } catch (error) {
      toast({
        title: "Delete failed",
        description: error instanceof Error ? error.message : "Failed to delete connection",
        variant: "destructive",
      });
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Mail className="h-5 w-5" />
                Email Tool Connections
              </CardTitle>
              <CardDescription>
                Connect to external email tools (Smartlead, Instantly, Success.ai, PlusVibe) for campaign handoffs
              </CardDescription>
            </div>
            {!!connections?.length && (
              <Button variant="outline" onClick={() => setShowAddDialog(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Add connection
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {isError && !connections ? (
            <EmptyState size="compact" concept="settings" title="Couldn't load email tool connections"
              actions={<Button variant="outline" onClick={() => refetch()}>Try again</Button>}
            />
          ) : !connections || connections.length === 0 ? (
            <EmptyState size="compact" concept="sequences" title="Connect your first email tool"
              description="Connect Smartlead, Instantly, Success.ai, or PlusVibe to hand off leads with personalized email content."
              actions={<Button variant="outline" onClick={() => setShowAddDialog(true)}>Add connection</Button>}
            />
          ) : (
            <div className="space-y-4">
              {connections.map((connection) => (
                <ConnectionCard
                  key={connection.id}
                  connection={connection}
                  onDelete={() => setDeletingConnection(connection.id)}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add Connection Dialog */}
      <Dialog
        open={showAddDialog}
        onOpenChange={(open) => {
          setShowAddDialog(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Add Email Tool Connection</DialogTitle>
            <DialogDescription>
              Connect to Smartlead, Instantly, Success.ai or PlusVibe to enable campaign handoffs with personalized emails.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="toolType">Email Tool</Label>
              <Select
                value={toolType}
                onValueChange={(v) => {
                  setToolType(v as EmailToolType);
                  setWorkspaces(null);
                  setWorkspaceId("");
                }}
                disabled={!!workspaces}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="smartlead" textValue="Smartlead">
                    <div className="flex items-center gap-2">
                      <EmailToolLogo toolType="smartlead" size="sm" />
                      Smartlead
                    </div>
                  </SelectItem>
                  <SelectItem value="instantly" textValue="Instantly">
                    <div className="flex items-center gap-2">
                      <EmailToolLogo toolType="instantly" size="sm" />
                      Instantly
                    </div>
                  </SelectItem>
                  <SelectItem value="successai" textValue="Success.ai">
                    <div className="flex items-center gap-2">
                      <EmailToolLogo toolType="successai" size="sm" />
                      Success.ai
                    </div>
                  </SelectItem>
                  <SelectItem value="plusvibe" textValue="PlusVibe">
                    <div className="flex items-center gap-2">
                      <EmailToolLogo toolType="plusvibe" size="sm" />
                      PlusVibe
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {TOOL_INFO[toolType].description}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="connectionName">Connection Name</Label>
              <Input
                id="connectionName"
                placeholder="e.g., Main Account, Sales Team"
                value={connectionName}
                onChange={(e) => setConnectionName(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                A friendly name to identify this connection
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="apiKey">API Key</Label>
              <Input
                id="apiKey"
                type="password"
                placeholder="Enter your API key"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setWorkspaces(null);
                  setWorkspaceId("");
                }}
              />
              <p className="text-xs text-muted-foreground">
                Your API key will be encrypted and stored securely.{" "}
                <a
                  href={TOOL_INFO[toolType].docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline inline-flex items-center gap-1"
                >
                  Get your API key
                  <ExternalLink className="h-3 w-3" />
                </a>
              </p>
            </div>

            {toolType === "plusvibe" && workspaces && (
              <div className="space-y-2">
                <Label htmlFor="workspace">PlusVibe Workspace</Label>
                <Select value={workspaceId} onValueChange={setWorkspaceId}>
                  <SelectTrigger id="workspace">
                    <SelectValue placeholder="Choose a workspace" />
                  </SelectTrigger>
                  <SelectContent>
                    {workspaces.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  This key reaches {workspaces.length} workspaces. Add one connection per workspace you want in ACA.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>
              Cancel
            </Button>
            <Button
              variant="cta"
              onClick={handleAdd}
              disabled={createConnection.isPending}
            >
              {createConnection.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Connecting...
                </>
              ) : workspaces ? (
                "Connect Workspace"
              ) : (
                "Connect"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={!!deletingConnection}
        onOpenChange={(open) => !open && !deleteConnection.isPending && setDeletingConnection(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Connection</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this email tool connection? Campaigns using this
              connection will no longer be able to push leads to the external tool.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteConnection.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={deleteConnection.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteConnection.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

// Subcomponent for displaying a single connection
function ConnectionCard({
  connection,
  onDelete,
}: {
  connection: ToolConnection;
  onDelete: () => void;
}) {
  const toolInfo = TOOL_INFO[connection.tool_type];
  const isActive = connection.status === "active";
  const [campaignsOpen, setCampaignsOpen] = useState(false);
  const [mailboxesOpen, setMailboxesOpen] = useState(false);

  const bgClass = isActive
    ? "bg-green-50 dark:bg-green-950/20 border-green-200 dark:border-green-900"
    : "bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-900";

  return (
    <div className={`flex items-center justify-between p-4 border rounded-lg transition-colors ${bgClass}`}>
      <div className="flex-1">
        <div className="flex items-center gap-3 mb-2">
          <EmailToolLogo toolType={connection.tool_type as EmailToolType} size="md" />
          <div>
            <h4 className="font-semibold">{connection.name}</h4>
            <p className="text-xs text-muted-foreground">
              {toolInfo?.name || connection.tool_type}
              {connection.external_workspace_name ? ` · ${connection.external_workspace_name}` : ""}
            </p>
          </div>
          {isActive ? (
            <Badge className="gap-1 bg-green-600 hover:bg-green-700 text-white">
              <CheckCircle2 className="h-3 w-3" />
              Connected
            </Badge>
          ) : (
            <Badge variant="destructive" className="gap-1">
              <AlertCircle className="h-3 w-3" />
              Error
            </Badge>
          )}
        </div>
        {connection.last_verified_at && (
          <p className="text-xs text-muted-foreground">
            Last verified: {new Date(connection.last_verified_at).toLocaleDateString()}
          </p>
        )}
        {connection.tool_type === "plusvibe" && (
          <p className="text-xs text-muted-foreground">
            {connection.webhook_registered
              ? connection.webhook_last_received_at
                ? `Reply sync on · last event ${new Date(connection.webhook_last_received_at).toLocaleString()}`
                : "Reply sync on · waiting for the first event"
              : "Reply sync off"}
          </p>
        )}
        {connection.last_alert && (
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
            PlusVibe alert: {connection.last_alert.alert.replace(/_/g, " ").toLowerCase()} (
            {new Date(connection.last_alert.at).toLocaleString()})
          </p>
        )}
        {connection.error_message && (
          <p className="text-xs text-destructive mt-1">{connection.error_message}</p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {connection.tool_type === "plusvibe" && (
          <>
            <Button variant="outline" size="sm" onClick={() => setCampaignsOpen(true)}>
              Campaigns
            </Button>
            <Button variant="outline" size="sm" onClick={() => setMailboxesOpen(true)}>
              Mailboxes
            </Button>
          </>
        )}
        <Button variant="outline" size="sm" onClick={onDelete}>
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {connection.tool_type === "plusvibe" && (
        <>
          <PlusVibeCampaignsDialog connection={connection} open={campaignsOpen} onOpenChange={setCampaignsOpen} />
          <PlusVibeMailboxesDialog connection={connection} open={mailboxesOpen} onOpenChange={setMailboxesOpen} />
        </>
      )}
    </div>
  );
}
