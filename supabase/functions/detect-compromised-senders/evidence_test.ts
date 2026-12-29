// deno test supabase/functions/detect-compromised-senders/evidence_test.ts
import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { resolveHref } from './scoring.ts';
import {
  bodyExcerpt,
  buildEvidence,
  cleanContactName,
  makeRedactor,
  findLureUrl,
  hmacSigner,
  MAX_TOKEN_CHARS,
  phishCardToken,
  phishDateLabel,
  pickLureHost,
  signPhishCard,
} from './evidence.ts';

const b64urlJson = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

Deno.test('phish date is day + short month in UTC, no year', () => {
  assertEquals(phishDateLabel('2026-11-12T15:54:08Z'), '12 Nov');
  assertEquals(phishDateLabel('2026-11-12T23:30:00-05:00'), '13 Nov');
  assertEquals(phishDateLabel('not a date'), '');
});

Deno.test('Mailinblack → Trend Micro → real lure', () => {
  const inner = 'https://ddec1-0-en-ctp.trendmicro.com/wis/clicktime/v1/query?url=https%3a%2f%2fjaincogroup.in%2fsales&umid=1&auth=x';
  const href = `https://mibc-fr-10.mailinblack.com/securelink/?url=https://ddec1-0-en-ctp.trendmicro.com&amp;key=${b64urlJson({ lang: 'FR', url: inner, token: 't' })}`;
  const u = resolveHref(href);
  assertEquals(u?.href, 'https://jaincogroup.in/sales');
  assertEquals(findLureUrl(`<a href="${href}">Review</a>`, 'jaincogroup.in'), 'https://jaincogroup.in/sales');
});

Deno.test('Mailinblack → Hornetsecurity ATP → real lure', () => {
  const inner = 'https://atpscan.global.hornetsecurity.com/?d=abc&f=def&i=&k=NOPo&s=123&u=https%3A%2F%2Fatcorp.com.au%2Fdata';
  const href = `https://mibc-fr-10.mailinblack.com/securelink/?url=https://atpscan.global.hornetsecurity.com&amp;key=${b64urlJson({ url: inner })}==`;
  assertEquals(resolveHref(href)?.href, 'https://atcorp.com.au/data');
});

Deno.test('lure host: the visible button, not bait links hidden in comments or images', () => {
  const html = `<!--[if mso]><v:roundrect href="https://my.netline.com/tradepub/?utm_source=bait_remarketing"></v:roundrect><![endif]-->
    <a href="https://www.jotform.com/uploads/team/sig.png"><img src="x"></a>
    <p>You received a document to review and sign.</p>
    <a href="https://gumpexinternationallogistics.com/acc">View &amp; Approve</a>
    <a href="https://www.examplecompany0.test/">examplecompany0.test</a>`;
  assertEquals(
    pickLureHost({
      html,
      senderEmail: 'person1@examplecompany0.test',
      lureHosts: ['my.netline.com', 'jotform.com', 'gumpexinternationallogistics.com'],
      ownDomains: new Set(),
    }),
    'gumpexinternationallogistics.com',
  );
});

Deno.test('lure host: not a link from the stolen thread pasted under the phish', () => {
  const html = `<div>You received a document to review and sign.</div><div><br></div>
    <div><a href="https://gumpexinternationallogistics.com/acc">View &amp; Approve</a></div><div><br></div>
    <div>Sent to scarlett@example.com</div><div><br></div>
    <div>Florida – an internal HR note from the stolen thread.</div>
    <div><b>From:</b> Jotform &lt;person2@jotform.com&gt;<br><b>Sent:</b> Wednesday, August 12, 2026</div>
    <div><a href="https://www.jotform.com/inbox/123">Open submission</a></div>`;
  const ev = buildEvidence({
    html, senderEmail: 'person1@examplecompany0.test', fromName: 'WorkFlow', subject: 'ATTN', receivedAt: '2026-10-21T23:34:55Z',
    lureHosts: ['jotform.com', 'gumpexinternationallogistics.com'], ownDomains: new Set(),
  });
  assertEquals(ev.lureHost, 'gumpexinternationallogistics.com');
  assertEquals(ev.lureUrl, 'https://gumpexinternationallogistics.com/acc');
  assertEquals(
    ev.payload.b,
    'You received a document to review and sign.\n\nView & Approve\n\nhttps://gumpexinternationallogistics.com/acc',
  );
});

