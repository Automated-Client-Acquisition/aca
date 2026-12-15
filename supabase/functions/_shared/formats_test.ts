// Run: deno test --allow-env supabase/functions/_shared/formats_test.ts
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { formatKindFor, mediaKindForFormat, toFormat } from './formats.ts';

Deno.test('formatKindFor: an explicit format_kind wins', () => {
  assertEquals(formatKindFor({ format_kind: 'video', pipeline: 'social_media_post' }), 'video');
});

Deno.test('formatKindFor: mirrors the migration backfill', () => {
  assertEquals(formatKindFor({ pipeline: 'rich_article' }), 'article');
  assertEquals(formatKindFor({ pipeline: 'storyboard_video_longform' }), 'video');
  assertEquals(formatKindFor({ pipeline: 'instagram_carousel' }), 'carousel');
  assertEquals(formatKindFor({ pipeline: 'image_only' }), 'image');
  assertEquals(formatKindFor({ pipeline: 'social_media_post' }), 'image');
  assertEquals(formatKindFor({ pipeline: 'social_media_post', skip_image_generation: true }), 'text');
  assertEquals(formatKindFor({ pipeline: 'social_media_post', model_config: { content_type: 'text' } }), 'text');
  assertEquals(formatKindFor({ pipeline: 'social_media_post', model_config: { carousel_template: 'noir' } }), 'carousel');
  assertEquals(formatKindFor({ pipeline: 'twitter_thread' }), 'text');
  assertEquals(formatKindFor({ pipeline: null }), 'text');
});

Deno.test('mediaKindForFormat: a carousel is pictures to platform rules', () => {
  assertEquals(mediaKindForFormat('carousel'), 'image');
  assertEquals(mediaKindForFormat('text'), 'text');
});

Deno.test('toFormat: the prompt is passed as written, carousel settings only for carousels', () => {
  const f = toFormat({
    id: 'b1', name: 'Lead magnet', pipeline: 'instagram_carousel', master_prompt: 'Write 7 slides. CTA on the image.',
    model_config: { carousel_template: 'noir', carousel_slide_count: 7, text_llm: { model: 'x' }, image_references: [{ role: 'style', source: 'upload', images: ['https://x/y.png'] }] },
  });
  assertEquals(f.kind, 'carousel');
  assertEquals(f.prompt, 'Write 7 slides. CTA on the image.');
  assertEquals(f.carousel, { carousel_template: 'noir', carousel_slide_count: 7 });
  assertEquals(f.image_references.length, 1);
  const t = toFormat({ id: 'b2', name: 'Text', pipeline: 'social_media_post', skip_image_generation: true, master_prompt: 'p', model_config: { carousel_template: 'noir' } });
  assertEquals(t.kind, 'text');
  assertEquals(t.image, null);
});
