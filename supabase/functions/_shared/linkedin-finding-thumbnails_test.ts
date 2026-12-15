import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { getLinkedInFindingThumbnails, linkedInThumbnailEmbed, parseLinkedInThumbnail } from './linkedin-finding-thumbnails.ts';

const slug = 'https://www.linkedin.com/posts/our-testing-post-activity-7533115643919835136-link';
const embed = 'https://www.linkedin.com/embed/feed/update/urn:li:activity:7533115643919835136?collapsed=1';
const post = 'https://media.licdn.com/dms/image/v2/run/feedshare-image-high-res/image?x=1';
const poster = 'https://media.licdn.com/dms/image/v2/run/videocover-high/image?x=1&y=2';

Deno.test('LinkedIn preview uses only the stored LinkedIn post URN and a fixed public embed host', () => {
  assertEquals(linkedInThumbnailEmbed(slug + '?tracking=disabled'), embed);
  assertEquals(linkedInThumbnailEmbed('https://fr.linkedin.com/feed/update/urn:li:activity:7533115643919835136/'), embed);
  for (const bad of [null, 'https://www.linkedin.com.evil.example/posts/test-activity-7533115643919835136',
    slug.replace('https://', 'http://'), slug.replace('www.linkedin.com', 'user@www.linkedin.com'), 'https://www.linkedin.com/in/member']) {
    assertEquals(linkedInThumbnailEmbed(bad), null);
  }
});

Deno.test('LinkedIn thumbnails select the post image or video poster and skip text-only previews', () => {
  const avatar = '<img src="https://media.licdn.com/dms/image/v2/run/profile-displayphoto-shrink_400_400/no">';
  const fallback = '<meta property="og:image" content="https://static.licdn.com/aero-v1/sc/h/fallback">';
  assertEquals(parseLinkedInThumbnail(avatar + fallback), null);
  assertEquals(parseLinkedInThumbnail(avatar + `<meta property="og:image" content="${post}"><img data-delayed-url="${post}" alt="Desk &amp; coffee">`), {
    url: post, kind: 'image', alt: 'Desk & coffee',
  });
  assertEquals(parseLinkedInThumbnail(`<video data-poster-url="${poster.replace('&', '&amp;')}"></video>`), {
    url: poster, kind: 'video', alt: null,
  });
  assertEquals(parseLinkedInThumbnail(avatar + fallback + `<img src="${post.replace('media.licdn.com', 'media.licdn.com.fake.test')}">`), null);
});

Deno.test('thumbnail lookup only fetches and updates rows found within the requested workspace', async () => {
  const own = 'c0d12345-abcd-4139-8888-0123456789ab';
  const unavailable = 'd0d12345-abcd-4139-8888-0123456789ab';
  const outOfScope = 'e0d12345-abcd-4139-8888-0123456789ab';
  const query: unknown[][] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, config) => {
    query.push(['fetch', input, config?.redirect]);
    return Promise.resolve(new Response(`<img src="${post}">`, { headers: { 'content-type': 'text/html' } }));
  };
  const lookup = {
    eq: (field: string, value: string) => {
      query.push(['select filter', field, value]);
      return lookup;
    },
    in: (field: string, ids: string[]) => {
      query.push(['in', field, ids]);
      return Promise.resolve({
        error: null,
        data: [
          { id: own, url: slug, thumbnail: null, thumbnail_expires_at: null },
          { id: unavailable, url: 'https://www.linkedin.com/unknown', thumbnail: null, thumbnail_expires_at: '2099-12-06T00:00:00Z' },
        ],
      });
    },
  };
  const patch = {
    eq: (field: string, value: string) => {
      query.push(['update filter', field, value]);
      return field === 'url' ? Promise.resolve({ error: null }) : patch;
    },
  };
  const sb = { from: () => ({ select: () => lookup, update: () => patch }) } as unknown as Parameters<typeof getLinkedInFindingThumbnails>[0];

  try {
    assertEquals(await getLinkedInFindingThumbnails(sb, 'target-org', [own, unavailable, outOfScope].join(',')), {
      thumbnails: { [own]: { url: post, kind: 'image', alt: null }, [unavailable]: null },
    });
    assertEquals(query, [
      ['select filter', 'organization_id', 'target-org'],
      ['in', 'id', [own, unavailable, outOfScope]],
      ['fetch', embed, 'error'],
      ['update filter', 'organization_id', 'target-org'],
      ['update filter', 'id', own],
      ['update filter', 'url', slug],
    ]);
    await assertRejects(() => getLinkedInFindingThumbnails(sb, 'target-org', 'not-an-id'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
