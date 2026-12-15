import { assertEquals } from 'https://deno.land/std@0.208.0/assert/mod.ts';
import { buildPlusVibeCampaign, buildPlusVibeSequences } from './plusvibe-campaign-builder.ts';

Deno.test('current shape: ab_test + delays become steps with wait_time after each', () => {
  const { sequences, warnings } = buildPlusVibeSequences([
    { order: 0, type: 'ab_test', variants: [
      { variant_label: 'A', subject: '{{company}} partnerships', body: 'Hi {{first_name}}', split_percentage: 50 },
      { variant_label: 'B', subject: 'quick one', body: 'Hey {{first_name}}\nline 2', split_percentage: 50 },
    ] },
    { order: 1, type: 'delay', delay_hours: 72 },
    { order: 2, type: 'email', subject: '', body: 'floating this back up<br>{{sender_first_name}}' },
    { order: 3, type: 'delay', delay_hours: 30 },
    { order: 4, type: 'condition', condition_type: 'opened' },
    { order: 5, type: 'email', subject: '', body: 'last one' },
  ]);
  assertEquals(sequences.length, 3);
  assertEquals(sequences.map((s) => s.wait_time), [3, 2, 0]);
  assertEquals(sequences[0].variations.map((v) => v.variation), ['A', 'B']);
  assertEquals(sequences[0].variations[0].subject, '{{company_name}} partnerships');
  assertEquals(sequences[0].variations[1].body, 'Hey {{first_name}}<br>line 2');
  assertEquals(sequences[1].variations[0].body, 'floating this back up<br>{{sender_first_name}}');
  assertEquals(warnings.some((w) => w.includes('split percentages')), true);
  assertEquals(warnings.some((w) => w.includes('condition step')), true);
});

Deno.test('legacy shape: delay_days is the wait BEFORE a step; LinkedIn steps skipped', () => {
  const { sequences, warnings } = buildPlusVibeSequences([
    { step: 1, channel: 'email', subject: 'hello', body: 'Saw {specific_signal}', delay_days: 0 },
    { step: 2, channel: 'linkedin', body: 'connect', delay_days: 2 },
    { step: 3, channel: 'email', subject: 'follow', body: 'b3', delay_days: 4 },
    { step: 5, channel: 'email', subject: 'last', body: 'b5', delay_days: 9 },
  ]);
  assertEquals(sequences.map((s) => s.step), [1, 2, 3]);
  assertEquals(sequences.map((s) => s.wait_time), [6, 9, 0]);
  assertEquals(warnings.some((w) => w.includes('non-email')), true);
  assertEquals(warnings.some((w) => w.includes('single-brace')), true);
});

Deno.test('unknown variables are reported, known ones are not', () => {
  const { warnings } = buildPlusVibeSequences([
    { order: 0, type: 'email', subject: 'Hi {{first_name}}', body: '{{icebreaker}} {{job_title}} {{email_2_body}}' },
  ]);
  const w = warnings.find((x) => x.startsWith('Variables'));
  assertEquals(w?.includes('icebreaker'), true);
  assertEquals(w?.includes('job_title'), false);
  assertEquals(w?.includes('email_2_body'), false);
});

Deno.test('step 1 without subject is flagged', () => {
  const { warnings } = buildPlusVibeSequences([{ order: 0, type: 'email', subject: '', body: 'x' }]);
  assertEquals(warnings.some((w) => w.includes('Step 1 has no subject')), true);
});

Deno.test('schedule and settings map from ACA sequence settings', () => {
  const b = buildPlusVibeCampaign(
    [{ order: 0, type: 'email', subject: 's', body: 'b' }],
    { timezone: 'America/New_York', send_window: { start: '09:00', end: '12:00' }, skip_weekends: true, daily_limit: 200, stop_on_reply: true, open_tracking: false },
    new Date('2026-12-01T10:00:00Z'),
  );
  assertEquals(b.schedules, {
    start_date: '2026-12-01',
    end_date: '',
    days: { '1': true, '2': true, '3': true, '4': true, '5': true, '6': false, '7': false },
    timezone: 'America/New_York',
    timing: { from: '09:00', to: '12:00' },
    daily_limit: 200,
  });
  assertEquals(b.settings, { stop_on_lead_replied: 'yes', is_emailopened_tracking: 'no', is_unsubscribed_link: 'no' });
});

Deno.test('bad timezone/window fall back to safe defaults', () => {
  const b = buildPlusVibeCampaign([{ order: 0, type: 'email', subject: 's', body: 'b' }], { timezone: 'EST', send_window: { start: '9am' }, skip_weekends: false });
  assertEquals((b.schedules as Record<string, unknown>).timezone, 'Etc/UTC');
  assertEquals((b.schedules as Record<string, unknown>).timing, { from: '09:00', to: '17:00' });
  assertEquals(Object.values((b.schedules as Record<string, Record<string, boolean>>).days).every(Boolean), true);
});

Deno.test('signature and unsubscribe placeholders are handled for PlusVibe', () => {
  const b = buildPlusVibeCampaign([
    { order: 0, type: 'email', subject: 'Hi {{firstname}}', body: 'Hello\n\n{{signature}}\n\n{{unsubscribe_link}}' },
    { order: 1, type: 'email', subject: '', body: 'From {{sender_name}} re {{custom_primary_need}} {{email_body_2}}' },
  ]);
  assertEquals(b.sequences[0].variations[0].subject, 'Hi {{first_name}}');
  assertEquals(b.sequences[0].variations[0].body.includes('signature'), false);
  assertEquals(b.sequences[0].variations[0].body.includes('unsubscribe'), false);
  assertEquals(b.sequences[1].variations[0].body, 'From {{sender_first_name}} {{sender_last_name}} re {{custom_primary_need}} {{email_body_2}}');
  assertEquals(b.settings.is_unsubscribed_link, 'yes');
  assertEquals(b.warnings.some((w) => w.startsWith('Variables')), false);
  assertEquals(b.warnings.some((w) => w.includes('{{signature}} was removed')), true);
});
