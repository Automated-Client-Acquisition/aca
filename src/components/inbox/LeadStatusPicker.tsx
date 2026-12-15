import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Ban, Check, ChevronDown, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuPortal,
  DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useContact, useUpdateContact, type CrmPipelineStage } from "@/hooks/crm/useContacts";
import { DealDialog } from "@/components/deals/DealDialog";
import { LostReasonDialog } from "@/components/deals/LostReasonDialog";
import { useLinkedDeals, useUpdateDeal, type CrmDeal } from "@/hooks/crm/useDeals";
import { usePipelines } from "@/hooks/crm/usePipeline";
import { cn } from "@/lib/utils";

interface LeadStatusPickerProps {
  contactId: string | null | undefined;
  className?: string;
}

/** Inbox reads and edits the same deal record as the CRM pipeline board. */
export function LeadStatusPicker({ contactId, className }: LeadStatusPickerProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<{ deal?: CrmDeal } | null>(null);
  const [lost, setLost] = useState<{ deal: CrmDeal; stage: CrmPipelineStage } | null>(null);
  const { data: contact } = useContact(contactId ?? undefined);
  const { data: pipelines } = usePipelines();
  // Share the Deals cache, and refresh the currently open thread if another tab changed it.
  const linked = useLinkedDeals({ contactId }, !!contactId, 15_000);
  const updateContact = useUpdateContact();
  const updateDeal = useUpdateDeal();
  const queryClient = useQueryClient();
  if (!contactId) return null;

  const deals = linked.data ?? [];
  const open = deals.filter((d) => d.status === "open");
  const primary = open.length === 1 ? open[0] : deals.length === 1 ? deals[0] : null;
  const pipeline = (id?: string) => pipelines?.find((p) => p.id === id);
  const stageOf = (deal: CrmDeal) => pipeline(deal.pipeline_id)?.stages.find((s) => s.id === deal.stage_id);
  const activeStage = primary ? stageOf(primary) : undefined;
  const initialPipeline = pipelines?.find((p) => p.id === contact?.pipeline_id && p.stages.some(isOpen))
    ?? pipelines?.find((p) => p.stages.some(isOpen));
  const initialStage = initialPipeline?.stages.find((s) => s.id === contact?.stage_id && isOpen(s));
  const doNotContact = contact?.status === "do_not_contact";
  const label = linked.isError ? "Deals unavailable" : linked.isPending ? "Loading deals…"
    : primary ? activeStage?.name ?? (pipelines ? "Stage unavailable" : "Loading stage…")
    : deals.length ? `${deals.length} deals` : "No deal";

  const move = (deal: CrmDeal, stage: CrmPipelineStage, reason?: string) => {
    updateDeal.mutate({ id: deal.id, pipeline_id: deal.pipeline_id, stage_id: stage.id, lost_reason: reason || null });
  };
  const setStage = (deal: CrmDeal, stage: CrmPipelineStage) => {
    if (deal.stage_id === stage.id) return;
    if (stage.stage_type === "lost") setLost({ deal, stage });
    else move(deal, stage);
  };
  const stages = (deal: CrmDeal) => (pipeline(deal.pipeline_id)?.stages ?? []).map((s) => (
    <DropdownMenuItem key={s.id} disabled={updateDeal.isPending} onSelect={() => setStage(deal, s)}>
      <span className="mr-2 h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40" style={{ backgroundColor: s.color }} />
      <span className="truncate">{s.name}</span>
      {s.id === deal.stage_id && <Check className="ml-auto h-3.5 w-3.5 shrink-0" />}
    </DropdownMenuItem>
  ));
  const openDeal = (deal: CrmDeal) => (
    <DropdownMenuItem onSelect={() => setDialog({ deal })}>
      <ArrowUpRight className="mr-2 h-3.5 w-3.5 shrink-0" /> Open deal
    </DropdownMenuItem>
  );

  return (
    <>
      <DropdownMenu onOpenChange={(open) => { if (open && !linked.isFetching) void linked.refetch(); }}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            variant="outline"
            size="sm"
            className={cn("h-8 max-w-[11rem] gap-1.5 px-2.5 text-xs font-medium", className)}
            title={primary ? `${pipeline(primary.pipeline_id)?.name ?? "Deal"} · ${primary.name}` : undefined}
            aria-label={`Deal stage: ${label}. Manage pipeline`}
            disabled={!contact}
          >
            {linked.isPending || updateDeal.isPending
              ? <Loader2 className="h-3 w-3 animate-spin" />
              : <span className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40" style={{ backgroundColor: activeStage?.color }} />}
            <span className="truncate">{label}</span>
            {doNotContact && <Ban className="h-3 w-3 shrink-0 text-destructive" aria-label="Do not contact" />}
            <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto"
          onCloseAutoFocus={(event) => { if (dialog || lost) event.preventDefault(); }}>
          <DropdownMenuLabel className="truncate text-xs text-muted-foreground">
            {deals.length === 1 ? `${pipeline(deals[0].pipeline_id)?.name ?? "Pipeline"} · ${deals[0].name}` : "Deals pipeline"}
          </DropdownMenuLabel>
          {linked.isError ? (
            <DropdownMenuItem onSelect={(event) => { event.preventDefault(); void linked.refetch(); }}>Retry loading deals</DropdownMenuItem>
          ) : linked.isPending ? (
            <DropdownMenuItem disabled>Checking linked deals…</DropdownMenuItem>
          ) : deals.length === 1 ? (
            <>{stages(deals[0])}<DropdownMenuSeparator />{openDeal(deals[0])}</>
          ) : deals.length > 1 ? (
            deals.map((deal) => (
              <DropdownMenuSub key={deal.id}>
                <DropdownMenuSubTrigger>
                  <span className="min-w-0 truncate">{deal.name}</span>
                  <span className="ml-auto max-w-[6rem] truncate pl-2 text-xs text-muted-foreground">{stageOf(deal)?.name ?? deal.status}</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuPortal><DropdownMenuSubContent className="max-h-[min(20rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto">
                  <DropdownMenuLabel className="text-xs text-muted-foreground">{pipeline(deal.pipeline_id)?.name ?? "Pipeline"}</DropdownMenuLabel>
                  {stages(deal)}<DropdownMenuSeparator />{openDeal(deal)}
                </DropdownMenuSubContent></DropdownMenuPortal>
              </DropdownMenuSub>
            ))
          ) : (
            <DropdownMenuItem disabled={!initialPipeline || linked.isFetching} onSelect={() => setDialog({})}>
              <Plus className="mr-2 h-3.5 w-3.5 shrink-0" /> {initialPipeline ? "Create deal" : "No open deal stages available"}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs text-muted-foreground">Contact permissions</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={() => updateContact.mutate({ id: contactId, status: doNotContact ? "active" : "do_not_contact" }, {
              onSuccess: () => {
                void queryClient.invalidateQueries({ queryKey: ["crm-conversations-infinite"] });
                void queryClient.invalidateQueries({ queryKey: ["crm-conversations"] });
              },
            })}
            disabled={updateContact.isPending}
            className={cn(!doNotContact && "text-destructive focus:text-destructive")}
          >
            <Ban className="mr-2 h-3.5 w-3.5 shrink-0" /> {doNotContact ? "Allow contact again" : "Do not contact"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog && contact && (
        <DealDialog open onOpenChange={(open) => { if (!open) setDialog(null); }}
          onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }}
          pipelines={pipelines ?? []} deal={dialog.deal} defaultName={`${contact.company || contact.display_name} deal`}
          defaultContact={{ id: contact.id, display_name: contact.display_name, company: contact.company, primary_email: contact.primary_email }}
          defaultPipelineId={initialPipeline?.id} defaultStageId={initialStage?.id} />
      )}
      {lost && (
        <LostReasonDialog open dealName={lost.deal.name}
          onCancel={() => { setLost(null); triggerRef.current?.focus(); }}
          onConfirm={(reason) => { move(lost.deal, lost.stage, reason); setLost(null); triggerRef.current?.focus(); }} />
      )}
    </>
  );
}

function isOpen(stage: CrmPipelineStage) {
  return stage.stage_type === "new" || stage.stage_type === "active";
}
