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
const native = (target: string, name: string, account = 'e9b18763-2669-4541-9ff2-7d9ec5cf9c77'): TwinCandidate =>
  ({ id: `unipile:${account}:${target}`, platform: 'linkedin', name, provider: 'linkedin_native' });

Deno.test('linkedInTarget reads the page or profile out of GHL and native ids', () => {
  assertEquals(linkedInTarget('67154d44_M6wn_80761922_page'), '80761922');
  assertEquals(linkedInTarget('67154d44_M6wn_amK0Qry_JS_profile'), 'profile');
  assertEquals(linkedInTarget('unipile:e9b18763-2669-4541-9ff2-7d9ec5cf9c77:80761922'), '80761922');
  assertEquals(linkedInTarget('unipile:e9b18763-2669-4541-9ff2-7d9ec5cf9c77:profile'), 'profile');
  assertEquals(linkedInTarget('65bf98_M6wn_17841461431051665'), null);
});

Deno.test('findGhlTwins: a GHL LinkedIn page is replaced by the native page with the same page id, never by name', () => {
  const twins = findGhlTwins([
    native('111887297', 'Automated Client Acquisition'),
    native('136944060', 'Automated Client Acquisition'),
    ghl('111887297_page', 'linkedin', 'Automated Client Acquisition'),
    ghl('136944060_page', 'linkedin', 'Automated Client Acquisition'),
    // Same name as a native page, but a page the native account does not manage: kept.
    ghl('999_page', 'linkedin', 'Automated Client Acquisition'),
  ]);
  assertEquals(twins, {
    '65aa_Loc1_111887297_page': 'unipile:e9b18763-2669-4541-9ff2-7d9ec5cf9c77:111887297',
    '65aa_Loc1_136944060_page': 'unipile:e9b18763-2669-4541-9ff2-7d9ec5cf9c77:136944060',
  });
});

Deno.test('findGhlTwins: a GHL LinkedIn profile is replaced by the one native profile with its name', () => {
  assertEquals(findGhlTwins([native('profile', 'Cedric Seguela'), ghl('amK0Qry_JS_profile', 'linkedin', 'cedric seguela ')]), {
    '65aa_Loc1_amK0Qry_JS_profile': 'unipile:e9b18763-2669-4541-9ff2-7d9ec5cf9c77:profile',
  });
  // Not sure which one: two native profiles, or two GHL profiles, with the name.
  const other = 'a0b1c2d3-0000-4000-8000-000000000000';
  assertEquals(findGhlTwins([native('profile', 'Sam Lee'), native('profile', 'Sam Lee', other), ghl('aa_profile', 'linkedin', 'Sam Lee')]), {});
  assertEquals(findGhlTwins([native('profile', 'Sam Lee'), ghl('aa_profile', 'linkedin', 'Sam Lee'), ghl('bb_profile', 'linkedin', 'Sam Lee')]), {});
  // A page never stands in for a profile, nor a profile for a page.
  assertEquals(findGhlTwins([native('80761922', 'Sam Lee'), ghl('aa_profile', 'linkedin', 'Sam Lee')]), {});
  assertEquals(findGhlTwins([native('profile', 'Acme'), ghl('80761922_page', 'linkedin', 'Acme')]), {});
});

Deno.test('findGhlTwins: Zernio twins still match on channel and handle or name; other accounts stay', () => {
  const twins = findGhlTwins([
    { id: 'zernio:6aeb', platform: 'instagram', name: 'Big Money Genius', username: 'big.moneygenius', provider: 'zernio' },
    ghl('17841466648160611', 'instagram', 'big.moneygenius'),
    ghl('000EZBHa8fFbk0I0mIGucus7', 'tiktok', 'big.moneygenius'),
    ghl('80761922_page', 'linkedin', 'AI for Sales and Marketing'),
    { id: 'f8abac64', platform: 'twitter', name: 'Cedric', username: 'flyingCedSeg', provider: 'x' },
  ]);
  assertEquals(twins, { '65aa_Loc1_17841466648160611': 'zernio:6aeb' });
});
