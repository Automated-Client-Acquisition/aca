import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Settings, Pause, Play, X, PenLine, Mail, Loader2, Tag, UserPlus, Download, Flame, FlameKindling, Trash2, ImagePlus, MoreHorizontal } from "lucide-react";
import type { OrganizationMember } from "@/types/organization";

interface MailboxBulkActionsBarProps {
  selectedCount: number;
  onClearSelection: () => void;
  onBulkEdit: () => void;
  onBulkSignature: () => void;
  onBulkTag: () => void;
  onBulkSetAvatar: () => void;
  onBulkPause: () => void;
  onBulkResume: () => void;
  onBulkStartWarming: () => void;
  onBulkStopWarming: () => void;
  onBulkTestConnection: () => void;
  isTestingConnection?: boolean;
  canTestConnection?: boolean;
  canResume?: boolean;
  canPause?: boolean;
  onBulkExportMailflow?: () => void;
  isExporting?: boolean;
  onBulkAssignOwner?: (userId: string | null) => void;
  onBulkDelete?: () => void;
  members?: OrganizationMember[];
}

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  return name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function MailboxBulkActionsBar({
  selectedCount,
  onClearSelection,
  onBulkEdit,
  onBulkSignature,
  onBulkTag,
  onBulkSetAvatar,
  onBulkPause,
  onBulkResume,
  onBulkStartWarming,
  onBulkStopWarming,
  onBulkTestConnection,
  isTestingConnection,
  canTestConnection = true,
  canResume = true,
  canPause = true,
  onBulkExportMailflow,
  isExporting,
  onBulkAssignOwner,
  onBulkDelete,
  members,
}: MailboxBulkActionsBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
      <div className="flex max-w-[calc(100vw-1rem)] items-center gap-1.5 whitespace-nowrap rounded-lg border bg-background px-2 py-2 shadow-lg sm:gap-2 sm:px-3">
        <span className="text-sm font-medium tabular-nums mr-1">
          {selectedCount} selected
        </span>
        {canResume && <Button size="sm" onClick={onBulkResume}>
          <Play className="mr-1 h-4 w-4" aria-hidden="true" />
          Review resume
        </Button>}
        {!canResume && canPause && <Button variant="outline" size="sm" onClick={onBulkPause}>
          <Pause className="mr-1 h-4 w-4" aria-hidden="true" />
          Pause selected
        </Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" aria-label="More mailbox actions" title="More mailbox actions">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={onBulkEdit}><Settings className="mr-2 h-4 w-4" />Edit settings</DropdownMenuItem>
            <DropdownMenuItem onSelect={onBulkSignature}><PenLine className="mr-2 h-4 w-4" />Edit signature</DropdownMenuItem>
            <DropdownMenuItem onSelect={onBulkTag}><Tag className="mr-2 h-4 w-4" />Tag mailboxes</DropdownMenuItem>
            <DropdownMenuItem onSelect={onBulkSetAvatar}><ImagePlus className="mr-2 h-4 w-4" />Set avatar</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onBulkTestConnection} disabled={isTestingConnection || !canTestConnection}>
              {isTestingConnection ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
              {canTestConnection ? "Test connection" : "Test connection (unpaused only)"}
            </DropdownMenuItem>
            {canResume && canPause && <DropdownMenuItem onSelect={onBulkPause}><Pause className="mr-2 h-4 w-4" />Pause available mailboxes</DropdownMenuItem>}
            <DropdownMenuItem onSelect={onBulkStartWarming}><Flame className="mr-2 h-4 w-4" />Start warmup</DropdownMenuItem>
            <DropdownMenuItem onSelect={onBulkStopWarming}><FlameKindling className="mr-2 h-4 w-4" />Stop warmup</DropdownMenuItem>
            {onBulkExportMailflow && <DropdownMenuItem onSelect={onBulkExportMailflow} disabled={isExporting}><Download className="mr-2 h-4 w-4" />Export CSV</DropdownMenuItem>}
            {onBulkAssignOwner && !!members?.length && <>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger><UserPlus className="mr-2 h-4 w-4" />Assign owner</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-60 overflow-y-auto">
                  <DropdownMenuItem onSelect={() => onBulkAssignOwner(null)}>Remove owner</DropdownMenuItem>
                  {members.map((member) => <DropdownMenuItem key={member.user_id} onSelect={() => onBulkAssignOwner(member.user_id)} className="gap-2">
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={member.user?.avatar_url || undefined} />
                      <AvatarFallback className="text-[10px]">{getInitials(member.user?.full_name)}</AvatarFallback>
                    </Avatar>
                    <span className="truncate">{member.user?.full_name || member.user?.email}</span>
                  </DropdownMenuItem>)}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            </>}
            {onBulkDelete && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={onBulkDelete} className="text-destructive focus:text-destructive"><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="sm"
          onClick={onClearSelection}
          aria-label="Clear mailbox selection"
          className="text-muted-foreground"
        >
          <X className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
