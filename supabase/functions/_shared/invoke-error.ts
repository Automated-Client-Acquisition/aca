/**
 * supabase.functions.invoke() reports every non-2xx response as the generic
 * "Edge Function returned a non-2xx status code". The callee's real reason is
 * in the response body; error.context is the raw Response. Server-side twin of
 * src/lib/supabase-functions.ts.
 */

export interface InvokeErrorDetail {
  message: string;
  status?: number;
  /** The callee's `retry_after_seconds` (e.g. publish-to-linkedin on a Unipile rate limit). */
  retryAfterSeconds?: number;
}

/**
 * Seconds to wait, read from a rate-limit message such as Unipile's
 * "We only allow 100 requests. Retry in 20 hours." Null when the message names no wait.
 */
export function retryAfterFromMessage(message: string): number | null {
  const m = /retry in (\d+(?:\.\d+)?)\s*(second|sec|minute|min|hour|hr|day)s?\b/i.exec(message);
  if (!m) return null;
  const unit = m[2].toLowerCase();
  const scale = unit.startsWith('d') ? 86400 : unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
  return Math.round(Number(m[1]) * scale);
}

function pickMessage(body: any): string | null {
  const candidates = [body?.error_message, body?.error, body?.message, body?.error?.message];
  const hit = candidates.find((c) => typeof c === 'string' && c.trim());
  return hit ? hit.trim() : null;
}

export async function readInvokeError(error: unknown): Promise<InvokeErrorDetail> {
  const fallback = (error as { message?: string } | null)?.message || 'Unknown error';
  const context = (error as { context?: any } | null)?.context;
  if (!context || typeof context.text !== 'function' || typeof context.status !== 'number') {
    return { message: fallback };
  }

  let message = fallback;
  let retryAfterSeconds: number | undefined;
  try {
    const text = (await context.text()).trim();
    if (text) {
      try {
        const body = JSON.parse(text);
        message = pickMessage(body) ?? text;
        const wait = body?.retry_after_seconds;
        if (typeof wait === 'number' && Number.isFinite(wait) && wait >= 0) retryAfterSeconds = wait;
      } catch {
        message = text; // not JSON
      }
    }
  } catch {
    // Body already consumed or unreadable; keep the generic message.
  }

  return { message: message.slice(0, 1000), status: context.status, ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}) };
}

/** 4xx (bar timeout/rate limit) will fail the same way again; retrying is noise. */
export function isRetryableStatus(status?: number): boolean {
  return status === undefined || status >= 500 || status === 408 || status === 429;
}
