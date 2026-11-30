import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const url = new URL('../public/data/market.json', import.meta.url);
const previousUrl = process.env.PREVIOUS_MARKET_URL;
const client = 'WarframeFieldGuide/1.0 (+https://github.com/iallmost-code/warframe-field-guide)';
const headers = { 'User-Agent': client, Language: 'en', Platform: 'pc', 'Crossplay': 'true' };
const api = 'https://api.warframe.market/v2';
const oldLocal = await readFile(url, 'utf8').then(JSON.parse).catch(() => ({}));
const oldRemote = previousUrl ? await fetch(previousUrl, { signal: AbortSignal.timeout(8000) }).then(r => r.ok ? r.json() : {}).catch(() => ({})) : {};
if (process.argv.includes('--keep-published')) {
  if (Array.isArray(oldRemote.items) && oldRemote.items.length && Date.parse(oldRemote.updatedAt) > Date.parse(oldLocal.updatedAt)) {
    await writeFile(url, JSON.stringify(oldRemote));
    console.log(`Preserved the published market snapshot from ${oldRemote.updatedAt}.`);
  }
  process.exit(0);
}
const previous = new Map([...(oldLocal.items ?? []), ...(oldRemote.items ?? [])].map(item => [item.slug, item]));
const fetchedAt = new Date().toISOString();
let lastCall = 0;

async function request(path) {
  await delay(Math.max(0, 425 - (Date.now() - lastCall)));
  lastCall = Date.now();
  const response = await fetch(api + path, { headers, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`Market returned ${response.status}`);
  return (await response.json()).data;
}

const items = await request('/items');
const sets = items.filter(item => /_prime_set$/.test(item.slug)).map(item => ({
  slug: item.slug,
  name: item.i18n?.en?.name ?? item.slug.split('_').map(word => word[0].toUpperCase() + word.slice(1)).join(' '),
}));
const output = [];
let failures = 0;
for (const item of sets) {
  try {
    const { sell = [], buy = [] } = await request(`/orders/item/${item.slug}/top`);
    const prices = list => list.filter(order => order.visible && Number.isFinite(order.platinum)).map(order => order.platinum);
    const asking = prices(sell);
    const bidding = prices(buy);
    const ask = asking.length ? Math.min(...asking) : null;
    const bid = bidding.length ? Math.max(...bidding) : null;
    const history = [...previous.get(item.slug)?.history ?? [], { at: fetchedAt, ask, bid }].slice(-90);
    output.push({ ...item, ask, bid, sampleSize: asking.length, sampledAt: fetchedAt, history });
  } catch (error) {
    failures++;
    if (previous.has(item.slug)) output.push(previous.get(item.slug));
    if (failures > 12) throw new Error('Market feed unavailable or rate-limited; preserve the previous snapshot.', { cause: error });
  }
}
if (!output.length || output.every(item => item.sampledAt !== fetchedAt)) throw new Error('No valid market samples returned.');
await writeFile(url, JSON.stringify({ source: 'Warframe.market', updatedAt: fetchedAt, platform: 'PC crossplay', items: output.sort((a, b) => a.name.localeCompare(b.name)) }));
console.log(`Saved ${output.length} Prime set market samples (${failures} request failures).`);
