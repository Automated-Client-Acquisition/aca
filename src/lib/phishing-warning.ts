/**
 * Set on crm_conversations.metadata.phishing_warning by the
 * detect-compromised-senders edge function (and on crm_messages.metadata.phishing).
 * dismiss_phishing_warning() adds dismissed_at / dismissed_by to both.
 */
export interface PhishingWarningData {
  kind: "hacked_mailbox" | "impersonation" | "scam";
  score?: number;
  reasons?: string[];
  lure_hosts?: string[];
  message_id?: string;
  detected_at?: string;
  dismissed_at?: string;
}

function activeVerdict(value: unknown): PhishingWarningData | null {
  if (!value || typeof value !== "object") return null;
  const verdict = value as Record<string, unknown>;
  if (verdict.dismissed_at) return null;
  const kind = verdict.kind;
  if (kind !== "hacked_mailbox" && kind !== "impersonation" && kind !== "scam") return null;
  return verdict as unknown as PhishingWarningData;
}

/** The conversation's warning, unless someone marked it "not phishing". */
export function getPhishingWarning(metadata: unknown): PhishingWarningData | null {
  if (!metadata || typeof metadata !== "object") return null;
  return activeVerdict((metadata as Record<string, unknown>).phishing_warning);
}

/** True when a single message carries an undismissed phishing verdict. */
export function isFlaggedMessage(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object") return false;
  return activeVerdict((metadata as Record<string, unknown>).phishing) !== null;
}
