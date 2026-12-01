import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const url = new URL('../public/data/market.json', import.meta.url);
const previousUrl = process.env.PREVIOUS_MARKET_URL;
const client = 'WarframeFieldGuide/1.0 (+https://github.com/iallmost-code/warframe-field-guide)';
const headers = { 'User-Agent': client, Language: 'en', Platform: 'pc', 'Crossplay': 'true' };
const api = 'https://api.warframe.market/v2';
const oldLocal = await readFile(url, 'utf8').then(JSON.parse).catch(() => ({}));
const oldRemote = previousUrl ? await fetch(previousUrl, { signal: AbortSignal.timeout(8000) }).then(r => r.ok ? r.json() : {}).catch(() => ({})) : {};
// Persist a newer published snapshot before any fallible provider request.
if (Array.isArray(oldRemote.items) && oldRemote.items.length && Number.isFinite(Date.parse(oldRemote.updatedAt)) && (!Number.isFinite(Date.parse(oldLocal.updatedAt)) || Date.parse(oldRemote.updatedAt) > Date.parse(oldLocal.updatedAt))) {
  await writeFile(url, JSON.stringify(oldRemote));
  console.log(`Preserved the published market snapshot from ${oldRemote.updatedAt}.`);
}
if (process.argv.includes('--keep-published')) process.exit(0);
const previous = new Map();
for (const item of [...(oldLocal.items ?? []), ...(oldRemote.items ?? [])]) {
  const old = previous.get(item.slug);
  if (!old || Date.parse(item.sampledAt) > Date.parse(old.sampledAt)) previous.set(item.slug, item);
}
let lastCall = 0;

async function request(path) {
  await delay(Math.max(0, 425 - (Date.now() - lastCall)));
  lastCall = Date.now();
  const response = await fetch(api + path, { headers, signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`Market returned ${response.status}`);
  const result = await response.json();
  if (result.error || result.data == null) throw new Error('Invalid market response');
  return result.data;
}

const items = await request('/items');
if (!Array.isArray(items)) throw new Error('Market item manifest is not an array.');
const sets = items.filter(item => /_prime_set$/.test(item.slug)).map(item => ({
  slug: item.slug,
  name: item.i18n?.en?.name ?? item.slug.split('_').map(word => word[0].toUpperCase() + word.slice(1)).join(' '),
}));
const output = new Map(previous);
let failures = 0;
let consecutiveFailures = 0;
let refreshed = 0;
for (const item of sets) {
  try {
    const { sell, buy } = await request(`/orders/item/${item.slug}/top`);
    if (!Array.isArray(sell) || !Array.isArray(buy)) throw new Error('Market top orders are invalid');
    const sampledAt = new Date().toISOString();
    const prices = list => list.filter(order => order.visible && Number.isFinite(order.platinum)).map(order => order.platinum);
    const asking = prices(sell);
    const bidding = prices(buy);
    const ask = asking.length ? Math.min(...asking) : null;
    const bid = bidding.length ? Math.max(...bidding) : null;
    const history = [...previous.get(item.slug)?.history ?? [], { at: sampledAt, ask, bid }].slice(-90);
    output.set(item.slug, { ...item, ask, bid, sampleSize: asking.length, sampledAt, history });
    refreshed++;
    consecutiveFailures = 0;
  } catch (error) {
    failures++;
    consecutiveFailures++;
    console.warn(`${item.slug}: ${error.message}`);
    if (consecutiveFailures >= 3) {
      console.warn('Market provider is unavailable; stopped requests and retained prior samples.');
      break;
    }
  }
}
if (!refreshed) throw new Error('No valid market samples returned.');
const results = [...output.values()].sort((a, b) => a.name.localeCompare(b.name));
await writeFile(url, JSON.stringify({ source: 'Warframe.market', updatedAt: new Date().toISOString(), platform: 'PC crossplay', refreshed, refreshComplete: refreshed === sets.length, items: results }));
console.log(`Saved ${refreshed} fresh Prime set samples; ${results.length - refreshed} prior samples retained (${failures} request failures).`);
