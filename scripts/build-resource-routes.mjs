import { readFile, readdir, writeFile } from 'node:fs/promises';
import { normalize } from '../public/core.mjs';

// Builds public/data/resource-acquisition.json: a self-contained "how to get it" route for every catalog
// resource that has no hand-written route. Hand-written routes live in the other *-acquisition.json files;
// the few resources the official data cannot describe are written out in scripts/resource-notes.json.

const dataDir = new URL('../public/data/', import.meta.url);
const read = async (name, base = dataDir) => JSON.parse(await readFile(new URL(name, base), 'utf8'));
const officialUrl = 'https://www.warframe.com/droptables';
const catalogUrl = 'https://github.com/WFCD/warframe-items';
const clean = (value) => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\|(\d+)\|/g, '$1').replace(/\s+/g, ' ').trim();
const sentence = (value) => /[.!?]$/.test(value) ? value : value + '.';
const locationPattern = /(?:Location:|Source:|Obtained from|Blueprint sold by)[\s\S]+/i;
const medallionPay = { Rare: '5,000', Uncommon: '1,000', Common: '500' };
// Each route points at the written guide that covers its kind of source, so readers can go deeper without leaving the site.
const guideFor = (method) => /medallion/i.test(method) ? 'relay-syndicates'
  : /imprint/i.test(method) ? 'companion-acquisition'
  : /event|operation|past|removed/i.test(method) ? 'event-gear'
  : 'open-world-materials';

export async function buildRoutes({ catalog, drops, written, notes, research }) {
  const dropRows = new Map(Object.entries(drops.byItem).map(([name, rows]) => [normalize(name), rows]));
  const noWiki = new Set(research.filter((row) => row.status === 'reference-unavailable').map((row) => normalize(row.name)));
  const routes = [];

  for (const item of catalog.groups.resources) {
    const key = normalize(item.name);
    if (written.has(key)) continue;
    const note = notes[item.name];
    const rows = dropRows.get(key) ?? [];
    const description = clean(item.description);
    const place = locationPattern.exec(description)?.[0].replace(/^(Location|Source):\s*/i, '').trim();
    const about = clean(description.replace(locationPattern, ''));
    const steps = [];
    let method = 'Item reference';
    let summary = about ? sentence(about) : `${item.name} is a catalog resource.`;

    if (note) {
      ({ method, summary } = note);
      steps.push(...note.steps);
      if (item.components?.length && note.recipe !== false) steps.push(`Crafting: it is built from ${item.components.map((part) => `${part.itemCount ?? 1}× ${part.name}`).join(', ')}.`);
    } else {
      const best = new Map();
      for (const row of rows) {
        const id = [row.location, row.rotation, row.stage].join('|');
        if (!best.has(id) || row.chance > best.get(id).chance) best.set(id, row);
      }
      const top = [...best.values()].sort((a, b) => b.chance - a.chance || String(a.location).localeCompare(b.location)).slice(0, 6);
      const tier = /SyndicateDogTags\/(?!Universal)\w+?(Rare|Uncommon)?DogTag$/.exec(item.uniqueName ?? '');
      if (item.type === 'Medallion' && tier) {
        const pay = medallionPay[tier[1] ?? 'Common'];
        method = 'Syndicate medallion';
        summary = `${sentence(about)} Redeeming it is worth ${pay} standing.`;
        steps.push(`This is the ${(tier[1] ?? 'Common').toLowerCase()} medallion for its syndicate and pays ${pay} standing when redeemed.`);
        steps.push('Faction syndicate medallions are documented as pickups in the daily Syndicate Alert missions: up to 8 per mission, picked up by interacting with each one on the map.');
        steps.push('Redeem it at the syndicate enclave in any Relay. This also gains standing with allied syndicates and loses it with opposing ones, as affinity does.');
      }
      if (place) {
        if (method === 'Item reference') method = 'Catalog location';
        steps.push(`Where it is found: ${sentence(place)}`);
      }
      if (top.length) {
        if (method === 'Item reference' || method === 'Catalog location') method = 'Published drop sources';
        const share = (row) => `${row.location}${row.rotation ? `, rotation ${row.rotation}` : ''}${row.stage ? `, ${row.stage}` : ''} — ${row.rarity}, ${row.chance}%`;
        steps.push(`Best published drop sources (${best.size} in total): ${top.map(share).join('; ')}.`);
        steps.push(`Chances are per roll of that reward table and are Digital Extremes' published figures. Open Drops in this guide and search for ${item.name} to see every row.`);
        if (summary === `${item.name} is a catalog resource.` || summary === sentence(about)) summary = `${sentence(about || item.name)} It has ${best.size} published drop source${best.size === 1 ? '' : 's'}; the best is ${top[0].location} at ${top[0].chance}%.`;
      }
      if (item.components?.length) {
        if (method === 'Item reference') method = 'Crafting';
        steps.push(`Crafting: it is built from ${item.components.map((part) => `${part.itemCount ?? 1}× ${part.name}`).join(', ')}.`);
      }
      if (!steps.length) {
        steps.push('The official drop tables and the item catalog list no mission, enemy or vendor source for this item.');
        steps.push('Do not plan a farm around it until a source is published.');
      }
    }

    const sources = [];
    if (rows.length) sources.push({ label: 'Digital Extremes - PC drop tables', url: officialUrl });
    sources.push({ label: 'WFCD - Warframe Items', url: catalogUrl });
    if (note?.wiki !== false && !noWiki.has(key)) sources.push({ label: `Warframe Wiki - ${item.name}`, url: `https://wiki.warframe.com/w/${encodeURIComponent(item.name.replace(/ /g, '_'))}` });
    routes.push({ names: [item.name], method, summary, steps, guideId: note?.guideId ?? guideFor(method), sources });
  }
  return routes.sort((a, b) => a.names[0].localeCompare(b.names[0]));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = (await readdir(dataDir)).filter((file) => file.endsWith('-acquisition.json') && file !== 'resource-acquisition.json');
  const written = new Set();
  for (const file of files) for (const route of await read(file)) for (const name of route.names) written.add(normalize(name));
  const routes = await buildRoutes({
    catalog: await read('catalog.json'),
    drops: await read('drops.json'),
    research: await read('resource-research.json').catch(() => []),
    notes: await read('resource-notes.json', new URL('../scripts/', import.meta.url)),
    written,
  });
  await writeFile(new URL('resource-acquisition.json', dataDir), JSON.stringify(routes, null, 2) + '\n');
  const count = (method) => routes.filter((route) => route.method === method).length;
  console.log(`Wrote ${routes.length} resource routes:`, Object.fromEntries([...new Set(routes.map((route) => route.method))].map((method) => [method, count(method)])));
}
