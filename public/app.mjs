import { matchDrops, normalize, searchEntries } from './core.mjs';
import { renderMarket, renderWorld } from './live.mjs';
import { escape, link, localRead, localWrite, pageHeading, readData, table } from './view.mjs';

const main = document.querySelector('main');
const queryBox = document.querySelector('#global-search');
const theme = document.querySelector('#theme');
const categories = {
  warframes: 'Warframes', weapons: 'Weapons', mods: 'Mods', relics: 'Relics & Primes',
  resources: 'Resources', arcanes: 'Arcanes', companions: 'Companions', archwing: 'Archwing',
};
const pageSize = 50;
let catalog = { groups: {} };
let guides = [];
let entries = [];
let loaded = false;
let catalogError = false;
let guidesError = false;
let renderVersion = 0;
let questProgress = localRead('wf-guide-quests', {});

function hashRoute() {
  return location.hash.slice(1) || 'home';
}

function decode(part = '') {
  try { return decodeURIComponent(part); } catch { return part; }
}

function searchLink(value) {
  return '#search/' + encodeURIComponent(value);
}

const dropLink = value => `<a href="#drops/${encodeURIComponent(value)}">${escape(value)}</a>`;

function queryLink(value) {
  return `<a href="${escape(searchLink(value))}">${escape(value)}</a>`;
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isFinite(+date) ? date.toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' }) : String(value);
}

function cover() {
  const count = group => (catalog.groups[group]?.length ?? 0).toLocaleString();
  const tiles = [
    ['Warframes', 'Abilities, base stats, blueprints and Prime variants.', '#codex/warframes', `${count('warframes')} entries`],
    ['Weapons', 'Compare weapon stats, variants and Mastery requirements.', '#codex/weapons', `${count('weapons')} entries`],
    ['Mods', 'Find mod stats, polarity, and where each mod drops.', '#codex/mods', `${count('mods')} entries`],
    ['Relics & Primes', 'Follow a Prime part back to its relic and farm.', '#codex/relics', `${count('relics')} relics`],
    ['Drop tables', 'Search Digital Extremes’ published rewards by item or mission.', '#drops', 'Official PC drop data'],
    ['Progression guides', 'Find your next quest, unlock, Syndicate rank, or farm.', '#guides', `${guides.length} guides`],
  ];
  main.innerHTML = `
    <section class="hero" aria-labelledby="hero-title">
      <img src="./assets/excalibur.jpg" alt="" fetchpriority="high" width="1920" height="933">
      <div class="hero-copy"><h1 id="hero-title">Warframe<br>Field Guide</h1>
        <p>Find your next quest, track down a drop, or plan your next build.</p>
        <div class="buttons"><a class="primary-button" href="#guides/Progression">Start progressing</a>
        <a class="secondary-button" href="#codex/warframes">Browse the Codex</a></div>
      </div>
    </section>
    <div class="group-heading"><h2>Explore the Codex</h2><a href="#search">Search all entries</a></div>
    <div class="home-grid">${tiles.map(([title, desc, route, label]) => `<a class="home-tile" href="${route}"><strong>${title}</strong><span>${desc}</span>${loaded ? `<small>${label}</small>` : ''}</a>`).join('')}</div>
    <div class="group-heading"><h2>Player tools</h2></div>
    <div class="home-grid">
      <a class="home-tile" href="#build"><strong>Build calculator</strong><span>Plan mod ranks, polarity, capacity and Forma.</span></a>
      <a class="home-tile" href="#mastery"><strong>Mastery tracker</strong><span>Mark gear as owned, leveled or mastered.</span></a>
      <a class="home-tile" href="#live"><strong>World state</strong><span>Check active fissures, rotations and alerts.</span></a>
    </div>
    <p class="footnote">Independent Warframe fan guide. Artwork © Digital Extremes. ${link('https://www.warframe.com/en/game/warframes/excalibur', 'Excalibur artwork')} · ${link('https://wiki.warframe.com/w/Settings/Interface/Backgrounds_and_Themes', 'In-game themes')}</p>`;
}

