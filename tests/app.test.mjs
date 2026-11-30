import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';

const api = await import('../public/core.mjs').catch(() => ({}));

test('fresh deployments use revisioned app and stylesheet URLs that are available offline', async () => {
  const page = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const shell = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const asset of ['./app.mjs', './style.css', './editorial.css']) {
    const match = page.match(new RegExp(`["'](${asset.replaceAll('.', '\\.')}\\?v=[a-zA-Z0-9_-]+)["']`));
    assert.ok(match, `Missing revision on ${asset}`);
    assert.ok(shell.includes(`'${match[1]}'`), `Missing offline entry for ${match[1]}`);
  }
});

test('finds exact items, then related guide entries without punctuation sensitivity', () => {
  assert.equal(typeof api.searchEntries, 'function');
  const input = [
    { name: 'The Rhino Route', type: 'Farming', description: 'Farm Rhino Prime.' },
    { name: 'Rhino Prime', type: 'Warframe' },
    { name: 'Rhino', type: 'Warframe' },
  ];
  assert.deepEqual(api.searchEntries(input, 'rhino-prime').map(x => x.name), ['Rhino Prime', 'The Rhino Route']);
  assert.deepEqual(api.searchEntries(input, 'rhino', 'Farming').map(x => x.name), ['The Rhino Route']);
});

test('world-state countdown handles a missing or expired timestamp', () => {
  assert.equal(typeof api.timeLeft, 'function');
  assert.equal(api.timeLeft('2026-11-30T13:45:00Z', Date.parse('2026-11-30T12:00:00Z')), '1h 45m');
  assert.equal(api.timeLeft('2026-11-30T09:00:00Z', Date.parse('2026-11-30T12:00:00Z')), 'Ended');
  assert.equal(api.timeLeft('invalid', 0), 'Time unavailable');
});

test('searches structured drop fields by item and location', () => {
  assert.equal(typeof api.matchDrops, 'function');
  const rows = [{ name: 'Endo', location: 'Sedna/ Vodyanoi' }, { name: 'Rubedo', location: 'Sedna/ Kelpie' }];
  assert.deepEqual(api.matchDrops(rows, 'endo vodyanoi'), [rows[0]]);
});

test('guide browsing keeps the curated quest order while searches still prioritize exact matches', () => {
  assert.equal(typeof api.findGuides, 'function');
  const guide = (name, type) => ({ name, type, group: 'guides' });
  const authored = [guide('Quest Checklist', 'Quest'), guide('Vor’s Prize', 'Quest'), guide('The Teacher', 'Quest'), guide('Awakening', 'Progression')];
  assert.deepEqual(api.findGuides(authored, '', 'Quest').map(x => x.name), ['Quest Checklist', 'Vor’s Prize', 'The Teacher']);
  assert.deepEqual(api.findGuides(authored, 'teacher', '').map(x => x.name), ['The Teacher']);
});
