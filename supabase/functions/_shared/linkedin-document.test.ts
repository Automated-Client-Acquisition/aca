import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { Buffer } from 'node:buffer';
import { PDFDocument } from 'npm:pdf-lib@1.17.1';
import { carouselPdf, documentFilename, postsAsDocument, slideFormat } from './linkedin-document.ts';
import { publishLinkedInPost, type PublishingClient } from './linkedin-publishing.ts';

// A 2x3 PNG and a 4x5 JPEG, the two formats carousel slides come in.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAAEElEQVR4nGM4IScHRAwoFABEDQYZFCZhYwAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAABKADAAQAAAABAAAABQAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgABQAEAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMAAgICAgICAwICAwUDAwMFBgUFBQUGCAYGBgYGCAoICAgICAgKCgoKCgoKCgwMDAwMDA4ODg4ODw8PDw8PDw8PD//bAEMBAgICBAQEBwQEBxALCQsQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEP/dAAQAAf/aAAwDAQACEQMRAD8A/MOiiiv9VD4c/9k=', 'base64');
const WEBP = Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'binary');

Deno.test('several pictures and no video go out as a document, like GHL', () => {
  assertEquals(postsAsDocument({ images: ['a', 'b'] }), true);
  assertEquals(postsAsDocument({ images: ['a'] }), false);
  assertEquals(postsAsDocument({ images: ['a', 'b'], videoUrl: 'v' }), false);
  assertEquals(postsAsDocument({}), false);
});

Deno.test('slides are recognised by their bytes', () => {
  assertEquals(slideFormat(PNG), 'png');
  assertEquals(slideFormat(JPEG), 'jpeg');
  assertEquals(slideFormat(WEBP), null);
});

Deno.test('the PDF has one page per slide, in order, each the slide size', async () => {
  const pdf = await carouselPdf([PNG, JPEG, PNG], 'Seven ways');
  assert(pdf);
  assertEquals(new TextDecoder().decode(pdf.slice(0, 5)), '%PDF-');
  const doc = await PDFDocument.load(pdf);
  assertEquals(doc.getPageCount(), 3);
  assertEquals(doc.getPages().map((p) => [p.getWidth(), p.getHeight()]), [[2, 3], [4, 5], [2, 3]]);
  assertEquals(doc.getTitle(), 'Seven ways');
});

Deno.test('no PDF for a slide it cannot embed, or for a single picture', async () => {
  assertEquals(await carouselPdf([PNG, WEBP]), null);
  assertEquals(await carouselPdf([PNG]), null);
});

Deno.test('the file name is the title, cleaned', () => {
  assertEquals(documentFilename('Seven ways / to win: 2026?'), 'Seven ways to win 2026.pdf');
  assertEquals(documentFilename('Croissance & clients (été)'), 'Croissance & clients (été).pdf');
  assertEquals(documentFilename(''), 'Carousel.pdf');
  assertEquals(documentFilename(null), 'Carousel.pdf');
  assertEquals(documentFilename('x'.repeat(300)).length, 104); // 100, GHL's pdfTitle cap, plus .pdf
  assertEquals(documentFilename('🚨 BREAKING: Claude Opus 5.5 now builds LinkedIn + email + WhatsApp sequences in ONE prompt. Here are the 15 I give it.'),
    'BREAKING Claude Opus 5.5 now builds LinkedIn email WhatsApp sequences in ONE prompt. Here are the 15.pdf'); // whole words
});

// v1 (SDK) path: the post carries one PDF instead of the pictures.
function fakeV1(calls: Array<Record<string, unknown>>): PublishingClient {
  return { users: {
    createPost: async (input: unknown) => { calls.push(input as Record<string, unknown>); return { post_id: 'p1' }; },
    getPost: async () => ({}),
    sendPostComment: async () => ({}),
  } } as unknown as PublishingClient;
}
const download = (bytes: Buffer) => async (_url: string, kind: 'image' | 'video'): Promise<[string, Buffer]> => [`${kind}.png`, bytes];

Deno.test('v1: a carousel posts as one PDF named after its title', async () => {
  const calls: Array<Record<string, unknown>> = [];
  await publishLinkedInPost(fakeV1(calls), 'acc', undefined,
    { caption: 'Hi', images: ['https://cdn.example.com/1.png', 'https://cdn.example.com/2.png'], documentTitle: 'Seven ways' },
    async () => {}, download(PNG));
  const attachments = calls[0].attachments as Array<[string, Buffer]>;
  assertEquals(attachments.length, 1);
  assertEquals(attachments[0][0], 'Seven ways.pdf');
  assertEquals(attachments[0][1].subarray(0, 5).toString(), '%PDF-');
});

Deno.test('v1: one picture, or slides that cannot be embedded, stay pictures', async () => {
  const one: Array<Record<string, unknown>> = [];
  await publishLinkedInPost(fakeV1(one), 'acc', undefined, { caption: 'Hi', images: ['https://cdn.example.com/1.png'] }, async () => {}, download(PNG));
  assertEquals((one[0].attachments as Array<[string, Buffer]>).map(([name]) => name), ['image.png']);
  const odd: Array<Record<string, unknown>> = [];
  await publishLinkedInPost(fakeV1(odd), 'acc', undefined, { caption: 'Hi', images: ['https://a.example.com/1', 'https://a.example.com/2'] }, async () => {}, download(WEBP));
  assertEquals((odd[0].attachments as Array<[string, Buffer]>).length, 2);
});
