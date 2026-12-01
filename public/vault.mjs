import { normalize, searchEntries } from './core.mjs?v=3';
import { artHeading, escape, link, readData, sourcesTab, table } from './view.mjs?v=5';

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
  vaulted: 'Vaulted · catalog snapshot',
  resurgence: 'At Varzia',
  regular: 'Regular pool · catalog snapshot',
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
  const relics = (source.relics ?? []).filter(relic => /^(Lith|Meso|Neo|Axi|Vanguard) \S+ Relic$/.test(relic.name));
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
  // A long-running shop interval does not make an old world-state capture current.
  if (!(activation <= snapshot && snapshot < expiry && activation <= now && now < expiry)
    || now - snapshot > 30 * 60 * 1000 || snapshot - now > 5 * 60 * 1000
    || !Array.isArray(trader?.inventory)) return null;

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

export function relicRewardRows(item, refinement = 'Intact') {
  const intact = item.refinements?.Intact ?? item.rewards ?? [];
  const selected = item.refinements?.[refinement] ?? intact;
  return selected.map(reward => {
    const original = intact.find(base => (base.name ?? base.item) === (reward.name ?? reward.item));
    // Catalog rarity strings describe drop-table rarity bands, not the relic UI's
    // three common/two uncommon/one rare slots. Infer those slots from Intact odds.
    const rarity = intact.length === 6 && Number.isFinite(original?.chance)
      ? original.chance > 20 ? 'Common' : original.chance > 5 ? 'Uncommon' : 'Rare'
      : reward.rarity ?? '—';
    return { ...reward, rarity };
  });
}

