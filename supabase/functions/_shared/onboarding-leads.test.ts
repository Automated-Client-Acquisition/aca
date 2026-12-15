import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import type { PeoplePage } from './data-tables.ts';
import { collectOnboardingCandidates, rankFit, saveMessage, searchQualifiedOnboardingLeads, writeOneMessage, writerContext } from './onboarding-leads.ts';

function page(ids: number[], nextCursor: string | null, total = 400): PeoplePage {
  return {
    rows: ids.map((emp_id) => ({ emp_id })),
    total,
    nextCursor,
    hasMore: nextCursor !== null,
    creditsUsed: 0,
  };
}

Deno.test('onboarding scans four pages, keeping unique candidates and using the provider cursor', async () => {
  const requests: Array<{ perPage: number; page: number; cursor?: string }> = [];
  const candidates = await collectOnboardingCandidates(page([1, 2], 'next-2'), (options) => {
    requests.push(options);
    return Promise.resolve(page([options.page, options.page + 1], `next-${options.page + 1}`));
  });

  assertEquals(requests, [
    { perPage: 100, page: 2, cursor: 'next-2' },
    { perPage: 100, page: 3, cursor: 'next-3' },
    { perPage: 100, page: 4, cursor: 'next-4' },
  ]);
  assertEquals(candidates.map((candidate) => candidate.emp_id), [1, 2, 3, 4, 5]);
});

Deno.test('onboarding falls back to page numbers and stops when the provider repeats the page', async () => {
  const pages: number[] = [];
  const candidates = await collectOnboardingCandidates(page([1, 2], null), (options) => {
    pages.push(options.page);
    return Promise.resolve(page([1, 2], null));
  });

  assertEquals(pages, [2]);
  assertEquals(candidates.map((candidate) => candidate.emp_id), [1, 2]);
});

Deno.test('onboarding coalesces the same LinkedIn profile under different provider IDs', async () => {
  const first = {
    ...page([], 'next'),
    rows: [{ emp_id: 1, employee_linkedin: 'https://www.linkedin.com/in/contact-one/' }],
  };
  const second = {
    ...page([3], null, 3),
    rows: [
      { emp_id: 2, employee_linkedin: 'https://linkedin.com/in/CONTACT-ONE?source=profile' },
      { emp_id: 3, employee_linkedin: 'https://linkedin.com/in/contact-two' },
    ],
  };
  const candidates = await collectOnboardingCandidates(first, () => Promise.resolve(second));
  assertEquals(candidates.map((candidate) => candidate.emp_id), [1, 3]);
});

Deno.test('onboarding follows an advancing cursor through a duplicate page', async () => {
  const candidates = await collectOnboardingCandidates(page([1], 'next-2'), ({ page: number }) =>
    Promise.resolve(number === 2 ? page([1], 'next-3') : page([2], null, 2)));
  assertEquals(candidates.map((candidate) => candidate.emp_id), [1, 2]);
});

Deno.test('onboarding tries the next numbered page after a full result with no pagination metadata', async () => {
  const first = { ...page(Array.from({ length: 100 }, (_, index) => index + 1), null), total: null };
  const candidates = await collectOnboardingCandidates(first, ({ page: number }) => {
    assertEquals(number, 2);
    return Promise.resolve(page([101], null, 101));
  });
  assertEquals(candidates.length, 101);
});

const icp = { id: 'icp', name: 'Buyer', summary: 'Heads of marketing at online retailers', pains: [], desires: [] };
const leads = [{ title: 'Marketing head' }, { title: 'Sales director' }, { title: 'Marketing assistant' }];