function catalogEntries(data) {
  const guideRecords = guides.map(item => ({ ...item, group: 'guides', keywords: item.sections?.flatMap(s => [s.title, s.body, ...s.bullets ?? []]) }));
  const gear = Object.entries(data.groups ?? {}).flatMap(([group, items]) => items.map(item => ({
    ...item, group, keywords: [
      ...(item.components ?? []).map(c => c.name),
      ...(Array.isArray(item.rewards) ? item.rewards : []).map(c => c.name ?? c.item),
      ...(item.drops ?? []).slice(0, 10).map(d => d.location),
    ],
  })));
  const components = new Map();
  for (const item of gear.filter(item => item.isPrime && ['weapons', 'warframes'].includes(item.group))) {
    for (const part of item.components ?? []) {
      if (!part.name?.includes(' Prime ') || components.has(part.name)) continue;
      components.set(part.name, {
        ...part, id: part.uniqueName ?? part.name, group: 'primes', type: 'Prime part',
        description: `Component for ${item.name}.`, parentName: item.name,
      });
    }
  }
  return [...gear, ...components.values(), ...guideRecords].map(item => ({
    ...item, searchText: normalize([item.name, item.type, item.category, item.description, ...item.keywords ?? []].join(' ')),
  }));
}

function filters(container, labels, initial, onChange) {
  let selected = initial;
  const buttons = labels.map(([value, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'filter';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(value === initial));
    button.addEventListener('click', () => {
      if (value === selected) return;
      selected = value;
      for (const control of buttons) control.setAttribute('aria-pressed', String(control === button));
      onChange(value);
    });
    return button;
  });
  container.replaceChildren(...buttons);
}

function itemText(value) {
  return escape(String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\|(\d+)\|/g, '$1').replace(/ {2,}/g, ' ').trim());
}

function itemWiki(item) {
  return item.wikiUrl || `https://wiki.warframe.com/w/${encodeURIComponent(item.name.replace(/ /g, '_'))}`;
}

function imageSrc(item) {
  const value = item.image;
  if (typeof value !== 'string' || !/^(https:\/\/|\.\/assets\/)/i.test(value)) return '';
  return escape(value);
}

function renderCard(item) {
  const card = document.createElement('details');
  card.className = 'entry-card';
  const image = imageSrc(item);
  card.innerHTML = `<summary>${image ? `<img class="entry-thumb" src="${image}" alt="" width="60" height="54" loading="lazy">` : ''}<span class="entry-meta"><strong>${escape(item.name)}</strong><small>${escape(item.category === item.type ? item.type : [item.type, item.category].filter(Boolean).join(' · '))}${Number.isFinite(item.masteryReq) ? ` · MR ${item.masteryReq}` : ''}</small></span></summary>`;
  const thumb = card.querySelector('img');
  thumb?.addEventListener('error', () => thumb.remove(), { once: true });
  card.addEventListener('toggle', () => {
    if (!card.open || card.querySelector('.entry-body')) return;
    const detail = document.createElement('div');
    detail.className = 'entry-body';
    card.append(detail);
    if (item.group === 'guides') renderGuide(detail, item);
    else renderGear(detail, item);
  });
  return card;
}

function renderGuide(detail, item) {
  detail.innerHTML = (item.spoiler ? '<p class="muted">Contains story spoilers.</p>' : '') +
    (item.description ? `<p>${escape(item.description)}</p>` : '') +
    (item.type === 'Quest' ? `<label class="quest-check"><input type="checkbox" ${questProgress[item.id] ? 'checked' : ''}> Mark quest complete</label>` : '') +
    (item.sections ?? []).map(s => `<section><h3>${escape(s.title)}</h3><p>${escape(s.body)}</p>${s.bullets?.length ? `<ul>${s.bullets.map(b => `<li>${escape(b)}</li>`).join('')}</ul>` : ''}</section>`).join('') +
    `<p class="footnote">${(item.sources ?? []).map(s => link(s.url, s.label)).join(' · ')}</p>`;
  detail.querySelector('input')?.addEventListener('change', e => {
    questProgress = { ...questProgress, [item.id]: e.target.checked };
    if (!localWrite('wf-guide-quests', questProgress)) detail.querySelector('.footnote').prepend('Quest status could not be saved on this device. ');
  });
}

function statLabel(value) {
  return value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, x => x.toUpperCase());
}

