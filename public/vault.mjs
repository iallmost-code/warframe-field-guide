import { normalize, searchEntries } from './core.mjs?v=3';
import { artHeading, escape, link, readData, sourcesTab, table } from './view.mjs?v=4';

const shop = 'https://www.warframe.com/en/shop/prime/resurgence';
const faq = 'https://support.warframe.com/hc/en-us/articles/4413725645453-Prime-Resurgence-FAQ';
const worldApi = 'https://api.warframestat.us/pc';
const founders = new Set(['Excalibur Prime', 'Lato Prime', 'Skana Prime']);
const groups = {
  warframes: 'Warframes',
  weapons: 'Weapons',
  relics: 'Relics',
  companions: 'Companions',
  archwing: 'Archwing',
};
const statusLabels = {
  vaulted: 'Vaulted from regular pool',
  resurgence: 'At Varzia',
  regular: 'Regular relic pool',
  founder: 'Founders exclusive',
  other: 'Check source',
};
const pageSize = 24;
const sortName = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true });
const groupRank = Object.keys(groups);
const storeKey = name => String(name ?? '').replace(/^\/Lotus\/StoreItems\//, '/Lotus/');
const searchLink = name => `<a href="#search/${encodeURIComponent(name)}">${escape(name)}</a>`;
const dropLink = (name, label = 'Official drops') => `<a href="#drops/${encodeURIComponent(name)}">${escape(label)}</a>`;

export function createVaultIndex(catalog) {
  const byReward = new Map();
  const source = catalog.groups ?? {};
  const relics = (source.relics ?? []).filter(relic => /^(Lith|Meso|Neo|Axi) \S+ Relic$/.test(relic.name));
  for (const relic of relics) {
    for (const reward of relic.rewards ?? []) {
      const key = normalize(reward.name ?? reward.item);
      if (!key) continue;
      if (!byReward.has(key)) byReward.set(key, new Set());
      byReward.get(key).add(relic);
    }
  }

  const entries = relics.map(item => ({
    ...item,
    group: 'relics',
    status: item.vaulted === true ? 'vaulted' : item.vaulted === false ? 'regular' : 'other',
    keywords: (item.rewards ?? []).map(reward => reward.name ?? reward.item),
  }));

  for (const group of groupRank.filter(group => group !== 'relics')) {
    for (const item of source[group] ?? []) {
      if ((!item.isPrime && !item.name.endsWith(' Prime')) || item.category === 'Exalted') continue;
      const parts = (item.components ?? [])
        .filter(part => part.name?.startsWith(`${item.name} `))
        .map(part => ({ name: part.name, relics: [...(byReward.get(normalize(part.name)) ?? [])].sort(sortName) }));
      const status = founders.has(item.name) ? 'founder'
        : item.vaulted === true && parts.length ? 'vaulted'
          : item.vaulted === false && parts.length && parts.every(part => part.relics.some(relic => relic.vaulted === false)) ? 'regular' : 'other';
      entries.push({ ...item, group, status, parts, keywords: parts.map(part => part.name) });
    }
  }

  entries.sort((a, b) => groupRank.indexOf(a.group) - groupRank.indexOf(b.group) || sortName(a, b));
  return { entries, byId: new Map(entries.filter(item => item.uniqueName).map(item => [storeKey(item.uniqueName), item])) };
}

export function getVaultRotation(world, index, now = Date.now()) {
  const trader = world?.vaultTrader;
  const snapshot = Date.parse(world?.timestamp);
  const activation = Date.parse(trader?.activation);
  const expiry = Date.parse(trader?.expiry);
  if (!(activation <= snapshot && snapshot < expiry && activation <= now && now < expiry) || !Array.isArray(trader?.inventory)) return null;

  const matched = new Map();
  for (const offer of trader.inventory) {
    const entry = index.byId.get(storeKey(offer.uniqueName));
    if (entry && entry.status !== 'founder') matched.set(entry.uniqueName, { entry });
  }
  const offers = [...matched.values()].sort((a, b) => groupRank.indexOf(a.entry.group) - groupRank.indexOf(b.entry.group) || sortName(a.entry, b.entry));
  return { timestamp: world.timestamp, expiry: trader.expiry, offers };
}

const displayDate = (value, withTime = false) => new Date(value).toLocaleString(undefined, withTime
  ? { dateStyle: 'medium', timeStyle: 'short' }
  : { dateStyle: 'medium', timeZone: 'UTC' });

function dateText(value, withTime = false) {
  return Number.isFinite(Date.parse(value)) ? `<time datetime="${escape(value)}">${escape(displayDate(value, withTime))}</time>` : '';
}

function thumb(item) {
  if (typeof item.image !== 'string' || !/^(https:\/\/|\.\/assets\/)/i.test(item.image)) return '';
  return `<img class="entry-thumb" src="${escape(item.image)}" alt="" width="60" height="54" loading="lazy">`;
}

function clearFailedImages(node) {
  for (const image of node.querySelectorAll('img')) {
    if (image.complete && !image.naturalWidth) image.remove();
    else image.addEventListener('error', () => image.remove(), { once: true });
  }
}

function partSources(part, rotating) {
  if (!part.relics.length) return 'No matching relic in the catalog';
  const sources = [
    ['At Varzia', part.relics.filter(relic => rotating.has(relic.uniqueName))],
    ['Regular pool', part.relics.filter(relic => !rotating.has(relic.uniqueName) && relic.vaulted === false)],
    ['Vaulted', part.relics.filter(relic => !rotating.has(relic.uniqueName) && relic.vaulted === true)],
    ['Check source', part.relics.filter(relic => !rotating.has(relic.uniqueName) && typeof relic.vaulted !== 'boolean')],
  ];
  return sources.filter(([, relics]) => relics.length)
    .map(([label, relics]) => `<div><strong>${label}</strong> ${relics.map(relic => searchLink(relic.name)).join(', ')}</div>`).join('');
}

function relicDetails(item, status) {
  const note = status === 'resurgence' ? 'Exchange earned Aya with Varzia for this relic during the listed rotation.'
    : status === 'vaulted' ? 'You can open a copy you own in a matching Void Fissure or trade for a copy.'
      : status === 'regular' ? 'Look up this relic in the drop tables to find published mission rewards.' : 'Check the Codex and in-game Relic Segment for acquisition details.';
  const rewards = (item.rewards ?? []).map(reward => {
    const name = reward.name ?? reward.item;
    const chance = Number.isFinite(reward.chance) ? `${reward.chance}%` : '—';
    return [searchLink(name), escape(reward.rarity ?? '—'), chance];
  });
  return `<p>${note}</p>${rewards.length ? table(['Intact relic reward', 'Rarity', 'Chance'], rewards) : '<p class="muted">No rewards are listed in the catalog.</p>'}`;
}

function gearDetails(item, status, rotating) {
  if (status === 'founder') return '<p>This item was exclusive to the original Founders program and does not return through Prime Resurgence.</p>';
  const date = dateText(item.vaultDate);
  const note = status === 'resurgence' ? '<p>Varzia has this gear for Regal Aya. Use the matching relics below for the gameplay route.</p>'
    : status === 'vaulted' && date ? `<p>First vaulted ${date}.</p>` : '';
  let acquisition = '';
  if (item.parts.length) acquisition = table(['Prime component', 'Matching relics', 'Published drops'], item.parts.map(part => [
    searchLink(part.name), partSources(part, rotating), dropLink(part.name),
  ]));
  else if (item.name === 'Gotva Prime') acquisition = '<p>Baro Ki’Teer can stock this weapon. Check his inventory when he visits.</p>';
  else acquisition = '<p>The catalog has no relic component list for this item. Check its Codex or Wiki acquisition notes.</p>';
  return note + acquisition;
}

function entryCard(item, rotating) {
  const status = rotating.has(item.uniqueName) ? 'resurgence' : item.status;
  const original = status === 'resurgence' && item.status === 'vaulted' ? ' · Vaulted from regular pool' : '';
  const detail = item.group === 'relics' ? relicDetails(item, status) : gearDetails(item, status, rotating);
  return `<details class="entry-card" data-vault-entry="${escape(item.name)}"><summary>${thumb(item)}<span class="entry-meta"><strong>${escape(item.name)}</strong><small>${escape(groups[item.group])} · <span class="vault-tag" data-vault-tag="${status}">${statusLabels[status]}</span>${original}</small></span></summary>
    <div class="entry-body">${detail}<div class="buttons">${searchLink(item.name)}${item.group === 'relics' ? dropLink(item.name) : ''}</div>${item.group === 'relics' ? '' : sourcesTab([{ url: item.wikiUrl, label: 'Warframe Wiki' }])}</div></details>`;
}

function shopPanel(rotation, live) {
  if (!rotation) return `<p class="muted">${live === null ? 'Checking Varzia’s current rotation…' : 'Current shop data is unavailable. Check the official shop or visit Varzia in Maroo’s Bazaar.'}</p>`;
  const gear = rotation.offers.filter(({ entry }) => entry.group !== 'relics');
  const relics = rotation.offers.filter(({ entry }) => entry.group === 'relics');
  return `<p class="muted">${live ? 'PC world state' : 'PC world-state snapshot'} from ${dateText(rotation.timestamp, true)} · Listed through ${dateText(rotation.expiry, true)}</p>
    ${gear.length ? `<div class="vault-offers" aria-label="Featured Prime gear">${gear.map(({ entry }) => `<a class="secondary-button" href="#search/${encodeURIComponent(entry.name)}">${thumb(entry)}${escape(entry.name)}</a>`).join('')}</div>` : ''}
    ${relics.length ? `<p><strong>Relics for Aya</strong> ${relics.map(({ entry }) => searchLink(entry.name)).join(' · ')}</p>` : ''}
    ${rotation.offers.length ? '' : '<p class="muted">This rotation’s offers could not be matched to the catalog. Check the official shop or Varzia in-game.</p>'}`;
}

async function readLiveWorld() {
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
  const response = await fetch(local ? './api/world' : worldApi, { signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`World state returned ${response.status}`);
  return response.json();
}

export async function renderVault(root, catalog, current, query = '') {
  const index = createVaultIndex(catalog);
  root.innerHTML = artHeading('vault', 'Prime Vault', 'Find a vaulted Prime, check which relic contains its parts, and see what Varzia is offering.', {
    secondary: ['#guide/vaulted-prime', 'How to get a vaulted Prime'],
  }) + `
    <div class="toolbar"><button type="button" class="primary-button" data-vault-jump>Browse vaulted gear</button></div>
    <div class="live-grid vault-overview">
      <section class="panel"><h2>What vaulted means</h2><p>The relic has rotated out of regular rewards. Copies you own still work in Void Fissures, and you can trade eligible relics and Prime parts with other players.</p><p>Some Prime items and relics also have special sources, such as Baro Ki’Teer.</p></section>
      <section class="panel"><h2>How Prime Resurgence works</h2><p>Earn Aya from Void missions and bounties, then exchange it for rotating relics at Varzia in Maroo’s Bazaar. Regal Aya is the paid route for gear and cosmetics.</p><p>${searchLink('Excalibur Prime')}, ${searchLink('Skana Prime')}, and ${searchLink('Lato Prime')} are exclusive to the original Founders program.</p>${sourcesTab([{ url: faq, label: 'Official FAQ' }])}</section>
    </div>
    <section class="panel vault-rotation"><h2>Varzia’s rotation</h2><div data-vault-shop aria-live="polite"></div>${sourcesTab([{ url: shop, label: 'Official Prime Resurgence shop' }])}</section>
    <section aria-labelledby="vault-browser"><div class="group-heading"><h2 id="vault-browser">Browse Prime gear and relics</h2></div>
      <div class="toolbar">
        <input type="search" aria-label="Search Prime gear and relics" data-vault-search placeholder="Try Ash Prime or Lith A1">
        <select aria-label="Item category" data-vault-group><option value="">All categories</option>${Object.entries(groups).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select>
        <select aria-label="Availability" data-vault-status><option value="">All availability</option>${Object.entries(statusLabels).map(([id, name]) => `<option value="${id}"${id === 'vaulted' ? ' selected' : ''}>${name}</option>`).join('')}</select>
      </div>
      <p class="count" role="status" data-vault-count></p><div class="card-list" data-vault-entries></div>
      <div class="catalog-footer"><button type="button" class="secondary-button" data-vault-more hidden>Load more</button></div>
    </section>
    <p class="footnote">The regular pool and vault labels use the community catalog${catalog.updatedAt ? ` snapshot from ${dateText(catalog.updatedAt)}` : ''}. Official drop tables${catalog.source?.dropUpdatedAt ? ` are dated ${dateText(catalog.source.dropUpdatedAt)}` : ' are listed per item'}. Varzia's rotation comes from WarframeStat.us.</p>${sourcesTab([{ url: catalog.source?.url, label: 'Community catalog' }, { url: 'https://docs.warframestat.us/', label: 'Varzia data via WarframeStat.us' }])}`;

  const search = root.querySelector('[data-vault-search]');
  const group = root.querySelector('[data-vault-group]');
  const status = root.querySelector('[data-vault-status]');
  const count = root.querySelector('[data-vault-count]');
  const list = root.querySelector('[data-vault-entries]');
  const more = root.querySelector('[data-vault-more]');
  const shopTarget = root.querySelector('[data-vault-shop]');
  search.value = query;
  if (query) status.value = '';
  root.querySelector('[data-vault-jump]').addEventListener('click', () => {
    search.focus();
    search.scrollIntoView({ block: 'center' });
  });
  let matches = [];
  let rotating = new Set();
  let shown = 0;

  const showMore = () => {
    const next = matches.slice(shown, shown + pageSize);
    list.insertAdjacentHTML('beforeend', next.map(item => entryCard(item, rotating)).join(''));
    shown += next.length;
    more.hidden = shown >= matches.length;
    count.textContent = matches.length ? `Showing ${shown} of ${matches.length.toLocaleString()} entries.` : index.entries.length ? 'No entries match these filters.' : 'The catalog snapshot is unavailable.';
    clearFailedImages(list);
  };

  const paintEntries = () => {
    const open = new Set([...list.querySelectorAll('details[open]')].map(item => item.dataset.vaultEntry));
    const query = search.value.trim();
    const selectedStatus = status.value;
    const filtered = index.entries.filter(item => (!group.value || item.group === group.value) && (
      !selectedStatus || (selectedStatus === 'resurgence' ? rotating.has(item.uniqueName) : item.status === selectedStatus)
    ));
    matches = query ? searchEntries(filtered, query) : filtered;
    list.replaceChildren();
    shown = 0;
    showMore();
    for (const card of list.querySelectorAll('details')) card.open = open.has(card.dataset.vaultEntry);
  };

  const paintShop = (rotation, live) => {
    rotating = new Set(rotation?.offers.map(({ entry }) => entry.uniqueName));
    shopTarget.innerHTML = shopPanel(rotation, live);
    clearFailedImages(shopTarget);
    paintEntries();
  };

  search.addEventListener('input', paintEntries);
  group.addEventListener('change', paintEntries);
  status.addEventListener('change', paintEntries);
  more.addEventListener('click', showMore);
  paintShop(null, null);

  let hasLiveRotation = false;
  const liveRequest = readLiveWorld().then(world => {
    const rotation = getVaultRotation(world, index);
    if (rotation && current()) {
      hasLiveRotation = true;
      paintShop(rotation, true);
    }
  }).catch(() => {});
  const snapshot = await readData('world').catch(() => null);
  if (current() && !hasLiveRotation) paintShop(getVaultRotation(snapshot, index), null);
  await liveRequest;
  if (current() && !hasLiveRotation) paintShop(getVaultRotation(snapshot, index), false);
}
