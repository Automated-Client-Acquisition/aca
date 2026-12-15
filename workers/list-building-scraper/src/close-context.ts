import type { BrowserContext } from 'playwright';

/**
 * Close a browser context without letting a stuck close hold the request.
 * A hung close used to keep every /scrape-companies call open until the
 * 180s deadline, which then threw away the results already collected.
 */
export async function closeContext(ctx: BrowserContext, ms = 5_000): Promise<void> {
  await Promise.race([
    ctx.close().catch(() => {}),
    new Promise<void>((resolve) => setTimeout(() => {
      console.warn('[LB-Scraper] context.close() timed out, continuing');
      resolve();
    }, ms)),
  ]);
}
