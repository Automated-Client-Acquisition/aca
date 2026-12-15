import { assertEquals, assertThrows } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { actionsMap, classifyGraphError, finishOAuth, graphAll, insightToDaily, MetaError, normalizeAccountId, startManagedOAuth, syncWindow } from './meta-ads.ts';

Deno.test('classifyGraphError maps Meta codes to kinds', () => {
  assertEquals(classifyGraphError({ error: { code: 190, message: 'Session has expired' } }, 400).kind, 'auth');
  assertEquals(classifyGraphError({ error: { code: 17, message: 'User request limit reached' } }, 400).kind, 'rate_limit');
  assertEquals(classifyGraphError({ error: { code: 80004, message: 'too many calls' } }, 400).kind, 'rate_limit');
  assertEquals(classifyGraphError({ error: { code: 200, message: 'Requires ads_read' } }, 403).kind, 'permission');
  assertEquals(classifyGraphError({ error: { code: 100, message: 'Invalid parameter' } }, 400).kind, 'input');
  assertEquals(classifyGraphError({}, 500).kind, 'other');
});

Deno.test('normalizeAccountId accepts digits or act_ ids', () => {
  assertEquals(normalizeAccountId('1234567890'), 'act_1234567890');
  assertEquals(normalizeAccountId('act_1234567890'), 'act_1234567890');
  assertThrows(() => normalizeAccountId('abc'), MetaError);
});

Deno.test('actionsMap adds canonical keys without double counting overlapping types', () => {
  const m = actionsMap([
    { action_type: 'video_view', value: '420' },
    { action_type: 'omni_purchase', value: '3' },
    { action_type: 'offsite_conversion.fb_pixel_purchase', value: '3' },
    { action_type: 'lead', value: '5' },
    { action_type: 'link_click', value: '30' },
  ]);
  assertEquals(m.purchase, 3);
  assertEquals(m.lead, 5);
  assertEquals(m.video_view, 420);
  assertEquals(m.complete_registration, undefined);
  assertEquals(actionsMap(null), {});
});

// A recorded-shape row from GET /act_<id>/insights?level=ad&time_increment=1
const SAMPLE = {
  ad_id: '120210000000000001', ad_name: 'B-0007 | A-002-H1 | ugc', adset_id: '1202', adset_name: 'UK 25-54',
  campaign_id: '1201', campaign_name: 'Prospecting', date_start: '2026-11-28', date_stop: '2026-11-28',
  impressions: '12000', reach: '9800', spend: '84.12', inline_link_clicks: '156',
  actions: [{ action_type: 'video_view', value: '3480' }, { action_type: 'lead', value: '7' }, { action_type: 'link_click', value: '170' }],
  action_values: [{ action_type: 'lead', value: '0' }],
  video_thruplay_watched_actions: [{ action_type: 'video_view', value: '910' }],
};

Deno.test('insightToDaily reads hook, hold, clicks and conversions', () => {
  const d = insightToDaily(SAMPLE);
  assertEquals(d.external_ad_id, '120210000000000001');
  assertEquals(d.date, '2026-11-28');
  assertEquals(d.impressions, 12000);
  assertEquals(d.spend, 84.12);
  assertEquals(d.link_clicks, 156);
  assertEquals(d.video_3s_views, 3480);
  assertEquals(d.thruplays, 910);
  assertEquals(d.actions.lead, 7);
  // Static image ad: no video fields at all.
  const img = insightToDaily({ ...SAMPLE, actions: [{ action_type: 'purchase', value: '2' }], video_thruplay_watched_actions: undefined, action_values: [{ action_type: 'purchase', value: '198.5' }] });
  assertEquals(img.video_3s_views, 0);
  assertEquals(img.thruplays, 0);
  assertEquals(img.action_values.purchase, 198.5);
});

Deno.test('syncWindow is 90 days first, 7 after', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  assertEquals(syncWindow(null, now), { since: '2026-09-02', until: '2026-12-01' });
  assertEquals(syncWindow('2026-11-30T00:00:00Z', now), { since: '2026-11-24', until: '2026-12-01' });
});