Deno.test('lure host: the button before a pasted newsletter full of open redirects', () => {
  const html = `<p>You have been invited to review and approve the below document.</p>
    <p><a href="https://api.tellescope.com/r/zb0ADd4k8Y">View Document → </a></p><p>Contact us</p>
    <div>View job recommendations just for you</div>
    <a href="https://url.jobstreet.com/ss/c/u001.abc/4tx/h001.def">Senior Accountant</a>`;
  assertEquals(
    pickLureHost({ html, senderEmail: 'person3@examplecompany1.test', lureHosts: ['url.jobstreet.com', 'api.tellescope.com'], ownDomains: new Set() }),
    'api.tellescope.com',
  );
});

Deno.test('Outlook on the web: margin-spaced paragraphs, budget filled line by line', () => {
  const p = (t: string) => `<div style="margin-top:1em; margin-bottom:1em">${t}</div>`;
  const html = `<div>Good morning,</div><div><br></div>
    <div>On behalf of Davis Excavating, Inc., I am pleased to invite your company to submit a proposal for an upcoming project in your area.</div>
    <div>${p('Davis Excavating, Inc. is serving as the General Contractor for this project, and we welcome the opportunity to consider your company as a valued subcontractor or supplier. We believe your experience and expertise would be a great addition to the project and look forward to reviewing your competitive proposal.')}
    ${p('<b>Project Information:</b>')}<ul><li><b>Bid Due Date:</b> November 30, 2026, at 5:00 PM</li><li><b>Project Requirements:</b> Prevailing Wage</li></ul>
    ${p('Please review the attached bid documents carefully and submit your proposal no later than the deadline indicated above.')}
    ${p('Best regards,')}${p('Sarah')}</div>`;
  const out = bodyExcerpt(html, 'reviews.ellislaine.com', null);
  const paras = out.split('\n\n');
  assertEquals(paras[0], 'Good morning,');
  assert(paras[1].startsWith('On behalf of Davis Excavating'));
  assert(paras[2].startsWith('Davis Excavating, Inc. is serving'));
  assert(out.length <= 620, `excerpt ${out.length} chars`);
});

Deno.test('Google Docs share footer is cut', () => {
  const html = `<div>Tim shared a document</div><div><br></div><div><a href="https://graceforus.net/MON">OPEN</a></div><div><br></div>
    <div>Google LLC, 1600 Amphitheatre Parkway, Mountain View, CA 94043, USA</div>
    <div>You have received this email because person4@examplecompany2.test shared a document with you from Google Docs.</div>`;
  assertEquals(bodyExcerpt(html, 'graceforus.net', 'https://graceforus.net/MON'), 'Tim shared a document\n\nOPEN\n\nhttps://graceforus.net/MON');
});

Deno.test('text URL lure: own paragraph, stops after name and title', () => {
  const html = `<div>On behalf of&nbsp; Frigid Air LLC… I’ve just sent you a Proposal for your Review and signature!.</div>
    <div><br></div><div><a href="https://dz8fd.draftium.site/">https://dz8fd.draftium.site/</a></div><div><br></div>
    <div>Your insights are valuable, and I look forward to your feedback!.</div><div><br></div>
    <div>Thanks</div><div><br></div><div>Doug Palmeri</div><div>President</div><div>(609) 462-6241</div>
    <div>Notice of Confidentiality:</div><div>This e-mail may contain privileged and/or confidential information.</div>`;
  assertEquals(
    bodyExcerpt(html, 'dz8fd.draftium.site', 'https://dz8fd.draftium.site/'),
    'On behalf of Frigid Air LLC… I’ve just sent you a Proposal for your Review and signature!.\n\n' +
      'https://dz8fd.draftium.site/\n\n' +
      'Your insights are valuable, and I look forward to your feedback!.\n\n' +
      'Thanks\nDoug Palmeri\nPresident',
  );
});