function renderGear(detail, item) {
  const image = imageSrc(item);
  const statRows = Object.entries(item.stats ?? {}).flatMap(([k, v]) => {
    if (!Number.isFinite(v)) return [];
    const formatted = /Chance$/i.test(k) && v >= 0 && v <= 1 ? `${Number((v * 100).toFixed(2))}%` : Number(v.toFixed(4)).toLocaleString();
    return [[escape(statLabel(k)), formatted]];
  });
  const componentRows = (item.components ?? []).map(c => [queryLink(c.name), escape(c.itemCount ?? c.quantity ?? c.count ?? '—'), (c.drops ?? []).slice(0, 4).map(d => d.location ? dropLink(d.location) : escape(d.name)).filter(Boolean).join('<br>')]);
  const abilities = item.abilities ?? [];
  const specialties = Object.entries(item.refinements ?? {});
  const relicTable = (label, rewards) => `<section><h4>${escape(label)}</h4>${table(['Reward', 'Rarity', 'Chance'], rewards.map(r => [queryLink(r.name ?? r.item), escape(r.rarity ?? '—'), ratio(r.chance)]))}</section>`;
  const preferred = item.group === 'warframes' || item.group === 'weapons';
  const marketMatch = /\bPrime\b/i.test(item.name) && preferred;
  const crafting = [item.buildPrice ? `${item.buildPrice.toLocaleString()} Credits` : '', item.buildTime ? formatDuration(item.buildTime) : '', item.buildQuantity > 1 ? `Makes ${item.buildQuantity}` : ''].filter(Boolean);
  detail.innerHTML = `${image ? `<img class="hero-detail" src="${image}" alt="${escape(item.name)}" loading="lazy">` : ''}
    ${item.description ? `<p>${itemText(item.description)}</p>` : ''}
    ${item.parentName ? `<p>Gear entry ${queryLink(item.parentName)}</p>` : ''}
    <div class="buttons">
      ${preferred ? `<a class="secondary-button" href="#build/${encodeURIComponent(item.id)}">Plan a build</a>` : ''}
      <a class="secondary-button" href="#drops/${encodeURIComponent(item.name)}">Search official drops</a>
      ${marketMatch ? `<a class="secondary-button" href="#market/${encodeURIComponent(item.name)}">Check Platinum prices</a>` : ''}
      ${link(itemWiki(item), 'Warframe Wiki')}
    </div>
    ${statRows.length ? `<section><h3>Stats</h3>${table(['Stat', 'Value'], statRows)}</section>` : ''}
    ${item.passiveDescription ? `<section><h3>Passive</h3><p>${itemText(item.passiveDescription)}</p></section>` : ''}
    ${abilities.length ? `<section><h3>Abilities</h3>${abilities.map(a => `<h4>${escape(a.name)}</h4><p>${itemText(a.description)}</p>`).join('')}</section>` : ''}
    ${item.levelStats?.length ? `<section><h3>Effects by rank</h3>${table(['Rank', 'Effects'], item.levelStats.map((row, rank) => [String(rank), (row.stats ?? []).map(itemText).join('<br>')]))}</section>` : ''}
    ${componentRows.length ? `<section><h3>Components</h3>${crafting.length ? `<p>${crafting.map(escape).join(' · ')}</p>` : ''}${table(['Component', 'Count', 'Catalog source'], componentRows)}</section>` : ''}
    ${specialties.length ? `<section><h3>Relic rewards</h3>${specialties.map(([label, values]) => relicTable(label, values)).join('')}</section>` : Array.isArray(item.rewards) && item.rewards.length ? relicTable('Rewards', item.rewards) : ''}
    <section data-gear-drops><h3>Acquisition</h3><p class="muted">Checking official drop tables…</p></section>
    ${item.imageSource ? `<p class="footnote">In-game artwork © Digital Extremes. ${/^https:\/\//.test(item.imageSource) ? link(item.imageSource, 'Image source') : escape(item.imageSource)}</p>` : ''}`;
  const expandedImage = detail.querySelector('.hero-detail');
  expandedImage?.addEventListener('error', () => expandedImage.remove(), { once: true });
  const configured = detail.querySelector('[data-gear-drops]');
  loadDrops().then(data => {
    const found = (data.byItem?.[item.name.toLowerCase()] ?? []).slice(0, 15);
    const fallback = (item.drops ?? []).slice(0, 12);
    const sourceLink = `<a href="#drops/${encodeURIComponent(item.name)}">Browse all matching rows</a>`;
    configured.innerHTML = '<h3>Acquisition</h3>' + (found.length
      ? table(['Location', 'Rotation', 'Chance'], found.map(d => [dropLink(d.location), escape(d.rotation || d.stage || '—'), dropChance(d)])) + sourceLink
      : fallback.length ? `<p class="muted">${data.source ? 'Supplemental catalog sources' : 'Offline catalog sources'}</p>` + table(['Location', 'Rarity', 'Chance'], fallback.map(d => [escape(d.location ?? d.name), escape(d.rarity ?? '—'), ratio(d.chance)]))
        : `<p class="muted">No exact-name reward in this snapshot. Check component and blueprint names, game vendors, or the item’s wiki entry.</p>`);
  });
}

function listPage({ title, intro, records, labelSet, initial = '', query = '', showSearch = true, autoOpen = false }) {
  main.innerHTML = pageHeading(title, intro) + `
    ${showSearch ? '<div class="toolbar"><input id="within-search" type="search" placeholder="Filter these results" aria-label="Filter these results"></div>' : ''}
    <div class="filters" aria-label="Category filters"></div><p class="count" role="status"></p>
    <div class="card-list"></div><div class="catalog-footer"><button class="secondary-button" data-more>Load more</button></div>`;
  const box = main.querySelector('#within-search');
  const list = main.querySelector('.card-list');
  const count = main.querySelector('.count');
  const more = main.querySelector('[data-more]');
  let shown = pageSize;
  let group = initial;
  let results = [];
  const refresh = () => {
    shown = pageSize;
    results = searchEntries(records, box?.value || query, group);
    list.replaceChildren(...results.slice(0, shown).map(renderCard));
    count.textContent = results.length ? `Showing ${Math.min(shown, results.length)} of ${results.length.toLocaleString()}` : 'No matching entries.';
    more.hidden = shown >= results.length;
    const first = list.querySelector('details');
    if (autoOpen && query && normalize(results[0]?.name) === normalize(query) && first) first.open = true;
  };
  filters(main.querySelector('.filters'), labelSet, initial, value => { group = value; refresh(); });
  box?.addEventListener('input', refresh);
  more.addEventListener('click', () => {
    list.append(...results.slice(shown, shown + pageSize).map(renderCard));
    shown += pageSize;
    count.textContent = `Showing ${Math.min(shown, results.length)} of ${results.length.toLocaleString()}`;
    more.hidden = shown >= results.length;
  });
  refresh();
}

let dropPromise;
function loadDrops() {
  dropPromise ??= readData('drops').catch(() => {
    dropPromise = null;
    return { sections: [], byItem: {} };
  });
  return dropPromise;
}

function ratio(value) {
  return Number.isFinite(value) ? `${Number(value.toFixed(4))}%` : escape(value ?? '—');
}

function dropChance(row) {
  return Number.isFinite(row.overallChance)
    ? `${ratio(row.chance)} in pool · ${ratio(row.overallChance)} overall`
    : ratio(row.chance);
}

function formatDuration(seconds) {
  const minutes = Math.ceil(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return [hours ? `${hours}h` : '', minutes % 60 ? `${minutes % 60}m` : ''].filter(Boolean).join(' ');
}

async function dropsPage(query, current) {
  main.innerHTML = pageHeading('Official drop tables', 'Search by reward, node, enemy, rotation or reward pool.') + '<p class="loading" role="status">Loading published PC drop data…</p>';
  const data = await loadDrops();
  if (!current()) return;
  const rows = data.sections?.flatMap(s => (s.rows ?? []).map(row => ({ ...row, name: row.name ?? row.item, section: s.name }))) ?? [];
  main.innerHTML = pageHeading('Official drop tables', 'Published PC reward probabilities from Digital Extremes. Coverage varies by system and patch.') + `
    <div class="toolbar"><input id="drop-search" type="search" aria-label="Search drop tables" placeholder="Try Orokin Cell or Hydron">
      <select id="drop-section" aria-label="Drop category"><option value="">All drop categories</option>${(data.sections ?? []).map(s => `<option>${escape(s.name)}</option>`).join('')}</select></div>
    <p class="count" role="status"></p><div data-results></div><button class="secondary-button" data-more>Load more</button>
    <p class="footnote">${data.updatedAt ? `Official snapshot ${escape(formatDate(data.updatedAt))} · ` : ''}${link('https://www.warframe.com/droptables', 'Digital Extremes drop tables')}</p>`;
  const search = main.querySelector('#drop-search');
  const select = main.querySelector('#drop-section');
  const count = main.querySelector('.count');
  const results = main.querySelector('[data-results]');
  const more = main.querySelector('[data-more]');
  search.value = query;
  let shown = pageSize;
  let matches = [];
  const paintRows = offset => {
    const display = matches.slice(offset, shown);
    const buildRows = display.map(r => [queryLink(r.name), escape(r.location), escape(r.rotation || r.stage || '—'), escape(r.rarity ?? '—'), dropChance(r)]);
    if (!offset) results.innerHTML = matches.length ? table(['Reward', 'Location', 'Rotation', 'Rarity', 'Chance'], buildRows) : '';
    else {
      const tbody = results.querySelector('tbody');
      tbody?.insertAdjacentHTML('beforeend', buildRows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join(''));
    }
    count.textContent = rows.length
      ? matches.length ? `Showing ${Math.min(shown, matches.length)} of ${matches.length.toLocaleString()} published rows` : 'No matching published rows.'
      : 'The drop snapshot is unavailable. Use the official source below.';
    more.hidden = shown >= matches.length;
  };
  function update() {
    shown = pageSize;
    matches = matchDrops(rows, search.value, select.value);
    paintRows(0);
  }
  let timer;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 120); });
  select.addEventListener('change', update);
  more.addEventListener('click', () => { const offset = shown; shown += pageSize; paintRows(offset); });
  update();
}

