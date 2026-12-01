import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (name) => JSON.parse(readFileSync(new URL(`../public/data/${name}.json`, import.meta.url), 'utf8'));

test('catalog resolves an authentic item image, named crafting parts and a mod ranks table', () => {
  const { groups, source } = read('catalog');
  assert.match(source.revision, /^[a-f0-9]{40}$/);
  const excalibur = groups.warframes.find(({ name }) => name === 'Excalibur');
  assert.match(excalibur.image, /\/data\/img\/Excalibur\.png$/);
  assert.equal(excalibur.abilities.length, 4);
  const braton = groups.weapons.find(({ name }) => name === 'Braton Prime');
  assert.equal(braton.masteryReq, 8);
  assert.deepEqual(braton.damageByType, { impact: 1.75, puncture: 12.25, slash: 21 });
  assert.ok(braton.components.some(({ name }) => name === 'Braton Prime Receiver'));
  assert.ok(braton.components.some(({ name, itemCount }) => name === 'Orokin Cell' && itemCount === 10));
  assert.ok(groups.resources.some(({ name }) => name === 'Orokin Cell'));
  assert.deepEqual(groups.warframes.find(({ name }) => name === 'Jade').aura, ['aura', 'vazarin']);
  const serration = groups.mods.find(({ name }) => name === 'Serration');
  assert.equal(serration.fusionLimit, 10);
  assert.equal(serration.levelStats.length, 11);
  const vitalSense = groups.mods.filter(({ name }) => name === 'Vital Sense');
  assert.deepEqual(vitalSense[0].levelStats.at(-1).stats, ['+120% Critical Damage']);
  assert.ok(vitalSense.some(({ variant }) => variant === 'Expert'));
  assert.ok(groups.weapons.some(({ name, category, masterable }) => name === 'Sweeper Prime' && category === 'Companion Weapons' && masterable));
  assert.ok(groups.weapons.some(({ name, masteryItem }) => name === 'Vermisplicer' && masteryItem));
  assert.ok(groups.weapons.some(({ name, masteryItem }) => name === 'Raplak Prism' && masteryItem));
  // The image archive has no artwork for the Zid-An Arcanes yet; everything else needs its own.
  assert.ok(Object.values(groups).flat().every(({ image, name }) => image || /^Zid-An /.test(name)));
  const ids = Object.values(groups).flat().map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
});

test('official drops retain mission rotations, bounty stages and conditional enemy odds', () => {
  const { sections, byItem, updatedAt } = read('drops');
  assert.match(updatedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(sections.length >= 18);
  assert.ok(byItem.parry.some(({ location, rotation, chance }) => location === 'Mercury/Apollodorus (Survival)' && rotation === 'B' && chance === 7.69));
  assert.ok(sections.find(({ id }) => id === 'cetusRewards').rows.some(({ stage }) => stage === 'Stage 1'));
  const targetAcquired = byItem['target acquired'].find(({ location }) => location === 'Tusk Thumper Bull');
  assert.equal(targetAcquired.chance, 12.5);
  assert.equal(targetAcquired.tableChance, 15);
  assert.equal(targetAcquired.overallChance, 1.875);
  const thumper = byItem['sharrac teeth'].find(({ location }) => location === 'Tusk Thumper Doma');
  assert.equal(thumper.tableChance, 800);
  assert.equal(thumper.overallChance, undefined);
});

test('each relic is grouped once and its reward probabilities come from the matching refinement', () => {
  const { groups } = read('catalog');
  const name = 'Axi A1 Relic';
  const [relic, ...duplicates] = groups.relics.filter((item) => item.name === name);
  assert.equal(duplicates.length, 0);
  assert.equal(relic.tier, 'Axi');
  assert.deepEqual(relic.rewards, relic.refinements.Intact);
  assert.equal(relic.refinements.Intact.find(({ name }) => name === 'Akstiletto Prime Barrel').chance, 11);
  assert.equal(relic.refinements.Exceptional.find(({ name }) => name === 'Akstiletto Prime Barrel').chance, 13);
  assert.equal(groups.relics.filter(({ name }) => /^Requiem II Relic$/i.test(name)).length, 1);
});