Deno.test('bare domain inside a sentence is split onto its own paragraph', () => {
  const html = `<p>Good morning</p><p>&nbsp;</p><p>Please find enclosed the documents for your review.</p><p>&nbsp;</p>
    <p>If you are having trouble opening the attachment, you can alternatively copy and paste link to view it in your web browser:&nbsp;&nbsp; elatestaffingsolutionsdocx.kalvutiren.com</p>
    <p>&nbsp;</p><p>Kind Regards,</p><p>&nbsp;</p><p>Declan Guy</p><p>Director&nbsp;</p><p>&nbsp;</p><p>M: &nbsp;07377 534 698</p>
    <p>This e-mail and any files transmitted with it are confidential.</p>`;
  const host = 'elatestaffingsolutionsdocx.kalvutiren.com';
  assertEquals(findLureUrl(html, host), host);
  assertEquals(
    bodyExcerpt(html, host, host),
    'Good morning\n\nPlease find enclosed the documents for your review.\n\n' +
      'If you are having trouble opening the attachment, you can alternatively copy and paste link to view it in your web browser:\n\n' +
      `${host}\n\nKind Regards,\nDeclan Guy\nDirector`,
  );
});

Deno.test('linked button: the lure goes right after it; quoted thread and contact lines are cut', () => {
  const html = `<p>Good morning,</p><p>&nbsp;</p>
    <p>We’re getting in touch regarding an upcoming project with Aspen People and would like to invite you to submit a proposal.</p><p>&nbsp;</p>
    <p><a href="https://checkpoint-elearning.com/tender/view?id=9">Access Tender Documentation</a></p><p>&nbsp;</p>
    <p>We look forward to hearing from you and receiving your proposal.</p><p>&nbsp;</p>
    <p>Catriona Mackie</p><p>Director</p><p>person5@examplecompany3.test</p>
    <p>From: Catriona Mackie</p><p>Sent: Thursday, November 12, 2026 15:27</p><p>Internal note about fees</p>`;
  assertEquals(
    bodyExcerpt(html, 'checkpoint-elearning.com', 'https://checkpoint-elearning.com/tender/view?id=9'),
    'Good morning,\n\n' +
      'We’re getting in touch regarding an upcoming project with Aspen People and would like to invite you to submit a proposal.\n\n' +
      'Access Tender Documentation\n\nhttps://checkpoint-elearning.com/tender/view?id=9\n\n' +
      'We look forward to hearing from you and receiving your proposal.\n\nCatriona Mackie\nDirector',
  );
});

Deno.test('share notification: hidden preheader and the Microsoft 365 footer are dropped', () => {
  const html = `<div style="display:none">Important Document&#8203;&#8203;&#8203;</div>
    <table><tr><td>sam mcquade invited you to view a file</td></tr><tr><td>&nbsp;</td></tr>
    <tr><td>Here's the document that sam mcquade shared with you.</td></tr><tr><td>&nbsp;</td></tr>
    <tr><td><a href="https://exampletenant-my.sharepoint.com/:b:/g/personal/doc">Important Document</a></td></tr><tr><td>&nbsp;</td></tr>
    <tr><td>This email is generated through PANTERRAFINANCE's use of Microsoft 365.</td></tr></table>`;
  const host = 'exampletenant-my.sharepoint.com';
  const lure = findLureUrl(html, host);
  assertEquals(lure, 'https://exampletenant-my.sharepoint.com/:b:/g/personal/doc');
  assertEquals(
    bodyExcerpt(html, host, lure),
    `sam mcquade invited you to view a file\n\nHere's the document that sam mcquade shared with you.\n\nImportant Document\n\n${lure}`,
  );
});