function offlinePage() {
  main.innerHTML = pageHeading('Offline database', 'Download the reference database into this browser. Search, guides and player tools remain available on this address offline.') +
    `<section class="panel"><h2>Store a local copy</h2><p>Includes the catalog, official drop snapshot, written guides and the latest bundled price sample. Live feeds need a connection to refresh. Some item art loads from its source when online.</p>
    <button class="primary-button" type="button" data-save>Download offline database</button>
    <p data-offline-status class="count" role="status"></p></section>
    <section class="panel"><h2>Data sources</h2><p>${link('https://www.warframe.com/droptables', 'Official drop tables')} ·
    ${link('https://github.com/WFCD/warframe-items', 'WFCD Warframe Items')} ·
    ${link('https://www.warframe.com/en/guides/quest-guide', 'Official quest guide')}</p>
    <p>Keep a separate backup of saved builds and Mastery from their respective tools. Browser storage can be cleared by browser settings.</p></section>`;
  const status = main.querySelector('[data-offline-status]');
  const button = main.querySelector('[data-save]');
  if (!('serviceWorker' in navigator)) {
    status.textContent = 'Offline storage requires opening the site over HTTPS or localhost.';
    button.disabled = true;
    return;
  }
  const previous = localRead('wf-guide-offline', '');
  if (previous) status.textContent = 'Last downloaded ' + new Date(previous).toLocaleString();
  button.onclick = async () => {
    button.disabled = true;
    status.textContent = 'Downloading database…';
    const timer = setTimeout(() => {
      button.disabled = false;
      status.textContent = 'Download timed out. Check the connection and retry.';
    }, 40000);
    try {
      const worker = (await navigator.serviceWorker.ready).active;
      const channel = new MessageChannel();
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        channel.port1.close();
        button.disabled = false;
        if (data.ok) localWrite('wf-guide-offline', new Date().toISOString());
        status.textContent = data.ok ? 'Ready for offline use on this browser.' : 'Download failed. Reconnect and retry.';
      };
      worker.postMessage({ kind: 'CACHE_OFFLINE' }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      status.textContent = 'Offline storage is unavailable in this browser session.';
      button.disabled = false;
    }
  };
}

