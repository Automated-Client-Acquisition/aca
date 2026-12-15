/**
 * ACA mailbox -> PlusVibe SMTP/IMAP account (POST /account/bulk-add-regular-accounts).
 * Pure: credentials are decrypted by the caller. Same fallbacks as mailbox-export
 * (IMAP login falls back to the SMTP login).
 */

import type { SMTPCredentials } from './smtp-client.ts';
import type { PlusVibeSmtpAccountInput } from './plusvibe-client.ts';

export interface AcaMailboxRow {
  id: string;
  email_address: string;
  display_name: string | null;
  first_name: string | null;
  last_name: string | null;
  connection_type: string | null;
  daily_limit: number | null;
  metadata: Record<string, unknown> | null;
}

export interface PushOptions {
  enableWarmup: boolean;
  warmupDailyLimit?: number;
  /** Campaign daily limit in PlusVibe; defaults to the mailbox's ACA daily limit. */
  dailyLimit?: number;
  /** Minutes between campaign emails (PlusVibe minimum 2). */
  minInterval?: number;
}

export type MappedAccount =
  | { ok: true; account: PlusVibeSmtpAccountInput }
  | { ok: false; reason: string };

function splitName(mb: AcaMailboxRow): { first: string; last: string } {
  if (mb.first_name || mb.last_name) return { first: (mb.first_name || '').trim(), last: (mb.last_name || '').trim() };
  const display = (mb.display_name || '').trim();
  if (display) {
    const [first, ...rest] = display.split(/\s+/);
    return { first, last: rest.join(' ') };
  }
  return { first: mb.email_address.split('@')[0], last: '' };
}

const port = (v: unknown, dflt: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : dflt;
};

export function toPlusVibeAccount(mb: AcaMailboxRow, creds: SMTPCredentials | null, opts: PushOptions): MappedAccount {
  if (!creds) return { ok: false, reason: 'no SMTP credentials stored (or they can no longer be decrypted)' };
  if (!creds.smtp_host || !creds.smtp_username || !creds.smtp_password) {
    return { ok: false, reason: 'incomplete SMTP credentials' };
  }
  const meta = mb.metadata || {};
  const isM365 = mb.connection_type === 'm365';
  const imapHost = creds.imap_host || (meta.imap_host as string) || (isM365 ? 'outlook.office365.com' : '');
  if (!imapHost) return { ok: false, reason: 'no IMAP host (PlusVibe needs IMAP to read replies)' };

  const { first, last } = splitName(mb);
  const daily = Math.max(1, Math.floor(opts.dailyLimit ?? mb.daily_limit ?? 30));
  return {
    ok: true,
    account: {
      first_name: first,
      last_name: last,
      email: mb.email_address.trim().toLowerCase(),
      daily_limit: daily,
      username: creds.imap_username || creds.smtp_username,
      password: creds.imap_password || creds.smtp_password,
      imap_host: imapHost,
      imap_port: port(creds.imap_port ?? meta.imap_port, 993),
      smtp_host: creds.smtp_host,
      smtp_username: creds.smtp_username,
      smtp_password: creds.smtp_password,
      smtp_port: port(creds.smtp_port ?? meta.smtp_port, 587),
      min_interval: Math.max(2, Math.floor(opts.minInterval ?? 5)),
      enable_warmup: opts.enableWarmup ? 'yes' : 'no',
      ...(opts.enableWarmup && {
        warmup_daily_limit: Math.max(1, Math.floor(opts.warmupDailyLimit ?? 20)),
        enable_warmup_rampup: 'yes' as const,
      }),
    },
  };
}
