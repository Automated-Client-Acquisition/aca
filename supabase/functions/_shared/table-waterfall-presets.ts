import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { HttpRequestConfigurationError } from './table-http-request.ts';
import { ADAPTERS, PROVIDER_TYPES } from './table-runners.ts';

const PROJECTION = 'id,name,kind,providers,steps,stop_on_error,updated_at';
const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

function fail(message: string): never {
  throw new HttpRequestConfigurationError(message);
}

export async function handleWaterfallPresetAction(
  supabase: SupabaseClient, organizationId: string, action: string, body: Record<string, unknown>,
) {
  const kind = body.kind;
  if (kind !== 'email' && kind !== 'phone' && kind !== 'custom') fail('Choose a waterfall type.');
  const table = () => supabase.from('table_waterfall_presets');

  if (action === 'waterfall_presets') {
    const { data, error } = await table().select(PROJECTION).eq('organization_id', organizationId).eq('kind', kind).order('name');
    if (error) throw new Error('Could not load waterfall presets.');
    return { success: true, presets: data ?? [] };
  }

  const id = body.id == null || body.id === '' ? null : body.id;
  if (id !== null && (typeof id !== 'string' || !UUID.test(id))) fail('Choose a waterfall preset.');
  if (action === 'waterfall_delete_preset') {
    if (!id) fail('Choose a waterfall preset.');
    const { error } = await table().delete().eq('organization_id', organizationId).eq('kind', kind).eq('id', id);
    if (error) throw new Error('Could not delete the waterfall preset.');
    return { success: true };
  }
  if (action !== 'waterfall_save_preset') fail('Unknown waterfall preset action.');

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100) fail('Enter a preset name of up to 100 characters.');
  let recipe: { providers: string[]; steps: string[]; stop_on_error: boolean };
  if (kind === 'custom') {
    if (!Array.isArray(body.steps) || body.steps.length < 1 || body.steps.length > 5) fail('Choose between 1 and 5 lookup steps.');
    const steps = body.steps.map((value) => {
      const label = typeof value === 'string' ? value.trim() : '';
      if (!label || label.length > 200) fail('Each lookup step needs a name of up to 200 characters.');
      return label;
    });
    recipe = { providers: [], steps, stop_on_error: body.stop_on_error === true };
  } else {
    if (!Array.isArray(body.providers) || !body.providers.length || body.providers.length > 12) fail('Choose between 1 and 12 providers.');
    const providers = [...new Set(body.providers)];
    if (providers.some((provider) => typeof provider !== 'string' || !Object.hasOwn(ADAPTERS, provider) ||
      !PROVIDER_TYPES[provider]?.includes(kind))) fail('A selected provider does not support this waterfall.');
    recipe = { providers, steps: [], stop_on_error: false };
  }

  const patch = { name, ...recipe, updated_at: new Date().toISOString() };
  const mutation = id
    ? table().update(patch).eq('organization_id', organizationId).eq('kind', kind).eq('id', id)
    : table().insert({ ...patch, kind, organization_id: organizationId });
  const { data: preset, error } = await mutation.select(PROJECTION).maybeSingle();
  if (error?.code === '23505') fail('A preset with that name already exists.');
  if (error) throw new Error('Could not save the waterfall preset.');
  if (!preset) fail('The waterfall preset no longer exists.');
  return { success: true, preset };
}
