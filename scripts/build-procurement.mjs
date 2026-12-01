import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&#160;|&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const rows = html => [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(row => [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map(cell => text(cell[1])));
const norm = value => value.replaceAll('_', ' ').toLowerCase();
const sources = ['Energy_Lab', 'Chem_Lab', 'Bio_Lab', 'Tenno_Lab', 'Blueprints'];

// Research pages contain nested ingredient tables. Their cells can nominate a
// candidate, but never establish that the named item has a research blueprint.
export function procurementCandidates(catalog, pages) {
  const gear = Object.entries(catalog.groups).filter(([group]) => group !== 'resources').flatMap(([, items]) => items);
  const named = new Map(gear.map(item => [item.name, item]));
  const candidates = new Map();
  for (const [page, html] of Object.entries(pages)) {
    for (const cells of rows(html)) {
      const name = cells[0];
      if (!named.has(name) || candidates.has(name)) continue;
      const lab = page !== 'Blueprints' ? page.replaceAll('_', ' ') : /Replicated from (.+? Lab)/.exec(cells[2] ?? '')?.[1];
      if (lab) candidates.set(name, { item: named.get(name), lab, method: 'Clan research' });
      else if (page === 'Blueprints' && /Bought from Market/.test(cells[2] ?? '')) candidates.set(name, { item: named.get(name), method: 'Market blueprint' });
    }
  }
  for (const name of ['Banshee', 'Nezha', 'Volt', 'Wukong', 'Zephyr', 'Amesha', 'Elytron', 'Itzal']) {
    if (named.has(name)) candidates.set(name, { item: named.get(name), lab: 'Tenno Lab', method: 'Clan research' });
  }
  return [...candidates.values()];
}

export function acquisitionText(wikitext) {
  const start = wikitext.search(/\{\{Acquisition(?:\||\}\})/i);
  if (start >= 0) {
    let depth = 0;
    for (let cursor = start; cursor < wikitext.length - 1; cursor++) {
      if (wikitext.slice(cursor, cursor + 2) === '{{') { depth++; cursor++; }
      else if (wikitext.slice(cursor, cursor + 2) === '}}') {
        if (--depth === 0) {
          const body = wikitext.slice(start, cursor + 2);
          // The template can contain only the first route, with additional
          // current routes immediately following it before the next heading.
          return body + wikitext.slice(cursor + 2).split(/\n==/)[0];
        }
        cursor++;
      }
    }
  }
  return wikitext.match(/==\s*Acquisition\s*==([\s\S]*?)(?=\n==[^=]|$)/i)?.[1]?.split(/\n===\s*Histor/i)[0] ?? '';
}

export function verifyProcurementCandidate(candidate, wikitext) {
  const acquisition = acquisitionText(wikitext);
  if (candidate.method === 'Clan research') {
    const lab = candidate.lab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return /research/i.test(acquisition) && new RegExp(`(?:Research/)?${lab}`, 'i').test(acquisition);
  }
  // The Market can sell a built weapon, and an index can preserve obsolete
  // purchase rows. Require an item's own acquisition text to specify a blueprint.
  return /blueprints?[^.!\n]{0,180}\[\[Market(?:\||\]\])|\[\[Market(?:\||\]\])[^.!\n]{0,180}blueprints?/i.test(acquisition);
}

async function wikiEvidence(candidates) {
  const pages = new Map();
  const titles = [...new Set(candidates.flatMap(({ item }) => [item.name, decodeURIComponent((item.wikiUrl ?? '/w/' + item.name).split('/w/')[1]).replaceAll('_', ' ')]))];
  const load = async requested => {
    for (let cursor = 0; cursor < requested.length; cursor += 40) {
      const batch = requested.slice(cursor, cursor + 40);
      const query = new URLSearchParams({ action: 'query', format: 'json', redirects: '1', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|') });
      const response = await fetch('https://wiki.warframe.com/api.php?' + query, { signal: AbortSignal.timeout(20000) });
      if (!response.ok) throw new Error(`Wiki acquisition verification: ${response.status}`);
      const result = await response.json();
      if (!result.query) throw new Error('Wiki acquisition verification returned no pages');
      for (const page of Object.values(result.query.pages ?? {})) pages.set(norm(page.title), page.revisions?.[0]?.slots?.main?.['*'] ?? '');
      for (const alias of [...(result.query.redirects ?? []), ...(result.query.normalized ?? [])].reverse()) {
        if (pages.has(norm(alias.to))) pages.set(norm(alias.from), pages.get(norm(alias.to)));
      }
    }
  };
  await load(titles);
  const main = [...pages].filter(([, value]) => /\{\{(?:Warframe|Companion|Archwing)Page/.test(value)).map(([title]) => title + '/Main');
  await load(main);
  return item => {
    const title = decodeURIComponent((item.wikiUrl ?? '/w/' + item.name).split('/w/')[1]);
    return [item.name + '/Main', title + '/Main', item.name, title].map(name => pages.get(norm(name)) ?? '').find(value => acquisitionText(value)) ?? '';
  };
}

export async function buildProcurement() {
  const catalog = JSON.parse(await readFile(new URL('../public/data/catalog.json', import.meta.url)));
  const pages = {};
  for (const page of sources) {
    const url = 'https://wiki.warframe.com/w/' + page;
    pages[page] = process.argv.includes('--cached')
      ? await readFile(new URL('../../research-' + page + '.html', import.meta.url), 'utf8')
      : await fetch(url, { signal: AbortSignal.timeout(20000) }).then(async response => {
        if (!response.ok) throw new Error(`${page}: ${response.status}`);
        return response.text();
      });
  }
  const candidates = procurementCandidates(catalog, pages);
  const evidence = await wikiEvidence(candidates);
  const routes = [];
  for (const candidate of candidates) {
    const { item, lab, method } = candidate;
    if (!verifyProcurementCandidate(candidate, evidence(item))) {
      console.warn(`Excluded unverified ${method} index candidate: ${item.name}`);
      continue;
    }
    const name = item.name;
    routes.push({
      names: [name], method, guideId: lab ? 'clan-research' : 'market-blueprints', status: 'verified', checkedAt: new Date().toISOString(),
      summary: lab ? `Replicate ${name} blueprints from the ${lab} in a Clan Dojo.` : `Buy the ${name} blueprint for Credits through the in-game Market.`,
      steps: lab ? [
        `Join a clan and open the ${lab} research console. Check the required research for ${name}.`,
        'Complete any prerequisite research, then replicate your personal blueprint for Credits.',
        'Craft required components and collect the complete personal recipe before starting the final Foundry build.',
      ] : [
        `Open the Orbiter Market, search for ${name} and choose its blueprint purchase.`,
        'Check the Credit cost and Mastery requirement. Collect the full Foundry recipe, including separately acquired components or crafted weapons.',
        'Build and claim the finished item in the Foundry.',
      ],
      sources: [{ label: 'Verified item acquisition', url: item.wikiUrl ?? 'https://wiki.warframe.com/w/' + encodeURIComponent(name.replaceAll(' ', '_')) }],
    });
  }
  await writeFile(new URL('../public/data/procurement-acquisition.json', import.meta.url), JSON.stringify(routes, null, 2) + '\n');
  console.log(`Mapped ${routes.length} item names after individual acquisition verification; excluded ${candidates.length - routes.length} table candidates. Resource routes are owned by the resource acquisition pack.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await buildProcurement();
