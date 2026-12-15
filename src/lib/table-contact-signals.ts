import type { ListRow, Selection } from "@/hooks/useDataTables";

export const TABLE_SIGNALS_BATCH_SIZE = 25;

export type TableSignalFilter = "all" | "attention" | "bounce" | "away" | "reply" | "recent";

export interface TableContactSignals {
  sampleComplete: boolean;
  sentCount: number;
  sentLast7Days: number;
  repliedCount: number;
  replyRate?: number | null;
  replySampleSize?: number;
  lastSentAt: string | null;
  lastReplyAt: string | null;
  lastDeliveryStatus: "delivered" | "bounced" | "blocked" | "accepted" | "sent" | null;
  outOfOffice: { lastSeenAt: string | null; returnAt: string | null } | null;
  lastHardBounceAt: string | null;
  lastConfirmedDeliveryAt?: string | null;
}

type Row = Pick<ListRow, "id" | "contact_id" | "data">;

export function getTableSignalScope(rows: Row[], selection: Selection, selectedCount: number) {
  const scopedRows = selectedCount > 0
    ? rows.filter((row, index) => selection.mode === "ids"
      ? selection.ids.has(row.id)
      : !selection.except.has(row.id) && (selection.limit == null || index < selection.limit))
    : rows;
  const byContact = new Map<string, Row[]>();
  let unlinked = 0;
  let outsideBatch = 0;
  for (const row of scopedRows) {
    if (!row.contact_id) {
      unlinked++;
      continue;
    }
    const group = byContact.get(row.contact_id);
    if (group) group.push(row);
    else if (byContact.size < TABLE_SIGNALS_BATCH_SIZE) byContact.set(row.contact_id, [row]);
    else outsideBatch++;
  }
  return { byContact, unlinked, outsideBatch, loadedRows: scopedRows.length };
}

const time = (value: string | null | undefined) => {
  const parsed = value ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

export function tableSignalFlags(signal: TableContactSignals, now = Date.now()) {
  const bounced = time(signal.lastHardBounceAt);
  const delivered = time(signal.lastConfirmedDeliveryAt);
  // A stale bounce is not a reason to block a contact. If the batch has no
  // explicit delivery comparator, fall back only to a currently bounced send.
  const canCompare = Object.prototype.hasOwnProperty.call(signal, "lastConfirmedDeliveryAt");
  const hardBounce = bounced != null && bounced <= now
    && (delivered != null ? bounced > delivered
      : canCompare ? signal.lastConfirmedDeliveryAt === null && signal.sampleComplete
      : signal.lastDeliveryStatus === "bounced")
    && !(signal.lastDeliveryStatus === "delivered" && delivered == null);
  const seen = time(signal.outOfOffice?.lastSeenAt);
  const reply = time(signal.lastReplyAt);
  return {
    hardBounce,
    away: signal.outOfOffice != null && (seen == null || (seen <= now && (reply == null || reply <= seen))),
    frequent: signal.sentLast7Days >= 3,
    replied: reply != null && reply <= now,
  };
}

export function matchesTableSignalFilter(signal: TableContactSignals, filter: TableSignalFilter, now = Date.now()) {
  const { hardBounce, away, replied, frequent } = tableSignalFlags(signal, now);
  switch (filter) {
    case "all": return true;
    case "bounce": return hardBounce;
    case "away": return away;
    case "reply": return replied;
    case "recent": return frequent;
    case "attention": return hardBounce || away || replied || frequent;
  }
}

