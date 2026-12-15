/**
 * LinkedIn document posts (the swipeable PDF carousel) on the native path.
 *
 * GHL published every LinkedIn post with no video and two or more pictures as a document
 * (push-to-ghl: linkedinPostDetails.postAsPdf, with GHL building the PDF). Unipile has no such
 * flag: a LinkedIn post takes several images OR one file of another type, so ACA builds the PDF
 * itself (one page per slide) and attaches it as the post's only file. Unipile has no title
 * field either; the file name carries the title, like GHL's pdfTitle.
 */
import { PDFDocument } from 'npm:pdf-lib@1.17.1';

/** Posts that go out as a document rather than a multi-picture post (GHL's rule). */
export function postsAsDocument(content: { images?: string[]; videoUrl?: string }): boolean {
  return !content.videoUrl && (content.images?.length ?? 0) > 1;
}

/** PNG or JPEG by their magic bytes; anything else cannot go into the PDF. */
export function slideFormat(bytes: Uint8Array): 'png' | 'jpeg' | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  return null;
}

/**
 * One page per slide, each the slide's own size, in order. Null when a slide is not PNG or JPEG
 * (the caller then posts the pictures as they are) or there are fewer than two.
 */
export async function carouselPdf(slides: Uint8Array[], title?: string): Promise<Uint8Array | null> {
  if (slides.length < 2 || slides.some((s) => !slideFormat(s))) return null;
  const pdf = await PDFDocument.create();
  if (title) pdf.setTitle(title);
  pdf.setCreator('ACA');
  for (const slide of slides) {
    // A copy with its own buffer: pdf-lib reads JPEGs through `new DataView(bytes.buffer)`, which
    // ignores the offset of a pooled Node Buffer and fails ("SOI not found in JPEG").
    const bytes = new Uint8Array(slide);
    const image = slideFormat(bytes) === 'png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
    const page = pdf.addPage([image.width, image.height]);
    page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
  }
  return await pdf.save();
}

/** The PDF's file name, which LinkedIn shows as the document title. */
export function documentFilename(title?: string | null): string {
  let clean = (title ?? '').replace(/[^\p{L}\p{N} _&,.'()-]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length > 100) { // GHL's pdfTitle cap
    const cut = clean.slice(0, 101);
    clean = /\s/.test(cut) ? cut.replace(/\s+\S*$/, '') : clean.slice(0, 100); // whole words when it can
  }
  clean = clean.replace(/[\s.,]+$/, '');
  return `${clean || 'Carousel'}.pdf`;
}
