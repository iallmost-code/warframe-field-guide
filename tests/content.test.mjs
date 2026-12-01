import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contentPacks, acquisitionPacks, acquisitionIndex, subjectGuides, subjects } from '../public/knowledge.mjs';
import { normalize } from '../public/core.mjs';

const read = async name => JSON.parse(await readFile(new URL(`../public/data/${name}.json`, import.meta.url)));

test('every content pack loads and every acquisition route resolves to named gear and a real guide', async () => {
  const catalog = await read('catalog');
  const guides = [...await read('guides'), ...(await Promise.all(contentPacks.map(pack => read(pack + '-guides')))).flat()];
  const guideIds = guides.map(guide => guide.id);
  assert.equal(new Set(guideIds).size, guideIds.length, 'Duplicate guide IDs');
  const names = new Set(Object.values(catalog.groups).flatMap(items => items.flatMap(item => [item.name, ...item.components?.map(part => part.name) ?? []])));
  const rows = (await Promise.all(acquisitionPacks.map(pack => read(pack + '-acquisition')))).flat();
  for (const row of rows) {
    assert.ok(guideIds.includes(row.guideId), `Missing guide ${row.guideId}`);
    assert.ok(row.steps?.length >= 2, `Missing actionable steps for ${row.names}`);
    assert.ok(row.sources?.length, `Missing sources for ${row.names}`);
    assert.ok(row.names?.length && row.names.every(name => typeof name === 'string' && normalize(name)), 'Invalid acquisition names');
  }
  assert.ok(rows.some(row => row.names.some(name => names.has(name))), 'Acquisition data must overlap the catalog');
  for (const guide of guides) {
    assert.ok(guide.name && guide.description && guide.sections.length && guide.sources.length, `Incomplete guide ${guide.id}`);
    for (const source of guide.sources) assert.match(source.url, /^https:\/\//, `Invalid source on ${guide.id}`);
  }
  for (const subject of subjects) assert.ok(subjectGuides(guides, subject).length, `Subject without a guide: ${subject.id}`);
});

test('all Kuva, Tenet and Coda weapons have a researched acquisition walkthrough', async () => {
  const catalog = await read('catalog');
  const index = acquisitionIndex((await Promise.all(acquisitionPacks.map(pack => read(pack + '-acquisition')))).flat());
  const weapons = catalog.groups.weapons.filter(item => /^Kuva |^Tenet |\bCoda\b/.test(item.name));
  assert.ok(weapons.length >= 51);
  for (const item of weapons) assert.ok(index.has(normalize(item.name)), `Missing adversary acquisition: ${item.name}`);
  for (const name of ['Gyre', 'Narin', 'Aeolak', 'Hespar', 'Phenmor', 'Felarx', 'Laetum', 'Praedos', 'Innodem', 'Voidplume Pinion', 'Voidplume Quill']) {
    assert.ok(index.has(normalize(name)), `Missing Zariman acquisition: ${name}`);
  }
});
