// Reconcile only the actual provider endpoint; never create or replace a destination.
export async function reconcile({ lookup, patch, persist, id, url, required, apply }) {
  const inspect = async () => {
    const value = await lookup();
    if (value?.id !== id || value?.url !== url || value.enabled !== true ||
        !Array.isArray(value.trigger_events) || value.trigger_events.some(e => typeof e !== 'string') ||
        (value.account_ids != null && (!Array.isArray(value.account_ids) ||
          value.account_ids.some(a => typeof a !== 'string')))) {
      throw new Error('provider_endpoint_mismatch');
    }
    return value;
  };
  const existing = await inspect();
  const missing = required.filter(e => !existing.trigger_events.includes(e));
  if (!apply) return { event_count: existing.trigger_events.length, missing };
  if (missing.length) {
    await patch({
      trigger_events: [...new Set([...existing.trigger_events, ...required])],
      ...(Array.isArray(existing.account_ids) ? { account_ids: existing.account_ids } : {}),
    });
  }
  const confirmed = missing.length ? await inspect() : existing;
  if ([...existing.trigger_events, ...required].some(e => !confirmed.trigger_events.includes(e)) ||
      JSON.stringify([...(existing.account_ids ?? [])].sort()) !==
      JSON.stringify([...(confirmed.account_ids ?? [])].sort())) {
    throw new Error('provider_verification_failed');
  }
  await persist(confirmed.trigger_events);
  return { event_count: confirmed.trigger_events.length, added: missing };
}
