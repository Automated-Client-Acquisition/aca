import { assertEquals } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import { toPlusVibeAccount, type AcaMailboxRow } from './plusvibe-mailboxes.ts';

const mb = (over: Partial<AcaMailboxRow> = {}): AcaMailboxRow => ({
  id: 'm1',
  email_address: 'Jane@Example.com',
  display_name: 'Jane Q Doe',
  first_name: null,
  last_name: null,
  connection_type: 'smtp',
  daily_limit: 40,
  metadata: { imap_host: 'imap.example.com', imap_port: 993 },
  ...over,
});
const creds = { smtp_host: 'smtp.example.com', smtp_port: 465, smtp_username: 'jane@example.com', smtp_password: 'pw' };

Deno.test('maps an SMTP mailbox, IMAP login falls back to SMTP login', () => {
  const r = toPlusVibeAccount(mb(), creds, { enableWarmup: true });
  if (!r.ok) throw new Error(r.reason);
  assertEquals(r.account.email, 'jane@example.com');
  assertEquals([r.account.first_name, r.account.last_name], ['Jane', 'Q Doe']);
  assertEquals([r.account.username, r.account.password], ['jane@example.com', 'pw']);
  assertEquals([r.account.imap_host, r.account.imap_port, r.account.smtp_port], ['imap.example.com', 993, 465]);
  assertEquals(r.account.daily_limit, 40);
  assertEquals([r.account.enable_warmup, r.account.warmup_daily_limit, r.account.enable_warmup_rampup], ['yes', 20, 'yes']);
  assertEquals(r.account.min_interval, 5);
});

Deno.test('explicit names, limits and warmup off', () => {
  const r = toPlusVibeAccount(mb({ first_name: 'J', last_name: 'D' }), creds, { enableWarmup: false, dailyLimit: 15, minInterval: 1 });
  if (!r.ok) throw new Error(r.reason);
  assertEquals([r.account.first_name, r.account.last_name, r.account.daily_limit, r.account.min_interval], ['J', 'D', 15, 2]);
  assertEquals(r.account.enable_warmup, 'no');
  assertEquals('warmup_daily_limit' in r.account, false);
});

Deno.test('M365 without IMAP host uses Outlook IMAP', () => {
  const r = toPlusVibeAccount(mb({ connection_type: 'm365', metadata: {} }), { ...creds, smtp_host: 'smtp.office365.com', smtp_port: 587 }, { enableWarmup: false });
  if (!r.ok) throw new Error(r.reason);
  assertEquals([r.account.imap_host, r.account.imap_port], ['outlook.office365.com', 993]);
});

Deno.test('refuses mailboxes PlusVibe could not use', () => {
  assertEquals(toPlusVibeAccount(mb(), null, { enableWarmup: false }).ok, false);
  assertEquals(toPlusVibeAccount(mb(), { ...creds, smtp_password: '' }, { enableWarmup: false }).ok, false);
  assertEquals(toPlusVibeAccount(mb({ metadata: {} }), creds, { enableWarmup: false }).ok, false);
});