Deno.test('signature matches the Node signer (cyberlead signPhishCard)', async () => {
  // Vector from Node: crypto.createHmac('sha256', 'test-secret').update(body).digest() over the same JSON.
  const payload = { v: 1 as const, e: 'a@b.co', s: 'Hi', d: '2026-11-12T15:54:08.000Z', b: 'Body', l: 'https://x.y/z', h: 'x.y' };
  const token = await signPhishCard(payload, hmacSigner('test-secret'));
  assertEquals(token, NODE_VECTOR);
});

Deno.test('token stays under the size cap and keeps the payload shape', async () => {
  const para = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt. ';
  const html = Array.from({ length: 12 }, () => `<p>${para.repeat(3)}</p><p>&nbsp;</p>`).join('');
  const ev = buildEvidence({
    html, senderEmail: 'x@acme.com', fromName: 'X Person', subject: 'S'.repeat(300),
    receivedAt: '2026-11-12T15:54:08Z', lureHosts: ['lure.example'], ownDomains: new Set(),
  });
  assert(ev.payload.b.length <= 620, `excerpt ${ev.payload.b.length} chars`);
  assertEquals(ev.payload.s.length, 200);
  assertEquals(ev.payload.n, 'X Person');
  const token = await phishCardToken(ev.payload, hmacSigner('secret'));
  assert(token.length <= MAX_TOKEN_CHARS, `token ${token.length} chars`);
  const body = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
  assertEquals(body.v, 1);
  assertEquals(body.e, 'x@acme.com');
});

const NODE_VECTOR = 'eyJ2IjoxLCJlIjoiYUBiLmNvIiwicyI6IkhpIiwiZCI6IjIwMjYtMTEtMTJUMTU6NTQ6MDguMDAwWiIsImIiOiJCb2R5IiwibCI6Imh0dHBzOi8veC55L3oiLCJoIjoieC55In0.1koxqsLh7QbPQpASnbdyexdlEJYRp4XVG0bme1xo9HE';

const ORG_DOMAINS = ['samplewidgets.test', 'demo-sales-ai.test', 'demo-consulting.test', 'acq.test'];

Deno.test('redaction: our addresses, greetings, brands and personas', () => {
  const redact = makeRedactor({
    senderEmail: 'person1@examplecompany0.test',
    senderName: 'WorkFlow Notifys',
    orgDomains: ORG_DOMAINS,
    persona: { email: 'person6@samplewidgets.test', firstName: 'Scarlett', lastName: 'White', displayName: 'Scarlett White' },
  });
  assertEquals(redact('Hello person6@samplewidgets.test,'), 'Hello there,');
  assertEquals(redact('Hello Scarlett!'), 'Hello there!');
  assertEquals(redact('Hi Chloe,\nYou have been invited'), 'Hi there,\nYou have been invited');
  assertEquals(redact('This message is intented for only person7@demo-sales-ai.test,'), 'This message is intented for only [our address],');
  assertEquals(redact('Samplewidgets Document Completion Team'), '[our company] Document Completion Team');
  assertEquals(
    redact('Closing edocument FY2026 Status Samplewidgets 2026-09-25T16:16:18.059Z REF507150'),
    'Closing edocument FY2026 Status [our company] 2026-09-25T16:16:18.059Z REF507150',
  );
  assertEquals(redact('Vendor Aging Reports – FY2026 Status Demo Sales Ai 2026-09-24'), 'Vendor Aging Reports – FY2026 Status [our company] 2026-09-24');
  assertEquals(redact('Document Invite copy samplewidgets.test Closing'), 'Document Invite copy [our company] Closing');
  assertEquals(redact('Sent for Scarlett White to sign'), 'Sent for [our company] to sign');
  // The hacked business's own address and words stay; a short brand label is not matched as a word.
  assertEquals(redact('Reply to person1@examplecompany0.test about the acq form'), 'Reply to person1@examplecompany0.test about the acq form');
});

