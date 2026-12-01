import { test } from 'node:test';
import assert from 'node:assert/strict';
const api = await import('../public/knowledge.mjs').catch(() => ({}));

test('acquisition uses an exact item identity and preserves multiple valid methods', () => {
  assert.equal(typeof api.acquisitionIndex, 'function');
  const methods = [{ names: ['Tenet Ferrox'], summary: 'Ergo Glast' }, { names: ['Ferrox'], summary: 'Energy Lab' }, { names: ['Ferrox'], summary: 'Alternative' }];
  const index = api.acquisitionIndex(methods);
  assert.equal(index.get('tenet ferrox')[0].summary, 'Ergo Glast');
  assert.equal(index.get('ferrox').length, 2);
  assert.equal(index.has('ferrox prime'), false);
});

test('coverage distinguishes a walkthrough from component drops and missing sources', () => {
  assert.equal(typeof api.sourceCoverage, 'function');
  const items = [{ name: 'Kuva Nukor' }, { name: 'Rhino', components: [{ name: 'Rhino Systems Blueprint', drops: [{ location: 'Fossa' }] }] }, { name: 'Unknown' }];
  const index = api.acquisitionIndex([{ names: ['Kuva Nukor'], summary: 'Lich hunt' }]);
  const result = api.sourceCoverage(items, index);
  assert.equal(result.detailed.length, 1);
  assert.equal(result.sourceOnly.length, 1);
  assert.deepEqual(result.missing.map(item => item.name), ['Unknown']);
});
