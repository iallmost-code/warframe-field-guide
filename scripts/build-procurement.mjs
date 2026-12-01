import { readFile, writeFile } from 'node:fs/promises';

const catalog = JSON.parse(await readFile(new URL('../public/data/catalog.json', import.meta.url)));
const gear = Object.values(catalog.groups).flat();
const named = new Map(gear.map(item => [item.name, item]));
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&#160;|&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const rows = html => [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(row => [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map(cell => text(cell[1])));
const routes = new Map();
const sources = ['Energy_Lab', 'Chem_Lab', 'Bio_Lab', 'Tenno_Lab', 'Blueprints'];
for (const page of sources) {
  const url = 'https://wiki.warframe.com/w/' + page;
  const html = process.argv.includes('--cached')
    ? await readFile(new URL('../../research-' + page + '.html', import.meta.url), 'utf8')
    : await fetch(url, { signal: AbortSignal.timeout(20000) }).then(async response => {
      if (!response.ok) throw new Error(`${page}: ${response.status}`);
      return response.text();
    });
  for (const cells of rows(html)) {
    const name = cells[0];
    if (!named.has(name) || routes.has(name)) continue;
    const lab = page !== 'Blueprints' ? page.replaceAll('_', ' ') : /Replicated from (.+? Lab)/.exec(cells[2] ?? '')?.[1];
    if (lab) {
      routes.set(name, {
        names: [name], method: 'Clan research', guideId: 'clan-research',
        summary: `${name} has a blueprint at the ${lab} in a Clan Dojo.`,
        steps: [`Join a clan and enter its Dojo. Open the ${lab} research console and select ${name}.`, 'If the research is complete, replicate your own blueprint for Credits. Research still in progress must finish before replication is possible.', 'Build your personal copy in the Foundry using its displayed recipe. Research contributions and personal crafting costs are separate.'],
        sources: [{ label: lab + ' research', url }],
      });
    } else if (page === 'Blueprints' && /Bought from Market/.test(cells[2] ?? '')) {
      const item = named.get(name);
      routes.set(name, {
        names: [name], method: 'Market blueprint', guideId: 'market-blueprints',
        summary: `Buy the ${name} blueprint for Credits through the in-game Market.`,
        steps: [`Open the Orbiter Market and search for ${name}. Open the item and choose its blueprint purchase.`, 'Check the Mastery requirement and the Credit cost in the purchase window.', ...(item.components?.length > 1 ? ['Farm the separate components listed below, craft any required subassemblies, then build and claim the finished gear in the Foundry.'] : ['Check the complete Foundry recipe before collecting materials, then craft and claim the item.'])],
        sources: [{ label: 'Blueprint acquisition index', url }],
      });
    }
  }
}
for (const name of ['Banshee', 'Nezha', 'Volt', 'Wukong', 'Zephyr', 'Amesha', 'Elytron', 'Itzal']) {
  if (!named.has(name)) continue;
  const lab = ['Amesha', 'Elytron', 'Itzal'].includes(name) ? 'Tenno Lab' : 'Tenno Lab';
  routes.set(name, {
    names: [name], method: 'Clan research', guideId: 'clan-research',
    summary: `Replicate ${name} blueprints from the ${lab} in a Clan Dojo.`,
    steps: ['Join a clan with the required research complete and enter its Dojo.', `Use the ${lab} console to replicate the main and component blueprints for ${name}.`, 'Craft the components first, then use them to build the main blueprint in your Foundry.'],
    sources: [{ label: 'Tenno Lab research', url: 'https://wiki.warframe.com/w/Tenno_Lab' }],
  });
}
await writeFile(new URL('../public/data/procurement-acquisition.json', import.meta.url), JSON.stringify([...routes.values()], null, 2));
console.log(`Mapped ${routes.size} exact item names to a verified Market or Clan research route.`);
