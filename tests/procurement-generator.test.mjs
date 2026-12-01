import assert from 'node:assert/strict';
import test from 'node:test';
import { procurementCandidates, verifyProcurementCandidate } from '../scripts/build-procurement.mjs';

test('research ingredient cells cannot create resource blueprint routes', () => {
  const catalog = { groups: {
    resources: [{ name: 'Rubedo' }, { name: 'Nano Spores' }],
    weapons: [{ name: 'Serro' }, { name: 'Dread' }],
  } };
  const table = '<table><tr><td>Serro</td><td>Research</td></tr><tr><td>Rubedo</td><td>100</td></tr><tr><td>Nano Spores</td><td>200</td></tr><tr><td>Dread</td><td>Ingredient example</td></tr></table>';
  const candidates = procurementCandidates(catalog, { Energy_Lab: table });
  assert.deepEqual(candidates.map(candidate => candidate.item.name), ['Serro', 'Dread']);
  const serro = candidates.find(candidate => candidate.item.name === 'Serro');
  const dread = candidates.find(candidate => candidate.item.name === 'Dread');
  assert.equal(verifyProcurementCandidate(serro, "==Acquisition==\nThe blueprint can be [[research]]ed from the [[Research/Energy Lab|Energy Lab]].\n==Notes=="), true);
  assert.equal(verifyProcurementCandidate(dread, '{{Acquisition|The blueprint drops from the [[Stalker]].}}\n==Notes=='), false);
});

test('stale Market index rows require a current item blueprint acquisition statement', () => {
  const candidate = { method: 'Market blueprint', item: { name: 'Example' } };
  assert.equal(verifyProcurementCandidate(candidate, '==Acquisition==\nA built Aklato can be purchased from the [[Market]] for {{cc|25,000}}.\n==Notes=='), false);
  assert.equal(verifyProcurementCandidate(candidate, '==Acquisition==\nThe blueprint is awarded by [[Stolen Dreams]].\n===History===\nThe blueprint was bought from the [[Market]].\n==Notes=='), false);
  assert.equal(verifyProcurementCandidate(candidate, '==Acquisition==\nThe blueprint is [[research]]ed in the Tenno Lab.\n==Notes=='), false);
  assert.equal(verifyProcurementCandidate(candidate, '{{Acquisition|The main [[blueprint]] can be purchased from the [[Market]].}}\n==Crafting=='), true);
});

test('research verification includes current prose following acquisition templates', () => {
  const candidate = { method: 'Clan research', lab: 'Chem Lab', item: { name: 'Ignis Wraith' } };
  const article = '{{Acquisition|The blueprint drops from Railjack caches.}}\n*The blueprint is available to research for clans rank 10 and above in the Chem Lab.\n==Notes==';
  assert.equal(verifyProcurementCandidate(candidate, article), true);
  assert.equal(verifyProcurementCandidate({ ...candidate, lab: 'Energy Lab' }, article), false);
});
