import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createVaultIndex, getVaultRotation } from '../public/vault.mjs';

const data = name => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));
const index = createVaultIndex(data('catalog'));
const world = data('world');
const byName = name => index.entries.find(record => record.name === name);

test('the vault separates Founders, archived gear, and ordinary relic rewards', () => {
  for (const name of ['Excalibur Prime', 'Skana Prime', 'Lato Prime']) {
    assert.equal(byName(name).status, 'founder');
  }
  assert.equal(byName('Ash Prime').status, 'vaulted');
  assert.equal(byName('Lith A1 Relic').status, 'vaulted');
  assert.equal(byName('Burston Prime').status, 'regular');
  assert.equal(byName('Gotva Prime').status, 'other');
  assert.equal(byName('Artemis Bow Prime'), undefined);
  assert.equal(byName('Requiem Eterna Relic'), undefined);
});

test('each linked relic carries the particular Prime component as a reward', () => {
  const saryn = byName('Saryn Prime');
  assert.equal(saryn.parts.length, 4);
  const neuroptics = saryn.parts.find(part => part.name === 'Saryn Prime Neuroptics Blueprint');
  assert.ok(neuroptics.relics.some(relic => relic.name === 'Lith A1 Relic'));
  assert.ok(neuroptics.relics.every(relic => relic.rewards.some(reward => reward.name === neuroptics.name)));
  assert.ok(saryn.parts.every(part => part.relics.every(relic => relic.rewards.some(reward => reward.name === part.name))));
});

test('active vendor IDs map to gear or relics exactly and expire with the rotation', () => {
  const time = Date.parse(world.timestamp);
  const rotation = getVaultRotation(world, index, time);
  assert.equal(rotation.expiry, world.vaultTrader.expiry);
  assert.ok(rotation.offers.length > 0);
  assert.ok(rotation.offers.some(({ entry }) => entry.group === 'warframes'));
  assert.ok(rotation.offers.some(({ entry }) => entry.group === 'relics'));
  assert.ok(rotation.offers.every(({ entry }) => entry.status !== 'founder'));
  assert.equal(new Set(rotation.offers.map(({ entry }) => entry.uniqueName)).size, rotation.offers.length);
  assert.equal(getVaultRotation(world, index, Date.parse(rotation.expiry)), null);
  assert.equal(getVaultRotation(world, index, Date.parse(world.vaultTrader.activation) - 1), null);
  assert.equal(getVaultRotation({ timestamp: world.timestamp, vaultTrader: {} }, index, time), null);
});
