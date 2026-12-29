import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { captionLength, checkPost, findGhlTwins, linkedInTarget, normPlatform, type TwinCandidate } from './scheduler-api.ts';

Deno.test('normPlatform folds the platform aliases', () => {
  assertEquals(normPlatform('X'), 'twitter');
  assertEquals(normPlatform('googlebusiness'), 'google');
  assertEquals(normPlatform('Instagram'), 'instagram');
});

Deno.test('captionLength counts X links as 23 and emoji as 2', () => {
  assertEquals(captionLength('twitter', 'hi https://example.com/a/very/long/path'), 3 + 23);
  assertEquals(captionLength('twitter', '🔥'), 2);
  assertEquals(captionLength('linkedin', '🔥'), 2); // UTF-16 length, as LinkedIn counts
});

Deno.test('checkPost flags what would fail, like the composer', () => {
  const none = { images: [], video: null };
  assertEquals(checkPost(['instagram'], { instagram: 'Hello' }, none).map((i) => i.message), ['Instagram needs a picture or video']);
  assertEquals(checkPost(['linkedin'], { linkedin: '' }, none).length, 1);
  assertEquals(checkPost(['twitter'], { twitter: 'x'.repeat(281) }, none)[0].message, 'X: 1 characters over the 280 limit');
  assertEquals(checkPost(['tiktok'], { tiktok: 'a' }, { images: ['https://a/1.png', 'https://a/2.png'], video: null })[0].message, 'TikTok takes one video or one picture. Several pictures fail.');
  assertEquals(checkPost(['instagram'], { instagram: 'ok' }, { images: ['https://a/1.png'], video: null }), []);
});

// GHL ids look like <ghl account>_<location>_<LinkedIn page id>_page (or _<member id>_profile).
const ghl = (id: string, platform: string, name: string): TwinCandidate => ({ id: `65aa_Loc1_${id}`, platform, name, provider: 'ghl' });
const native = (target: string, name: string, account = '00000000-0000-4000-8000-000000000001'): TwinCandidate =>
  ({ id: `unipile:${account}:${target}`, platform: 'linkedin', name, provider: 'linkedin_native' });

Deno.test('linkedInTarget reads the page or profile out of GHL and native ids', () => {
  assertEquals(linkedInTarget('00123456_demo_10000003_page'), '10000003');
  assertEquals(linkedInTarget('00123456_demo_example_JS_profile'), 'profile');
  assertEquals(linkedInTarget('unipile:00000000-0000-4000-8000-000000000001:10000003'), '10000003');
  assertEquals(linkedInTarget('unipile:00000000-0000-4000-8000-000000000001:profile'), 'profile');
  assertEquals(linkedInTarget('00234567_demo_10000000000000005'), null);
});

Deno.test('findGhlTwins: a GHL LinkedIn page is replaced by the native page with the same page id, never by name', () => {
  const twins = findGhlTwins([
    native('100000001', 'Automated Client Acquisition'),
    native('100000002', 'Automated Client Acquisition'),
    ghl('100000001_page', 'linkedin', 'Automated Client Acquisition'),
    ghl('100000002_page', 'linkedin', 'Automated Client Acquisition'),
    // Same name as a native page, but a page the native account does not manage: kept.
    ghl('999_page', 'linkedin', 'Automated Client Acquisition'),
  ]);
  assertEquals(twins, {
    '65aa_Loc1_100000001_page': 'unipile:00000000-0000-4000-8000-000000000001:100000001',
    '65aa_Loc1_100000002_page': 'unipile:00000000-0000-4000-8000-000000000001:100000002',
  });
});

Deno.test('findGhlTwins: a GHL LinkedIn profile is replaced by the one native profile with its name', () => {
  assertEquals(findGhlTwins([native('profile', 'Alex Example'), ghl('example_JS_profile', 'linkedin', 'alex example ')]), {
    '65aa_Loc1_example_JS_profile': 'unipile:00000000-0000-4000-8000-000000000001:profile',
  });
  // Not sure which one: two native profiles, or two GHL profiles, with the name.
  const other = '00000000-0000-4000-8000-000000000002';
  assertEquals(findGhlTwins([native('profile', 'Sam Lee'), native('profile', 'Sam Lee', other), ghl('aa_profile', 'linkedin', 'Sam Lee')]), {});
  assertEquals(findGhlTwins([native('profile', 'Sam Lee'), ghl('aa_profile', 'linkedin', 'Sam Lee'), ghl('bb_profile', 'linkedin', 'Sam Lee')]), {});
  // A page never stands in for a profile, nor a profile for a page.
  assertEquals(findGhlTwins([native('10000003', 'Sam Lee'), ghl('aa_profile', 'linkedin', 'Sam Lee')]), {});
  assertEquals(findGhlTwins([native('profile', 'Acme'), ghl('10000003_page', 'linkedin', 'Acme')]), {});
});

Deno.test('findGhlTwins: Zernio twins still match on channel and handle or name; other accounts stay', () => {
  const twins = findGhlTwins([
    { id: 'zernio:6aeb', platform: 'instagram', name: 'Demo Studio', username: 'demo.studio', provider: 'zernio' },
    ghl('10000000000000004', 'instagram', 'demo.studio'),
    ghl('000exampleaccount000001', 'tiktok', 'demo.studio'),
    ghl('10000003_page', 'linkedin', 'AI for Sales and Marketing'),
    { id: 'f8abac64', platform: 'twitter', name: 'Alex', username: 'alex_example', provider: 'x' },
  ]);
  assertEquals(twins, { '65aa_Loc1_10000000000000004': 'zernio:6aeb' });
});
