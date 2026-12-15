/**
 * syncAccount end to end against an in-memory database and a fake Graph API that
 * returns recorded-shape Meta responses: ads and daily metrics land, an ad named with
 * a brief code links to that brief (and the brief goes live), an uncoded ad stays
 * unlinked, and a re-sync updates rows instead of duplicating them.
 */
import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { syncAccount } from './meta-ads.ts';

type Row = Record<string, any>;

/** The slice of the supabase-js query builder the sync uses. */
function fakeDb(tables: Record<string, Row[]>) {
  let seq = 0;
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    let op: 'select' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: any;
    let opts: any = {};
    const run = () => {
      const match = (r: Row) => filters.every((f) => f(r));
      if (op === 'upsert') {
        const keys = String(opts.onConflict).split(',');
        const out: Row[] = [];
        for (const p of [].concat(payload)) {
          const hit = rows.find((r) => keys.every((k) => r[k] === (p as Row)[k]));
          if (hit) { if (!opts.ignoreDuplicates) Object.assign(hit, p); out.push(hit); }
          else { const n = { id: `id${++seq}`, ...(p as Row) }; rows.push(n); out.push(n); }
        }
        return { data: out, error: null };
      }
      if (op === 'update') { const hit = rows.filter(match); hit.forEach((r) => Object.assign(r, payload)); return { data: hit, error: null }; }
      if (op === 'delete') { tables[table] = rows.filter((r) => !match(r)); return { data: null, error: null }; }
      return { data: rows.filter(match), error: null };
    };
    const b: any = {
      select: () => b,
      upsert: (p: any, o: any) => { op = 'upsert'; payload = p; opts = o; return b; },
      update: (p: any) => { op = 'update'; payload = p; return b; },
      delete: () => { op = 'delete'; return b; },
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return b; },
      in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return b; },
      gte: (k: string, v: any) => { filters.push((r) => r[k] >= v); return b; },
      order: () => b, limit: () => b,
      maybeSingle: () => Promise.resolve({ data: run().data?.[0] ?? null, error: null }),
      then: (res: any, rej: any) => Promise.resolve(run()).then(res, rej),
    };
    return b;
  };
  return { from } as any;
}

const ORG = 'org-1';
const insight = (ad: string, name: string, date: string, impressions: number, views: number, leads: number) => ({
  ad_id: ad, ad_name: name, adset_id: 's1', adset_name: 'UK', campaign_id: 'c1', campaign_name: 'Prospecting', date_start: date,
  impressions: String(impressions), reach: String(Math.round(impressions * 0.8)), spend: (impressions / 150).toFixed(2), inline_link_clicks: String(Math.round(impressions / 90)),
  actions: [{ action_type: 'video_view', value: String(views) }, { action_type: 'lead', value: String(leads) }],
  video_thruplay_watched_actions: [{ action_type: 'video_view', value: String(Math.round(views / 4)) }],
});

function fakeGraph(calls: string[]) {
  return (async (input: string) => {
    const url = new URL(input);
    calls.push(url.pathname + (url.searchParams.get('ids') ? `?ids=${url.searchParams.get('ids')}` : ''));
    if (url.pathname.endsWith('/act_42/insights')) {
      if (!url.searchParams.get('after')) {
        return Response.json({
          data: [insight('901', 'B-0007 | A-002-H1 | ugc', '2026-11-28', 12000, 3480, 7), insight('901', 'B-0007 | A-002-H1 | ugc', '2026-11-29', 8000, 2000, 5)],
          paging: { next: `${url.origin}${url.pathname}?after=p2&access_token=t` },
        });
      }
      return Response.json({ data: [insight('902', 'Black Friday static v3', '2026-11-29', 5000, 0, 1)] });
    }
    if (url.searchParams.get('ids')) {
      return Response.json({
        '901': { id: '901', name: 'B-0007 | A-002-H1 | ugc', effective_status: 'ACTIVE', creative: { thumbnail_url: 'https://example.com/t.jpg' } },
        '902': { id: '902', name: 'Black Friday static v3', effective_status: 'PAUSED' },
      });
    }
    return Response.json({ error: { code: 100, message: `unexpected ${url.pathname}` } }, { status: 400 });
  }) as unknown as typeof fetch;
}

Deno.test('syncAccount stores ads and metrics, links coded ads to briefs, and re-syncs idempotently', async () => {
  const tables: Record<string, Row[]> = {
    ad_accounts: [{ id: 'acc-1', organization_id: ORG, external_id: 'act_42', currency: 'GBP', last_synced_at: null, enabled: true }],
    creative_briefs: [{ id: 'brief-7', organization_id: ORG, code: 'B-0007', channel: 'paid', status: 'approved' }],
    creative_assets: [],
  };
  const db = fakeDb(tables);
  const calls: string[] = [];
  const now = new Date('2026-12-01T12:00:00Z');

  const first = await syncAccount(db, tables.ad_accounts[0], 'tok', fakeGraph(calls), now);
  assertEquals(first.window, { since: '2026-09-02', until: '2026-12-01' });
  assertEquals(first.ads, 2);
  assertEquals(first.days, 3);
  assertEquals(first.newly_linked, 1);
  assertEquals(calls.filter((c) => c.includes('/insights')).length, 2); // followed paging.next

  const ad901 = tables.ads.find((a) => a.external_ad_id === '901')!;
  assertEquals(ad901.effective_status, 'ACTIVE');
  assertEquals(ad901.thumbnail_url, 'https://example.com/t.jpg');
  assertEquals(ad901.campaign_name, 'Prospecting');
  const day = tables.ad_metrics_daily.find((m) => m.ad_id === ad901.id && m.date === '2026-11-28')!;
  assertEquals([day.impressions, day.video_3s_views, day.thruplays, day.actions.lead, day.currency], [12000, 3480, 870, 7, 'GBP']);

  assertEquals(tables.creative_assets.length, 1);
  assertEquals(tables.creative_assets[0].brief_id, 'brief-7');
  assertEquals(tables.creative_assets[0].external_ad_id, '901');
  assertEquals(tables.creative_briefs[0].status, 'live');
  assertEquals(tables.ad_accounts[0].last_synced_at, now.toISOString());

  // Second sync: 7-day window, same rows updated, no duplicate links.
  const second = await syncAccount(db, tables.ad_accounts[0], 'tok', fakeGraph(calls), new Date('2026-12-01T18:00:00Z'));
  assertEquals(second.window.since, '2026-11-24');
  assertEquals(second.newly_linked, 0);
  assertEquals(tables.ads.length, 2);
  assertEquals(tables.ad_metrics_daily.length, 3);
  assertEquals(tables.creative_assets.length, 1);
});