Deno.test('graphAll follows paging.next and surfaces Meta errors', async () => {
  const pages: Record<string, unknown> = {
    first: { data: [{ id: 1 }, { id: 2 }], paging: { next: 'https://graph.facebook.com/v23.0/next-page?after=x' } },
    'next-page': { data: [{ id: 3 }] },
  };
  const fake = (async (url: string) => {
    const key = new URL(url).pathname.split('/').pop()!;
    return new Response(JSON.stringify(pages[key] ?? { error: { code: 190, message: 'bad token' } }), { status: pages[key] ? 200 : 400 });
  }) as unknown as typeof fetch;
  assertEquals((await graphAll('first', 'tok', {}, fake)).map((r) => r.id), [1, 2, 3]);
  let kind = '';
  try { await graphAll('missing', 'tok', {}, fake); } catch (e) { kind = (e as MetaError).kind; }
  assertEquals(kind, 'auth');
});

Deno.test('managed Meta login stores workspace-bound state and exchanges a callback only once', async () => {
  const config = {
    META_ADS_APP_ID: '12345',
    META_ADS_APP_SECRET: 'test-secret',
    META_ADS_LOGIN_CONFIG_ID: '67890',
    ENCRYPTION_KEY: 'ab'.repeat(32),
  };
  const previous = Object.entries(config).map(([name, value]) => {
    const saved = Deno.env.get(name);
    Deno.env.set(name, value);
    return [name, saved] as const;
  });
  let state: { state: string; organization_id: string; user_id: string } | undefined;
  let stored: Record<string, unknown> | undefined;
  let requestedState = '';
  const sb = {
    from(table: string) {
      assertEquals(table, 'meta_ads_oauth_states');
      return {
        insert(row: typeof state) { state = row; return Promise.resolve({ error: null }); },
        delete() {
          return {
            lt() { return Promise.resolve({ error: null }); },
            eq(column: string, value: string) {
              assertEquals(column, 'state');
              requestedState = value;
              return this;
            },
            gt() { return this; },
            select() { return this; },
            maybeSingle() {
              const data = state?.state === requestedState ? state : null;
              if (data) state = undefined;
              return Promise.resolve({ data, error: null });
            },
          };
        },
      };
    },
    rpc(name: string, payload: Record<string, unknown>) {
      assertEquals(name, 'save_managed_meta_ads_connection');
      stored = payload;
      return Promise.resolve({ error: null });
    },
  } as unknown as Parameters<typeof startManagedOAuth>[0];
  const responses = [
    { access_token: 'short' },
    { access_token: 'long', expires_in: 3600 },
    { data: { app_id: '12345', is_valid: true, scopes: ['ads_read'] } },
    { id: '9345' },
    { data: [{ id: 'act_8371', name: 'Test account' }] },
  ];
  const mockedFetch: typeof fetch = () => Promise.resolve(Response.json(responses.shift()));

  try {
    const { url } = await startManagedOAuth(sb, 'test-workspace', 'test-admin');
    const login = new URL(url);
    assertEquals(login.hostname, 'www.facebook.com');
    assertEquals(login.searchParams.get('config_id'), '67890');
    assertEquals(login.searchParams.get('client_secret'), null);
    const callback = { state: login.searchParams.get('state'), code: 'test-code' };
    const first = new URL(await finishOAuth(sb, callback, mockedFetch));
    assertEquals(first.searchParams.get('meta'), 'connected');
    assertEquals(stored?.p_organization_id, 'test-workspace');
    assertEquals(stored?.p_user_id, 'test-admin');
    assertEquals(stored?.p_external_user_name, null);
    assertEquals(stored?.p_accounts, [{ id: 'act_8371', name: 'Test account' }]);
    assertEquals(typeof stored?.p_token_encrypted === 'string' && stored.p_token_encrypted !== 'long', true);
    assertEquals(responses.length, 0);

    const replay = new URL(await finishOAuth(sb, callback, mockedFetch));
    assertEquals(replay.searchParams.get('meta'), 'error');
    assertEquals(replay.searchParams.get('reason')?.includes('expired'), true);
  } finally {
    for (const [name, value] of previous) {
      if (value === undefined) Deno.env.delete(name);
      else Deno.env.set(name, value);
    }
  }
});
