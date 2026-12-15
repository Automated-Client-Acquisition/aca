import { useMemo } from "react";
import { useEmailSendingDomains } from "@/hooks/useEmailSendingDomains";
import { isRetiredInventorySetup } from "@/lib/domain-sending-inventory";

export function useRetiredSenderDomains() {
  const { data: domains, isError, refetch } = useEmailSendingDomains();
  const ids = useMemo(() => domains
    ? new Set(domains.filter((domain) => isRetiredInventorySetup({ domain })).map((domain) => domain.id))
    : null, [domains]);
  return { ids, isError, refetch };
}