function relicDetails(item, status, refinement) {
  const note = status === 'resurgence' ? 'Exchange earned Aya with Varzia for this relic during the listed rotation.'
    : status === 'vaulted' ? 'You can open a copy you own in a matching Void Fissure or trade for a copy.'
      : status === 'regular' ? 'Look up this relic in the drop tables to find published mission rewards.' : 'Check the Codex and in-game Relic Segment for acquisition details.';
  const rewards = relicRewardRows(item, refinement).map(reward => {
    const name = reward.name ?? reward.item;
    const chance = Number.isFinite(reward.chance) ? `${reward.chance}%` : '—';
    return [searchLink(name), escape(reward.rarity ?? '—'), chance];
  });
  return `<p>${note}</p><p class="muted">Equip this ${item.name.startsWith('Vanguard') ? 'Axi-class' : escape(item.tier ?? item.name.split(' ')[0])} relic in a matching Void Fissure, collect 10 Reactant, and finish the reward interval. You select one eligible reward; the relic is consumed.</p>${rewards.length ? table([`${refinement} relic reward`, 'Reward tier', 'Chance'], rewards) : '<p class="muted">No rewards are listed in the catalog.</p>'}`;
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

function entryCard(item, rotating, refinement) {
  const status = rotating.has(item.uniqueName) ? 'resurgence' : item.status;
  const original = status === 'resurgence' && item.status === 'vaulted' ? ' · Vaulted from regular pool' : '';
  const detail = item.group === 'relics' ? relicDetails(item, status, refinement) : gearDetails(item, status, rotating);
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
  const response = await fetch(local ? './api/world' : worldApi, { cache: 'no-store', signal: AbortSignal.timeout(9000) });
  if (!response.ok) throw new Error(`World state returned ${response.status}`);
  return response.json();
}

export async function renderVault(root, catalog, current, query = '') {
  const index = createVaultIndex(catalog);
  const primeFrames = index.entries.filter(item => item.group === 'warframes' && item.status !== 'founder');
  const primeWeapons = index.entries.filter(item => item.group === 'weapons' && item.status !== 'founder');
  const featured = ['Saryn Prime', 'Wisp Prime', 'Revenant Prime', 'Ash Prime']
    .map(name => primeFrames.find(item => item.name === name)).filter(Boolean);
  root.innerHTML = artHeading('vault', 'Prime Vault', 'The Orokin collection. Trace each Prime to its components, relics and acquisition route.', {
    label: 'PRIME ARCHIVE · RELICS · RESURGENCE',
    secondary: ['#guide/vaulted-prime', 'How to get a vaulted Prime'],
  }).replace('art-header ', 'art-header vault-hero ') + `
    <div class="vault-stats" aria-label="Prime catalog collection counts">
      <div><strong>${primeFrames.length}</strong><span>Prime Warframes</span></div>
      <div><strong>${primeWeapons.length}</strong><span>Prime weapons</span></div>
      <div><strong>${index.entries.filter(item => item.group === 'relics').length}</strong><span>Prime relics</span></div>
      <div><strong>4</strong><span>Refinement levels</span></div>
    </div>
    <section class="vault-collection" aria-labelledby="prime-collection-title">
      <div class="group-heading"><div><p class="eyebrow">THE PRIME COLLECTION</p><h2 id="prime-collection-title">Choose a Prime. Follow every part.</h2></div></div>
      <div class="vault-showcase">${featured.map(item => `<button type="button" class="vault-showcase-card" data-prime-pick="${escape(item.name)}"><img src="${escape(item.image)}" alt="" loading="lazy"><span class="vault-showcase-copy"><strong>${escape(item.name)}</strong><small>${item.parts.length} blueprint / component routes</small></span></button>`).join('')}</div>
    </section>
    <div class="toolbar"><button type="button" class="primary-button" data-vault-jump>Browse vaulted gear</button></div>
    <div class="live-grid vault-overview">
      <section class="panel"><h2>What vaulted means</h2><p>The relic has rotated out of regular rewards. Copies you own still work in Void Fissures, and you can trade eligible relics and Prime parts with other players.</p><p>Some Prime items and relics also have special sources, such as Baro Ki’Teer.</p></section>
      <section class="panel"><h2>How Prime Resurgence works</h2><p>Earn Aya from Void missions and bounties, then exchange it for rotating relics at Varzia in Maroo’s Bazaar. Regal Aya is the paid route for gear and cosmetics.</p><p>${searchLink('Excalibur Prime')}, ${searchLink('Skana Prime')}, and ${searchLink('Lato Prime')} are exclusive to the original Founders program.</p>${sourcesTab([{ url: faq, label: 'Official FAQ' }])}</section>
    </div>
    <section class="panel vault-rotation"><div class="group-heading"><h2>Varzia’s rotation</h2><button type="button" class="secondary-button" data-vault-refresh>Refresh inventory</button></div><div data-vault-shop aria-live="polite"></div><p class="muted">Refreshes every 60 seconds while this page is active.</p>${sourcesTab([{ url: shop, label: 'Official Prime Resurgence shop' }])}</section>
    <section class="panel vault-route"><h2>From collection to Foundry</h2><ol><li><strong>Choose the exact Prime.</strong> Open its card and find each required blueprint or component.</li><li><strong>Choose a relic.</strong> Compare its reward tier and current acquisition evidence. A vaulted copy you own still opens.</li><li><strong>Refine for your reward.</strong> Standard rare-part odds rise from 2% Intact to 10% Radiant; common parts favor Intact. A squad’s shared reward choices can improve your options.</li><li><strong>Open and assemble.</strong> Collect 10 Reactant in the matching Fissure, select the part, then complete its Foundry recipe.</li></ol></section>
    <section aria-labelledby="vault-browser"><div class="group-heading"><h2 id="vault-browser">Browse Prime gear and relics</h2></div>
      <div class="toolbar">
        <input type="search" aria-label="Search Prime gear and relics" data-vault-search placeholder="Try Ash Prime or Lith A1">
        <select aria-label="Item category" data-vault-group><option value="">All categories</option>${Object.entries(groups).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select>
        <select aria-label="Availability" data-vault-status><option value="">All availability</option>${Object.entries(statusLabels).map(([id, name]) => `<option value="${id}"${id === 'vaulted' ? ' selected' : ''}>${name}</option>`).join('')}</select>
        <select aria-label="Relic era" data-vault-era><option value="">Every relic era</option>${['Lith', 'Meso', 'Neo', 'Axi', 'Vanguard'].map(era => `<option value="${era}">${era === 'Vanguard' ? 'Vanguard · Axi class' : era}</option>`).join('')}</select>
        <select aria-label="Relic refinement" data-vault-refinement>${[['Intact', 0], ['Exceptional', 25], ['Flawless', 50], ['Radiant', 100]].map(([name, traces]) => `<option value="${name}">${name} · ${traces} Traces</option>`).join('')}</select>
      </div>
      <p class="muted">Era filtering shows relics only. Refinement changes the displayed reward odds. Confirm current relic sources in the linked drops or Varzia’s live inventory. For Requiem acquisition, see ${searchLink('Requiem Eterna Relic')}.</p>
      <p class="count" role="status" data-vault-count></p><div class="card-list" data-vault-entries></div>
      <div class="catalog-footer"><button type="button" class="secondary-button" data-vault-more hidden>Load more</button></div>
    </section>
    <p class="footnote">The regular pool and vault labels use the community catalog${catalog.updatedAt ? ` snapshot from ${dateText(catalog.updatedAt)}` : ''}. Official drop tables${catalog.source?.dropUpdatedAt ? ` are dated ${dateText(catalog.source.dropUpdatedAt)}` : ' are listed per item'}. Varzia's rotation comes from WarframeStat.us.</p>${sourcesTab([{ url: catalog.source?.url, label: 'Community catalog' }, { url: 'https://docs.warframestat.us/', label: 'Varzia data via WarframeStat.us' }])}`;

  const search = root.querySelector('[data-vault-search]');
  const group = root.querySelector('[data-vault-group]');
  const status = root.querySelector('[data-vault-status]');
  const era = root.querySelector('[data-vault-era]');
  const refinement = root.querySelector('[data-vault-refinement]');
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
    list.insertAdjacentHTML('beforeend', next.map(item => entryCard(item, rotating, refinement.value)).join(''));
    shown += next.length;
    more.hidden = shown >= matches.length;
    count.textContent = matches.length ? `Showing ${shown} of ${matches.length.toLocaleString()} entries.` : index.entries.length ? 'No entries match these filters.' : 'The catalog snapshot is unavailable.';
    clearFailedImages(list);
  };

  const paintEntries = () => {
    const open = new Set([...list.querySelectorAll('details[open]')].map(item => item.dataset.vaultEntry));
    const query = search.value.trim();
    const selectedStatus = status.value;
    const filtered = index.entries.filter(item => (!group.value || item.group === group.value)
      && (!era.value || item.group === 'relics' && item.name.startsWith(`${era.value} `)) && (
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
  era.addEventListener('change', () => { if (era.value) group.value = 'relics'; paintEntries(); });
  refinement.addEventListener('change', paintEntries);
  for (const button of root.querySelectorAll('[data-prime-pick]')) button.addEventListener('click', () => {
    search.value = button.dataset.primePick;
    status.value = '';
    group.value = 'warframes';
    era.value = '';
    paintEntries();
    list.querySelector('details')?.setAttribute('open', '');
    search.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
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
  if (!current()) return;
  if (current() && !hasLiveRotation) paintShop(getVaultRotation(snapshot, index), false);
  let refreshing = false;
  const refreshButton = root.querySelector('[data-vault-refresh]');
  const refreshShop = async () => {
    if (!current() || refreshing) return;
    refreshing = true;
    refreshButton.disabled = true;
    refreshButton.textContent = 'Refreshing…';
    try {
      const world = await readLiveWorld();
      if (current()) paintShop(getVaultRotation(world, index), true);
    } catch {
      if (current()) paintShop(null, false);
    } finally {
      refreshing = false;
      refreshButton.disabled = false;
      refreshButton.textContent = 'Refresh inventory';
    }
  };
  refreshButton.addEventListener('click', refreshShop);
  const tick = async () => {
    if (!current()) return;
    await refreshShop();
    if (current()) setTimeout(tick, 60000);
  };
  if (current()) setTimeout(tick, 60000);
}
