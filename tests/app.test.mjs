import assert from 'node:assert/strict';
import { test } from 'node:test';

const api = await import('../public/core.mjs').catch(() => ({}));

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
