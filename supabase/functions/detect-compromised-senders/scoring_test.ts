// deno test supabase/functions/detect-compromised-senders/scoring_test.ts
import { assert, assertEquals, assertFalse } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  analyzeContent,
  baseSubject,
  isLookalikeDomain,
  registrableDomain,
  threadIdsPointAtOwnDomain,
  verdictFor,
} from './scoring.ts';

const OWN = new Set(['fastdealsai.com', 'clientbank.net']);

function verdict(
  sender: string,
  subject: string,
  html: string,
  opts: { notReply?: boolean; firstContact?: boolean; emailed?: boolean; fromName?: string } = {},
) {
  const analysis = analyzeContent({ senderEmail: sender, fromName: opts.fromName ?? '', subject, html, ownDomains: OWN });
  return verdictFor({
    analysis,
    senderEmail: sender,
    notReply: opts.notReply ?? true,
    firstContact: opts.firstContact ?? true,
    orgEmailedSender: opts.emailed ?? false,
  });
}

Deno.test('hacked mailbox: proposal lure on a free site builder', () => {
  const v = verdict(
    'dpalmeri@frigidairllc.com',
    'Frigid Air LLC Proposal For Review',
    '<div>On behalf of Frigid Air LLC, I\'ve just sent you a Proposal for your Review and signature!</div><a href="https://dz8fd.draftium.site/">https://dz8fd.draftium.site/</a>',
  );
  assert(v.flagged);
  assertEquals(v.kind, 'hacked_mailbox');
  assertEquals(v.lure_hosts[0], 'dz8fd.draftium.site');
});

Deno.test('impersonation: lookalike link domain', () => {
  const v = verdict(
    'simon@lanceapartner.com',
    '[IMPORTANT] Lancea Partners',
    'Please review the attached secured PDF documents issued on behalf of Lancea Partners. <a href="http://bbwl93m.lanceapartners.org">View</a>',
  );
  assert(v.flagged);
  assertEquals(v.kind, 'impersonation');
});

Deno.test('lure domain pasted as plain text with the sender brand in the subdomain', () => {
  const v = verdict(
    'declan@elatestaff.co.uk',
    'Elate Staffing Solutions - ELA-271026-113',
    'Please find enclosed the documents for your review. If you are having trouble opening the attachment, copy and paste link to view it in your web browser: elatestaffingsolutionsdocx.kalvutiren.com',
    { emailed: true },
  );
  assert(v.flagged);
  assertEquals(v.kind, 'hacked_mailbox');
  assert(v.lure_hosts.includes('elatestaffingsolutionsdocx.kalvutiren.com'));
});

Deno.test('the business saying its mailbox was compromised is flagged', () => {
  const v = verdict(
    'declan@elatestaff.co.uk',
    'Important: Email Security Alert',
    'Hi all, My email account was compromised earlier this morning. Please delete any emails you may have received from me. Do not click on any links.',
    { firstContact: false },
  );
  assert(v.flagged);
  assertEquals(v.kind, 'hacked_mailbox');
});

Deno.test('free-mail sender is a scam', () => {
  const v = verdict(
    'susannekaah@gmx.net',
    'Attention required: funds disbursement_notice',
    'Your funds disbursement is ready. <a href="https://zoffry.qpon/x">View document</a> <a href="https://www.adexcorp.com">x</a>',
  );
  assert(v.flagged);
  assertEquals(v.kind, 'scam');
});

Deno.test('newsletter with an unsubscribe link is not flagged', () => {
  const v = verdict(
    'roxana@news.betterlaunch.co',
    'This week\'s indie launches',
    'Action required: see the launches <a href="https://tracker.example.com/x">read</a> <a href="https://news.betterlaunch.co/unsubscribe">Unsubscribe</a>',
  );
  assertFalse(v.flagged);
});

Deno.test('newsletter is still flagged when it carries a hard signal', () => {
  const v = verdict(
    'admin@laneandorourke.com.au',
    'Closing edocument FY2026 Status',
    'Review and sign the eDocument <a href="https://mibc-fr-10.mailinblack.com/x">Open</a> <a href="https://x.com/unsubscribe">Unsubscribe</a>',
  );
  assert(v.flagged);
});

Deno.test('warmup-style chatter without links is not flagged', () => {
  const v = verdict(
    'info@antoninoprosceniotranslation.com',
    'Question Regarding Cacao Services',
    'There might be a need for a more detailed review of the recent metrics from Cacao. What do you view as the most significant opportunity for growth?',
  );
  assertFalse(v.flagged);
});

Deno.test('a genuine reply with a document portal in the signature is not flagged', () => {
  const v = verdict(
    'john@jmjltd-cpa.com',
    'Re: 2 calls on us',
    'No, thank you. John M. James, CPA www.jmjltd-cpa.com Secure Document Portal: <a href="https://www.encyro.com/jmjltd-cpa">https://www.encyro.com/jmjltd-cpa</a>',
    { notReply: false, emailed: true },
  );
  assertFalse(v.flagged);
});

Deno.test('a cold pitch with a site-builder link but no lure is not flagged', () => {
  const v = verdict(
    'nora@agency.example',
    'Quick idea for your site',
    'Hi, we redesigned a site like yours, have a look: <a href="https://demo.webflow.io">demo</a>',
    { notReply: true, firstContact: true },
  );
  // 3 (abuse) + 1 (foreign) + 1 (not reply) + 1 (first) clears the score, but there is no lure.
  assert(v.score >= 5);
  assertFalse(v.flagged);
});

Deno.test('same brand on another TLD is not a lookalike', () => {
  assertFalse(isLookalikeDomain('webinarjam.com', 'webinarjam.net'));
  assertFalse(isLookalikeDomain('valentinchambraud.com', 'valentin-chambraud.com'));
  assert(isLookalikeDomain('lanceapartners.org', 'lanceapartner.com'));
});

Deno.test('helpers', () => {
  assertEquals(registrableDomain('mibc-fr-10.mailinblack.com'), 'mailinblack.com');
  assertEquals(registrableDomain('www.elatestaff.co.uk'), 'elatestaff.co.uk');
  assertEquals(baseSubject('RE: Re: Fwd: 2 calls on us'), '2 calls on us');
  assert(threadIdsPointAtOwnDomain(['8693c8ab@fastdealsai.com-alert'], OWN));
  assertFalse(threadIdsPointAtOwnDomain(['IA0PR20MB5705@IA0PR20MB5705.namprd20.prod.outlook.com'], OWN));
});