Deno.test('onboarding cannot qualify a missing or excluded role and does not exclude word fragments', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(Response.json({
    data: [
      { emp_id: 1, title: 'N/A' },
      { emp_id: 2, title: 'Marketing Intern' },
      { emp_id: 3, title: 'Head of International Marketing' },
    ],
    meta: { total: 80, credits_used: 0 },
  }));
  try {
    const result = await searchQualifiedOnboardingLeads({
      key: 'stub',
      base: { title: { include: ['Head of Marketing'], exclude: ['Intern'] } },
      icp: { ...icp, industry: 'Retail' },
      seller: {},
      llm: (prompt) => {
        assertEquals(prompt.includes('Marketing Intern'), false);
        assertEquals(prompt.includes('Head of International Marketing'), true);
        assertEquals(prompt.includes('Industries: Retail'), true);
        return Promise.resolve('{"L0":8}');
      },
    });
    assertEquals(result.rows.map((row) => row.emp_id), [3]);
    assertEquals([result.candidatesReviewed, result.candidatesScored, result.screeningIncomplete], [3, 1, false]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test('fit scoring distinguishes missing scores from a valid zero', async () => {
  assertEquals(await rankFit(() => Promise.resolve('{"L1":0,"L0":8,"2":10,"L2":100}'), icp, {}, leads), [8, 0, null]);
  assertEquals(await rankFit(() => Promise.resolve('{"L0":9}'), icp, {}, [leads[0]]), [9]);
});

Deno.test('fit scoring supplies homepage evidence for the matching company only', async () => {
  const rows = [
    { title: 'Marketing head', company_url: 'https://www.one.com/' },
    { title: 'Marketing head', company_url: 'two.com' },
  ];
  const evidence = new Map([['one.com', 'A specialist online homeware shop.']]);
  const scores = await rankFit((prompt) => {
    const first = prompt.split('\n').find((line) => line.startsWith('L0:')) ?? '';
    const second = prompt.split('\n').find((line) => line.startsWith('L1:')) ?? '';
    assertEquals(first.includes('A specialist online homeware shop.'), true);
    assertEquals(second.includes('Homepage excerpt'), false);
    return Promise.resolve('{"L0":8,"L1":5}');
  }, icp, {}, rows, evidence);
  assertEquals(scores, [8, 5]);
});

Deno.test('a failed qualification returns an error instead of presenting unscored leads as matches', async () => {
  await assertRejects(() => rankFit(() => Promise.resolve('{}'), icp, {}, leads), Error, 'Could not qualify');
});

const writer = writerContext({ scrapedSite: 'We provide marketing reporting software for retail teams.' }, icp);
const buyer = { title: 'Marketing director', company_name: 'Cookware Co', industry: 'Retail', employee_count: 40, city: 'Leeds', country_code: 'GB' };
const unsupportedFit = 'Their team struggles with too many disconnected outreach tools.';
const draftFor = (company_evidence: string) => JSON.stringify({
  why_they_fit: unsupportedFit,
  company_evidence,
  subject: 'reporting for retail teams',
  opening_email: 'Hi Taylor,\n\nWe provide marketing reporting software for retail teams. Would an example dashboard be useful?',
  linkedin_note: 'Hi Taylor, I work on marketing reporting for retail teams and would like to connect.',
});

Deno.test('the draft rationale uses recorded fields when no website evidence is available', async () => {
  const { fields } = await writeOneMessage(() => Promise.resolve(draftFor(unsupportedFit)), writer, buyer, '');
  assertEquals(fields['Why they fit'], 'Marketing director at Cookware Co · Retail · Company size 40 · Leeds, GB');
  assertEquals(fields.fit_rationale_grounded, true);
});

Deno.test('a nonliteral proposal cannot become a site-backed claim or mark an empty rationale as grounded', async () => {
  const site = 'We sell cookware from local makers.';
  const { fields } = await writeOneMessage(() => Promise.resolve(draftFor('We sell luxury cookware from local makers.')), writer, {}, site);
  assertEquals(fields['Why they fit'], '');
  assertEquals(fields.fit_rationale_grounded, undefined);
});

Deno.test('a direct rewrite does not carry a legacy fit claim forward as evidence', async () => {
  let calls = 0;
  const { fields } = await writeOneMessage((prompt) => {
    calls += 1;
    assertEquals(prompt.includes(unsupportedFit), false);
    assertEquals(prompt.includes('make a direct offer for their recorded role'), true);
    return Promise.resolve(draftFor(''));
  }, writer, buyer, '', { style: 'direct', previous: { why_they_fit: unsupportedFit } });
  assertEquals(calls, 1);
  assertEquals(fields.fit_rationale_grounded, true);
});

Deno.test('only a bounded verbatim company-site excerpt is appended and marked as grounded on save', async () => {
  const excerpt = 'We sell cookware from independent local makers.';
  const { fields } = await writeOneMessage(() => Promise.resolve(draftFor(excerpt)), writer, buyer, `About our shop\n${excerpt}\nContact the team`);
  assertEquals(fields['Why they fit'], `Marketing director at Cookware Co · Retail · Company size 40 · Leeds, GB. On its website, the company writes “${excerpt}”`);
  let saved: unknown;
  const client = {
    rpc: (_type: string, payload: { p_updates: Array<{ meta: { ob_why_fit: unknown } }> }) => {
      saved = payload.p_updates[0].meta.ob_why_fit;
      return Promise.resolve({ error: null });
    },
  } as unknown as Parameters<typeof saveMessage>[0];
  await saveMessage(client, 'list', 1, fields);
  assertEquals((saved as { fit_rationale_grounded?: boolean }).fit_rationale_grounded, true);

  const longExcerpt = excerpt.repeat(4);
  const { fields: ungrounded } = await writeOneMessage(() => Promise.resolve(draftFor(longExcerpt)), writer, {}, longExcerpt);
  assertEquals(ungrounded['Why they fit'], '');
  await saveMessage(client, 'list', 1, ungrounded);
  assertEquals((saved as { fit_rationale_grounded?: boolean }).fit_rationale_grounded, false);
});