async function route() {
  const version = ++renderVersion;
  const current = () => version === renderVersion;
  const [view, arg, extra] = hashRoute().split('/');
  const value = decode(arg);
  for (const nav of document.querySelectorAll('[data-route]')) {
    const active = nav.dataset.route === (view === 'codex' ? `${view}/${arg}` : view);
    if (active) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  }
  if (view === 'home') return cover();
  if (view === 'drops') return dropsPage(value, current);
  if (view === 'live') return renderWorld(main, current);
  if (view === 'market') return renderMarket(main, value, current);
  if (view === 'offline') return offlinePage();
  if (!loaded) { main.innerHTML = '<p class="loading" role="status">Loading the Codex…</p>'; return; }
  if (view === 'build' || view === 'mastery') {
    const build = view === 'build';
    main.innerHTML = pageHeading(build ? 'Build calculator' : 'Mastery tracker', build ? 'Plan your mod slots, capacity and gear stats.' : 'Track your gear collection and Mastery progress on this device.') + '<div data-player></div>';
    try {
      const tools = await import('./player.mjs');
      if (!current()) return;
      const mount = build ? tools.mountBuild : tools.mountMastery;
      mount(main.querySelector('[data-player]'), catalog, value);
    } catch (error) {
      if (current()) main.querySelector('[data-player]').textContent = 'The player tool could not load. Reload the page to retry.';
      console.error(error);
    }
    return;
  }
  if (view === 'search') {
    queryBox.value = value;
    return listPage({
      title: value ? `Search results for “${value}”` : 'Search the Codex',
      intro: 'Search uses item names, descriptions and linked components. Use the top search box to change the query.',
    records: entries, labelSet: [['', 'All'], ...Object.entries(categories), ['primes', 'Prime parts'], ['guides', 'Guides']],
      query: value, showSearch: false, autoOpen: true,
    });
  }
  if (view === 'guides') {
    const options = [['', 'All guides'], ...[...new Set(guides.map(g => g.type))].sort().map(type => [type, type])];
    return listPage({ title: 'Guides', intro: guidesError ? 'The guide snapshot failed to load.' : 'Follow the quest path, check Syndicate requirements, and find practical farms.', records: entries.filter(e => e.group === 'guides'), labelSet: options, initial: options.some(([v]) => v === value) ? value : '', query: decode(extra) });
  }
  if (view === 'codex' && categories[value]) {
    const records = entries.filter(e => e.group === value || (value === 'relics' && (e.group === 'primes' || (e.group === 'warframes' || e.group === 'weapons') && e.isPrime)));
    const types = [...new Set(records.map(e => e.type).filter(Boolean))].sort();
    return listPage({
      title: categories[value], intro: catalogError ? 'The catalog snapshot failed to load.' : `Open an entry for stats and acquisition sources. ${catalog.updatedAt ? `Catalog retrieved ${formatDate(catalog.updatedAt)}.` : ''}`,
      records, labelSet: [['', 'All'], ...types.map(type => [type, type])], query: decode(extra),
    });
  }
  main.innerHTML = pageHeading('Page unavailable', 'Choose a section from the navigation.') + '<a href="#home">Return to overview</a>';
}