Deno.test('redaction: the hacked person keeps a name a persona shares', () => {
  const redact = makeRedactor({
    senderEmail: 'person8@examplecompany4.test',
    senderName: 'Paul Busching',
    orgDomains: ORG_DOMAINS,
    persona: { email: 'person9@samplewidgets.test', firstName: 'Paul', lastName: 'Reed' },
  });
  assertEquals(redact('Best regards,\nPaul Busching\nPartner'), 'Best regards,\nPaul Busching\nPartner');
  assertEquals(redact('Prepared for Reed'), 'Prepared for [our company]');
});

Deno.test('card payload: nothing of ours left, lure stripped of its query', () => {
  const key = btoa('person6@samplewidgets.test').replace(/=+$/, '');
  const html = `<div>Samplewidgets Document Completion Team</div><div><br></div>
    <div>Hello person6@samplewidgets.test,</div><div>You received a document to review and sign.</div><div><br></div>
    <div><a href="https://gumpexinternationallogistics.com/acc/${key}?e=scarlett.white%40samplewidgets.test#scarlett">View &amp; Approve</a></div>`;
  const ev = buildEvidence({
    html, senderEmail: 'person1@examplecompany0.test', fromName: 'Samplewidgets Notify', receivedAt: '2026-10-21T23:34:55Z',
    subject: 'Closing edocument FY2026 Status Samplewidgets REF507150',
    lureHosts: ['gumpexinternationallogistics.com'], ownDomains: new Set(ORG_DOMAINS),
    persona: { email: 'person6@samplewidgets.test', firstName: 'Scarlett', lastName: 'White' },
  });
  const json = JSON.stringify(ev.payload).toLowerCase();
  for (const leak of ['samplewidgets', 'scarlett', 'demo-sales-ai', key.toLowerCase()]) assert(!json.includes(leak), `payload leaks ${leak}: ${json}`);
  assertEquals(ev.payload.l, 'https://gumpexinternationallogistics.com/acc/…');
  assertEquals(ev.subject, 'Closing edocument FY2026 Status [our company] REF507150');
  assertEquals(ev.payload.n, '[our company] Notify');
  assertEquals(
    ev.payload.b,
    '[our company] Document Completion Team\n\nHello there,\nYou received a document to review and sign.\n\nView & Approve\n\nhttps://gumpexinternationallogistics.com/acc/…',
  );
});

Deno.test('contact names from the phish display name', () => {
  const base = { senderEmail: 'person1@examplecompany0.test', company: null };
  assertEquals(cleanContactName({ ...base, firstName: 'WorkFlow', lastName: 'Notifys', fromName: 'WorkFlow Notifys' }), { firstName: null, lastName: null });
  assertEquals(cleanContactName({ ...base, firstName: 'Notification', lastName: null, fromName: 'Notification' }), { firstName: null, lastName: null });
  assertEquals(cleanContactName({ ...base, firstName: 'Noreply_System_Approval', lastName: null, fromName: 'Noreply_System_Approval' }), { firstName: null, lastName: null });
  assertEquals(cleanContactName({ ...base, firstName: 'sam', lastName: 'mcquade', fromName: 'sam mcquade' }), { firstName: 'Sam', lastName: 'Mcquade' });
  assertEquals(
    cleanContactName({ senderEmail: 'person10@examplecompany5.test', company: 'Davis Excavating', firstName: 'Davis', lastName: 'Excavating', fromName: 'Davis Excavating' }),
    { firstName: null, lastName: null },
  );
  // From a CSV import: left alone unless plainly fake; never re-cased.
  assertEquals(cleanContactName({ ...base, firstName: 'brian', lastName: 'Escue', fromName: 'Lanham Mechanical' }), { firstName: 'brian', lastName: 'Escue' });
  assertEquals(cleanContactName({ ...base, firstName: 'Info', lastName: null, fromName: 'Lanham Mechanical' }), { firstName: null, lastName: null });
});
