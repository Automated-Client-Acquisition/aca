import { availableProviders, getPackModules, PACK_REGISTRY } from '../pack-modules/registry.ts';

Deno.test('company signal packs always use local events, including legacy subscriptions', () => {
  for (const key of ['just_funded_saas', 'aggressive_hiring', 'new_leadership', 'recent_acquisitions']) {
    const pack = PACK_REGISTRY[key];
    if (availableProviders(pack).join() !== 'aca_engine') throw Error(key);
    for (const provider of [undefined, null, 'signalbase', 'aca_engine', 'unknown']) {
      const modules = getPackModules(pack, provider);
      if (modules.length !== 1 || modules[0].key !== 'aca_engine_' + key || modules[0].kickoff) {
        throw Error(key + ' unexpectedly allowed external collection');
      }
    }
  }
});
