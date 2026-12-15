/**
 * Google Maps scraper.
 *
 * DOM assumptions (fragile — Google ships changes constantly):
 *  - Results pane is role=feed, each result card is role=article.
 *  - Each card is an a.hfpxzc whose aria-label is the name and href is the
 *    place page. The card itself no longer carries website or phone.
 *  - On the place page: website anchor has data-item-id="authority".
 *  - Phone anchor has data-item-id starting with "phone:tel:".
 *  - Address is in a button with data-item-id="address".
 *  - Consent wall may appear on /consent path; we accept-all then retry.
 *
 * If Google restructures the DOM, update the selectors below. We log the
 * number of cards we see so you can spot the regression quickly in logs.
 */

import type { Browser, BrowserContext } from 'playwright';
import type { DiscoveredCompany, ProxyConfig, CompanyScraperQuery } from './types.js';
import { buildProxyOption } from './proxy.js';
import { normalizeDomain } from './dedup.js';
import { closeContext } from './close-context.js';

const NAV_TIMEOUT_MS = 30_000;
const DETAIL_CONCURRENCY = 4;
const DETAIL_TIMEOUT_MS = 15_000;
// Stop opening place pages after this long so a big search still answers
// well inside the request's 180s deadline (remaining rows keep name only).
const DETAIL_BUDGET_MS = 110_000;

interface PlaceDetails {
  website: string | null;
  phone: string | null;
  address: string | null;
}

async function readPlaceDetails(context: BrowserContext, href: string): Promise<PlaceDetails | null> {
  const page = await context.newPage();
  try {
    await page.goto(href, { waitUntil: 'domcontentloaded', timeout: DETAIL_TIMEOUT_MS });
    await page
      .waitForSelector('a[data-item-id="authority"], button[data-item-id^="phone:"], button[data-item-id="address"]', {
        timeout: 8_000,
      })
      .catch(() => {});
    return await page.evaluate(() => {
      const phoneId = document.querySelector('button[data-item-id^="phone:tel:"]')?.getAttribute('data-item-id') ?? null;
      const addr = document.querySelector('button[data-item-id="address"]')?.getAttribute('aria-label') ?? null;
      return {
        website: (document.querySelector('a[data-item-id="authority"]') as HTMLAnchorElement | null)?.href ?? null,
        phone: phoneId ? phoneId.replace(/^phone:tel:/, '') : null,
        address: addr ? addr.replace(/^Address:\s*/i, '').trim() : null,
      };
    });
  } catch {
    return null;
  } finally {
    await page.close().catch(() => {});
  }
}

/** Drop Google's tracking params so domains and links stay clean. */
function cleanWebsite(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    for (const key of Array.from(u.searchParams.keys())) {
      if (/^utm_/i.test(key) || key === 'gclid') u.searchParams.delete(key);
    }
    return u.toString();
  } catch {
    return url;
  }
}

/** "600 E Ben White Blvd #300, Austin, TX 78704" → city / state / country. */
function parseAddress(address: string | null): {
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
} {
  if (!address) return { address: null, city: null, state: null, country: null };
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  const us = last.match(/^([A-Z]{2})\s+\d{5}(?:-\d{4})?$/);
  if (us && parts.length >= 2) {
    return { address, city: parts[parts.length - 2], state: us[1], country: 'US' };
  }
  return { address, city: parts.length >= 2 ? parts[parts.length - 2] : null, state: null, country: null };
}

export async function scrapeGoogleMaps(
  browser: Browser,
  query: CompanyScraperQuery,
  proxy?: ProxyConfig,
): Promise<DiscoveredCompany[]> {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    proxy: buildProxyOption(proxy),
  });

  try {
    const page = await context.newPage();
    const searchText = `${query.niche} ${query.geo}`.trim();
    const url = `https://www.google.com/maps/search/${encodeURIComponent(searchText)}`;

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });

    // Consent wall — click "Accept all" if present.
    if (/consent\.google\.com/.test(page.url())) {
      const acceptBtn = page.locator('button:has-text("Accept all"), button:has-text("I agree")').first();
      if (await acceptBtn.count()) {
        await acceptBtn.click().catch(() => {});
        await page.waitForLoadState('domcontentloaded', { timeout: NAV_TIMEOUT_MS }).catch(() => {});
      }
    }

    // Wait for either the results feed or a single-result panel.
    await page
      .waitForSelector('div[role="feed"], div[role="main"]', { timeout: NAV_TIMEOUT_MS })
      .catch(() => {});

    // Scroll the feed to load more cards. Bounded so we stop at limit.
    const feed = page.locator('div[role="feed"]').first();
    const hasFeed = (await feed.count()) > 0;
    if (hasFeed) {
      for (let i = 0; i < 10; i++) {
        const cardCount = await page.locator('div[role="feed"] > div[role="article"], div[role="feed"] a.hfpxzc').count();
        if (cardCount >= query.limit) break;
        await feed.evaluate((el) => el.scrollBy(0, el.clientHeight)).catch(() => {});
        await page.waitForTimeout(800);
      }
    }

    // The list panel only carries name, rating, category and a street
    // address. Website, phone and full address live on each place's own
    // page (data-item-id="authority" / "phone:tel:…" / "address"), so
    // collect the place links here and read the details below.
    const cards = await page.evaluate((maxLimit: number) => {
      const feed = document.querySelector('div[role="feed"]');
      const anchors = Array.from(
        (feed ?? document).querySelectorAll('a.hfpxzc'),
      ) as HTMLAnchorElement[];
      return anchors.slice(0, maxLimit).map((a) => ({
        name: (a.getAttribute('aria-label') || '').trim() || null,
        href: a.href || null,
      }));
    }, query.limit);

    const out: DiscoveredCompany[] = [];
    const startedAt = Date.now();
    let next = 0;
    const worker = async () => {
      while (next < cards.length) {
        const card = cards[next++];
        if (!card.name) continue;
        const details =
          card.href && Date.now() - startedAt < DETAIL_BUDGET_MS
            ? await readPlaceDetails(context, card.href)
            : null;
        const website = cleanWebsite(details?.website ?? null);
        const loc = parseAddress(details?.address ?? null);
        out.push({
          company_name: card.name,
          domain: normalizeDomain(website),
          website_url: website,
          linkedin_url: null,
          phone: details?.phone ?? null,
          address: loc.address,
          city: loc.city,
          state: loc.state,
          country: loc.country,
          source: 'google_maps',
          raw_html_snippet: null,
        });
      }
    };
    await Promise.all(Array.from({ length: Math.min(DETAIL_CONCURRENCY, cards.length) }, worker));

    const withSite = out.filter((c) => c.website_url).length;
    console.log(`[maps] collected ${out.length} companies (${withSite} with website) for "${searchText}"`);
    return out;
  } finally {
    await closeContext(context);
  }
}