theme.value = localRead('wf-guide-theme', 'lotus');
if (!theme.value) theme.value = 'lotus';
const themeIcons = { lotus: 'DarkLotusTheme.png', vitruvian: 'VitruvianTheme.png', pom: 'POM-2Theme.png' };
function applyTheme() {
  document.documentElement.dataset.theme = theme.value;
  document.querySelector('#theme-icon').src = './assets/' + themeIcons[theme.value];
}
applyTheme();
theme.addEventListener('change', () => {
  applyTheme();
  localWrite('wf-guide-theme', theme.value);
});
document.querySelector('#global-form').addEventListener('submit', event => {
  event.preventDefault();
  const target = searchLink(queryBox.value.trim());
  if (location.hash === target) route();
  else location.hash = target;
});
document.addEventListener('keydown', event => {
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.target.closest?.('input,textarea,select,[contenteditable]')) {
    event.preventDefault();
    queryBox.focus();
  }
});
window.addEventListener('hashchange', () => {
  if (location.hash === '#main') return;
  window.scrollTo(0, 0);
  route();
  main.focus({ preventScroll: true });
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
route();
Promise.allSettled([readData('catalog'), readData('guides')]).then(([catalogResult, guidesResult]) => {
  if (catalogResult.status === 'fulfilled') catalog = catalogResult.value;
  else catalogError = true;
  if (guidesResult.status === 'fulfilled') guides = guidesResult.value;
  else guidesError = true;
  loaded = true;
  entries = catalogEntries(catalog);
  if (/^(home|codex|guides|search|build|mastery)(\/|$)/.test(hashRoute())) route();
});
