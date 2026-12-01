// Builds src/tables.json from the data-only JSON tables in the WFCD warframe-worldstate-data repository
// (https://github.com/WFCD/warframe-worldstate-data). Only plain JSON is downloaded; nothing from it is executed.
// Usage: node worker/world-state/scripts/build-tables.mjs
import { writeFile } from 'node:fs/promises';

const base = 'https://raw.githubusercontent.com/WFCD/warframe-worldstate-data/master/data/';
const get = async name => {
  const response = await fetch(base + name + '.json', { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${name}.json returned ${response.status}`);
  return response.json();
};
const [solNodes, missionTypes, fissureModifiers, sortieData, languages] = await Promise.all(
  ['solNodes', 'missionTypes', 'fissureModifiers', 'sortieData', 'languages'].map(get));

const pick = (object, fields) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, Object.fromEntries(fields.filter(f => value[f] !== undefined).map(f => [f, value[f]]))]));
// Item, challenge and invasion names are looked up by lower-cased path. Only the families the world state mentions are kept.
const wanted = /^\/lotus\/(types|storeitems|upgrades|weapons|powersuits|language\/menu)\//;
const names = {};
for (const [key, entry] of Object.entries(languages)) {
  const path = key.toLowerCase();
  if (!wanted.test(path) || typeof entry.value !== 'string') continue;
  names[path] = path.startsWith('/lotus/types/challenges/') && entry.desc ? { value: entry.value, desc: entry.desc } : entry.value;
}

const tables = {
  source: 'https://github.com/WFCD/warframe-worldstate-data',
  nodes: pick(solNodes, ['value', 'enemy', 'type']),
  missionTypes: Object.fromEntries(Object.entries(missionTypes).map(([key, entry]) => [key, entry.value])),
  tiers: Object.fromEntries(Object.entries(fissureModifiers).map(([key, entry]) => [key, { name: entry.value, num: entry.num }])),
  sortie: { modifierTypes: sortieData.modifierTypes, modifierDescriptions: sortieData.modifierDescriptions, bosses: sortieData.bosses },
  names,
};
await writeFile(new URL('../src/tables.json', import.meta.url), JSON.stringify(tables));
console.log(`nodes ${Object.keys(tables.nodes).length}, mission types ${Object.keys(tables.missionTypes).length}, names ${Object.keys(names).length}`);
