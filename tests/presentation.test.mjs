import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = path => readFile(new URL('../public/' + path, import.meta.url), 'utf8');
const files = await readdir(new URL('../public/data/', import.meta.url));
const written = await Promise.all(files.filter(name => /guides\.json$|acquisition\.json$/.test(name)).map(async name => [name, JSON.parse(await read('data/' + name))]));
const catalog = JSON.parse(await read('data/catalog.json'));

// Every string a player reads, leaving out the reference lists shown in the Sources tab.
function* strings(value, key = '') {
  if (key === 'sources') return;
  if (typeof value === 'string') yield value;
  else if (value && typeof value === 'object') for (const [name, child] of Object.entries(value)) yield* strings(child, name);
}

test('page text holds the information itself instead of sending players to a link', () => {
  const found = written.flatMap(([name, records]) => [...strings(records)].filter(text => /https?:\/\/|linked (wiki|source|page|current)|check (the )?official/i.test(text)).map(text => name + ': ' + text));
  assert.deepEqual(found, []);
});

test('no unfinished text reaches a page', () => {
  const found = written.flatMap(([name, records]) => [...strings(records)].filter(text => /undefined Relic|exported identity/.test(text)).map(text => name + ': ' + text));
  assert.deepEqual(found, []);
  assert.deepEqual(catalog.groups.warframes.filter(frame => /\|[A-Z_]+\|/.test(frame.passiveDescription ?? '')).map(frame => frame.name), []);
  assert.doesNotMatch(JSON.stringify(catalog), /undefined Relic/);
});

test('the subject page list never takes the related gear list', async () => {
  assert.match(await read('app.mjs'), /querySelector\('\.card-list:not\(\[data-subject-gear\]\)'\)/);
});

test('the offline page is gone and nothing still links to it', async () => {
  for (const name of ['app.mjs', 'index.html', 'live.mjs', 'vault.mjs', 'sw.js']) assert.doesNotMatch(await read(name), /#offline|offlinePage|CACHE_OFFLINE/, name);
});

test('a faction is only quoted with a rank it has', () => {
  const ranks = { 'Arbiters of Hexis': 'Principled|Authentic|Lawful|Crusader|Maxim', 'Cephalon Suda': 'Competent|Intriguing|Intelligent|Wise|Genius', 'New Loka': 'Humane|Bountiful|Benevolent|Pure|Flawless', 'The Perrin Sequence': 'Associate|Senior Associate|Executive|Senior Executive|Partner', 'Red Veil': 'Respected|Honored|Esteemed|Revered|Exalted', 'Steel Meridian': 'Brave|Valiant|Defender|Protector|General' };
  let checked = 0;
  for (const [name, records] of written) for (const text of strings(records)) {
    const [, faction, rank] = /^(.+?) sells it at the rank of (.+?) for /.exec(text) ?? [];
    if (!ranks[faction]) continue;
    checked++;
    assert.ok(ranks[faction].split('|').includes(rank), `${name}: ${text}`);
  }
  assert.ok(checked > 400);
});

test('Sirius & Orion has all seven abilities and the Zid-An Arcanes have a route', () => {
  const frame = catalog.groups.warframes.find(item => item.name === 'Sirius & Orion');
  assert.equal(frame.abilities.length, 7);
  const arcanes = catalog.groups.arcanes.filter(item => /^Zid-An /.test(item.name));
  assert.equal(arcanes.length, 5);
  const routes = written.find(([name]) => name === 'advanced-acquisition.json')[1].flatMap(route => route.names);
  assert.ok(arcanes.every(item => item.drops.length && routes.includes(item.name)));
  assert.ok(Object.values(catalog.groups).flat().every(item => (item.abilities ?? []).every(ability => !/\|[A-Z_]+\|/.test(ability.description ?? ''))));
});
