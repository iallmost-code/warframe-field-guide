import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createVaultIndex, getVaultRotation, relicRewardRows } from '../public/vault.mjs';
import { acquisitionIndex, acquisitionPacks } from '../public/knowledge.mjs';

const dir = new URL('../public/data/', import.meta.url);
const data = name => JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8'));
const catalog = data('catalog');
const supplemental = data('catalog-acquisition');
const records = readdirSync(dir).filter(name => name.endsWith('-acquisition.json'))
  .flatMap(name => JSON.parse(readFileSync(new URL(name, dir), 'utf8')));
const guides = new Set(readdirSync(dir).filter(name => name.endsWith('guides.json'))
  .flatMap(name => JSON.parse(readFileSync(new URL(name, dir), 'utf8'))).map(item => item.id));

test('every non-resource catalog record has a documented route or explicit availability limitation', () => {
  const names = new Set(records.flatMap(record => record.names).map(name => name.toLocaleLowerCase()));
  for (const [group, items] of Object.entries(catalog.groups)) {
    if (group === 'resources') continue;
    for (const item of items) assert.ok(names.has(item.name.toLocaleLowerCase()), `${group}: ${item.name}`);
  }
  for (const route of supplemental) {
    assert.ok(route.method && route.summary && route.steps.length >= 2, route.names[0]);
    assert.ok(guides.has(route.guideId), `${route.names[0]}: ${route.guideId}`);
    assert.ok(route.sources.every(source => /^https:\/\//.test(source.url)), route.names[0]);
  }
});

test('special acquisition families do not inherit an invented ordinary relic or mission farm', () => {
  const route = name => supplemental.find(record => record.names.includes(name));
  assert.match(route('Primed Fury').method, /Daily Tribute/);
  assert.match(route('Primed Continuity').method, /Baro/);
  assert.match(route('Amarsetmod').method, /not a standalone/);
  assert.match(route('Primed Streamline').method, /Unavailable/);
  assert.match(route('Bahul Decoy').method, /not verified/);
  assert.match(route('Requiem Eterna Relic').summary, /cannot be refined/);
  assert.match(route('Requiem I Relic').summary, /legacy/i);
  assert.match(route('Oull').summary, /not an Eterna relic reward/);
  assert.match(route('Vacuum').summary, /Sentinel/);
  assert.equal(route('Amarsetmod').status, 'internal');
  assert.equal(route('Primed Streamline').status, 'unreleased');
  assert.equal(route('Requiem I Relic').status, 'legacy');
  for (const name of ['Primed Charged Chamber', 'Soaring Truth', 'Bahul Decoy', 'Jasvin Smoke']) {
    assert.equal(route(name).status, 'unverified', name);
  }
});

test('relic reward tiers use Intact slot odds even when community rarity bands disagree', () => {
  const relic = catalog.groups.relics.find(item => item.name === 'Axi A1 Relic');
  const intact = relicRewardRows(relic, 'Intact');
  const radiant = relicRewardRows(relic, 'Radiant');
  assert.equal(intact.filter(reward => reward.rarity === 'Common').length, 3);
  assert.equal(intact.filter(reward => reward.rarity === 'Uncommon').length, 2);
  assert.equal(intact.filter(reward => reward.rarity === 'Rare').length, 1);
  for (const reward of radiant) assert.equal(reward.rarity, intact.find(base => base.name === reward.name).rarity);
  assert.equal(radiant.find(reward => reward.rarity === 'Rare').chance, 10);
});

test('Prime browsing includes special Vanguard Axi relics and rejects stale vendor snapshots', () => {
  const index = createVaultIndex(catalog);
  assert.ok(index.entries.some(item => item.name === 'Vanguard C1 Relic'));
  const world = data('world');
  const time = Date.parse(world.timestamp);
  assert.ok(getVaultRotation(world, index, time));
  assert.equal(getVaultRotation(world, index, time + 31 * 60 * 1000), null);
  assert.equal(getVaultRotation(world, index, time - 6 * 60 * 1000), null);
});

test('verified procurement corrections replace erroneous blueprint-index claims', () => {
  const index = acquisitionIndex(acquisitionPacks.flatMap(pack => data(`${pack}-acquisition`)));
  for (const [name, expected] of [
    ['snipetron', /Event shop/], ['aklato', /built weapon/],
    ['dual raza', /Tenno Lab/], ['ether daggers', /Stolen Dreams/],
  ]) {
    const routes = index.get(name);
    assert.equal(routes.length, 1, name);
    assert.match(routes[0].method, expected, name);
    assert.equal(routes[0].overrides, true, name);
  }
  assert.match(index.get('opticor vandal')[0].summary, /100 accumulated Thermia/);
  assert.match(index.get('ignis wraith')[0].summary, /Clan Rank 10/);
  assert.match(index.get('heat sword')[0].summary, /Once Awake/);
});
