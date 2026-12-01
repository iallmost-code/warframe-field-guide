import { findGuides, matchDrops, normalize, searchEntries } from './core.mjs?v=4';
import { renderMarket, renderWorld } from './live.mjs?v=4';
import { artCard, artHeading, escape, link, localRead, localWrite, pageHeading, readData, table } from './view.mjs?v=4';
import { acquisitionIndex, acquisitionPacks, contentPacks, sourceCoverage, subjectGuides, subjects, weaponFamily } from './knowledge.mjs?v=5';

const main = document.querySelector('main');
const queryBox = document.querySelector('#global-search');
const theme = document.querySelector('#theme');
const menuToggle = document.querySelector('#menu-toggle');
const guideGroups = {
  Progression: ['progression', 'Progression', 'Start fresh or pick up after a break.'],
  Quest: ['quest', 'Quest checklist', 'Follow the story in order and track completed quests.'],
  Farming: ['farming', 'Farming', 'Find a resource, pick a mission, and see what to bring.'],
  Syndicates: ['syndicates', 'Syndicates', 'Find faction unlocks, Standing, and rank rewards.'],
  Mechanics: ['hero', 'Modding & mechanics', 'Understand your gear and the systems you use to upgrade it.'],
  Endgame: ['endgame', 'Endgame', 'See what unlocks harder activities and what they reward.'],
};
const categories = {
  warframes: 'Warframes', weapons: 'Weapons', mods: 'Mods', relics: 'Relics & Primes',
  resources: 'Resources', arcanes: 'Arcanes', companions: 'Companions', archwing: 'Archwing', railjack: 'Railjack weapons',
};
const catalogVisuals = {
  warframes: { names: ['Excalibur', 'Wisp', 'Gauss'], text: 'Explore abilities, compare stats, and follow the acquisition route from blueprint to finished Warframe.' },
  weapons: { names: ['Kuva Bramma', 'Nikana Prime', 'Laetum'], text: 'Find your next weapon, understand its firing modes, and follow its blueprint, component or adversary farming route.' },
  mods: { names: ['Serration', 'Primed Continuity', 'Adaptation'], text: 'Browse mod effects by rank, compatibility and polarity, then find the missions, enemies or vendors that award them.' },
  relics: { names: ['Ash Prime', 'Nikana Prime', 'Lith A1 Relic'], text: 'Follow Prime components to their relics, compare refinement odds, and check the Vault for changing availability.' },
  resources: { names: ['Argon Crystal', 'Orokin Cell', 'Tellurium'], text: 'Find gathering locations, mission rewards, fishing and mining methods, vendor sources, and refining recipes.' },
  arcanes: { names: ['Arcane Energize', 'Molt Augmented', 'Primary Merciless'], text: 'Find Arcane effects, ranks and acquisition methods across bosses, factions and special activities.' },
  companions: { names: ['Carrier Prime', 'Nautilus Prime', 'Smeeta Kavat'], text: 'Discover Sentinels and animal companions, with breeding, crafting and modular assembly routes.' },
  archwing: { names: ['Amesha', 'Itzal', 'Odonata Prime'], text: 'Prepare for flight with Archwing abilities, component sources and construction requirements.' },
  railjack: { names: ['Zetki Apoc Mk Iii', 'Vidar Carcinnox Mk Iii', 'Lavan Pulsar Mk Iii'], text: 'Compare turret houses and tiers, find wreckage sources, and understand research and repair routes.' },
};

function catalogArtwork(group) {
  const items = catalog.groups[group] ?? [];
  const selected = (catalogVisuals[group]?.names ?? []).map(name => items.find(item => item.name === name)).filter(item => item?.image);
  return selected.length ? selected : items.filter(item => item.image).slice(0, 3);
}

function catalogNavigation(active) {
  return `<nav class="catalog-navigation" aria-label="Codex collections">${Object.entries(categories).map(([group, label]) => {
    const image = catalogArtwork(group)[0]?.image;
    return `<a href="#codex/${group}"${group === active ? ' aria-current="page"' : ''}>${image ? `<img src="${escape(image)}" alt="" loading="lazy">` : ''}<span>${escape(label)}</span></a>`;
  }).join('')}</nav>`;
}
const pageSize = 50;
let catalog = { groups: {} };
let guides = [];
let entries = [];
let loaded = false;
let catalogError = false;
let guidesError = false;
let acquisition = new Map();
let acquisitionLoadErrors = [];
let resourceResearch = new Map();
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

const guideLink = id => '#guide/' + encodeURIComponent(id);
const guideCategory = type => '#guides/' + encodeURIComponent(type);

function credits() {
  return `<p class="footnote source-line">Unofficial Warframe fan guide · Artwork © Digital Extremes · <a href="#offline">Data &amp; artwork sources</a></p>`;
}

const dropLink = value => `<a href="#drops/${encodeURIComponent(value)}">${escape(value)}</a>`;

function queryLink(value) {
  return `<a href="${escape(searchLink(value))}">${escape(value)}</a>`;
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  const options = { dateStyle: 'medium' };
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) options.timeZone = 'UTC';
  return Number.isFinite(+date) ? date.toLocaleDateString(undefined, options) : String(value);
}

function cover() {
  const count = group => (catalog.groups[group]?.length ?? 0).toLocaleString();
  const reference = [['Warframes', 'warframes'], ['Weapons', 'weapons'], ['Mods', 'mods'], ['Relics & Primes', 'relics']];
  const routes = [
    ['progression', 'Start or return', 'Pick up the story and find your next unlock.', '#guides'],
    ['farming', 'Find a farm', 'Find the mission for a resource or reward you need.', guideCategory('Farming')],
    ['vault', 'Open the Prime Vault', 'See vaulted gear and what Varzia is offering now.', '#vault'],
  ];
  main.innerHTML = artHeading('hero', 'Warframe Relay', 'Find your next quest, get the gear you want, and see exactly how to build it.', {
    large: true, primary: [guideLink('first-hours'), 'Start the guide'], secondary: ['#search', 'Search the Codex'],
  }) + `
    <div class="group-heading"><h2>What do you want to do?</h2><a href="#subjects">Explore every subject</a></div>
    <div class="art-grid">${routes.map(artCard).join('')}</div>
    <div class="group-heading"><h2>Browse the Codex</h2><a href="#drops">Official drop tables</a></div>
    <div class="reference-grid">${reference.map(([label, group]) => `<a class="reference-link" href="#codex/${group}"><strong>${label}</strong>${loaded && !catalogError ? `<span>${count(group)} entries</span>` : ''}</a>`).join('')}</div>
    <div class="group-heading"><h2>Major farming systems</h2></div>
    <div class="art-grid">${[
      ['endgame', 'Kuva & Tenet weapons', 'Larvlings, Candidates, Requiems and the final confrontation.', '#subjects/kuva'],
      ['live', 'Technocyte Coda', 'Mixtapes, Antivirus, Heartcells and Eleanor’s shop.', '#subjects/coda'],
      ['syndicates', 'Explore the Zariman', 'Holdfasts, Incarnon weapons, Angels and mission rewards.', '#subjects/zariman'],
    ].map(artCard).join('')}</div>
    <div class="group-heading"><h2>Player tools</h2></div>
    <div class="art-grid">${[
      ['endgame', 'Build calculator', 'Plan mod ranks, capacity, polarity and Forma.', '#build'],
      ['syndicates', 'Mastery tracker', 'Keep track of gear you own and the ranks you’ve earned.', '#mastery'],
      ['live', 'World state', 'Check active fissures, time-limited alerts, and rotations.', '#live'],
    ].map(artCard).join('')}</div>${credits()}`;
}

function catalogEntries(data) {
  const guideRecords = guides.map(item => ({ ...item, group: 'guides', keywords: item.sections?.flatMap(s => [s.title, s.body, ...s.bullets ?? []]) }));
  const gear = Object.entries(data.groups ?? {}).flatMap(([group, items]) => items.map(item => ({
    ...item, group, family: group === 'weapons' ? weaponFamily(item) : '', keywords: [
      ...(acquisition.get(normalize(item.name)) ?? []).flatMap(method => [method.method, method.summary]),
      ...(item.components ?? []).map(c => c.name),
      ...(Array.isArray(item.rewards) ? item.rewards : []).map(c => c.name ?? c.item),
      ...(item.drops ?? []).slice(0, 10).map(d => d.location),
    ],
  })));
  const components = new Map();
  const existingNames = new Set(gear.map(item => item.name));
  for (const item of gear) {
    for (const part of item.components ?? []) {
      if (!part.name || existingNames.has(part.name) || components.has(part.name)) continue;
      components.set(part.name, {
        ...part, id: part.uniqueName ?? part.name, group: item.isPrime ? 'primes' : 'components', type: item.isPrime ? 'Prime part' : 'Component blueprint',
        description: `Component for ${item.name}.`, parentName: item.name,
      });
    }
  }
  const known = new Set([...gear, ...components.values()].map(item => normalize(item.name)));
  const sourceEntries = [];
  for (const [key, methods] of acquisition) {
    if (known.has(key)) continue;
    const name = methods[0].names.find(value => normalize(value) === key);
    sourceEntries.push({ id: 'source-' + key, name, group: 'components', type: 'Acquisition reference', description: methods[0].summary });
  }
  return [...gear, ...components.values(), ...sourceEntries, ...guideRecords].map(item => ({
    ...item, searchText: normalize([item.name, item.type, item.category, item.description, ...item.keywords ?? []].join(' ')),
  }));
}

function connectGuideOverviews() {
  const connections = {
    'lich-sisters-coda': ['kuva-lich-complete', 'sisters-complete', 'technocyte-coda-complete', 'ergo-tenet-holokey', 'requiem-murmur-sequence'],
    'zariman-incarnons': ['zariman-native-incarnons', 'farm-genesis-circuit', 'zariman-arcanes'],
    holdfasts: ['zariman-start', 'zariman-standing', 'zariman-bounties', 'zariman-native-incarnons'],
    voidplumes: ['zariman-exploration', 'zariman-standing', 'zariman-angels'],
    necraloid: ['farm-necramech-build', 'farm-isolation-arcana-weapons'],
    cavia: ['farm-cavia-qorvex', 'farm-dante-armatus'],
    quills: ['farm-quills-amp'],
    'vox-solaris': ['farm-vox-toroids'],
    'kahl-garrison': ['farm-kahl-styanax'],
    'duviri-circuit': ['farm-genesis-circuit', 'farm-pathos-weapons', 'farm-kullervo-duviri'],
    'current-late-game': ['zariman-narin'],
  };
  const byId = new Map(guides.map(guide => [guide.id, guide]));
  for (const [id, linked] of Object.entries(connections)) {
    const guide = byId.get(id);
    if (!guide) continue;
    const related = linked.map(id => byId.get(id)).filter(Boolean).map(item => ({ label: item.name, query: item.name }));
    guide.related = [...related, ...guide.related ?? []].filter((value, index, all) => all.findIndex(other => other.query === value.query) === index);
  }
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
  card.dataset.group = item.group;
  if (item.group !== 'guides') card.classList.add('gear-entry');
  const image = imageSrc(item);
  const guide = item.group === 'guides';
  const methods = acquisition.get(normalize(item.name)) ?? [];
  const availability = methods.length && methods.every(method => method.status === methods[0].status) ? methods[0].status : '';
  const availabilityLabel = ({ internal: 'Internal record', unverified: 'Source unverified', removed: 'Retired', legacy: 'Archived', unreleased: 'Unreleased' })[availability];
  const status = item.vaulted === true ? '<span class="entry-status">Vaulted</span>' : availabilityLabel ? `<span class="entry-status">${escape(availabilityLabel)}</span>` : '';
  const complete = item.type === 'Quest' && item.id.startsWith('quest-') && questProgress[item.id] ? '<span class="entry-status complete" data-quest-complete>Complete</span>' : '';
  if (guide) card.classList.add('guide-entry');
  card.innerHTML = `<summary>${image ? `<img class="entry-thumb" src="${image}" alt="" width="60" height="54" loading="lazy">` : ''}<span class="entry-meta"><strong>${escape(item.name)}</strong><small>${escape(item.category === item.type ? item.type : [item.type, item.category].filter(Boolean).join(' · '))}${Number.isFinite(item.masteryReq) ? ` · MR ${item.masteryReq}` : ''}</small>${guide && item.description ? `<span class="guide-preview">${escape(item.description)}</span>` : ''}</span>${status}${complete}</summary>`;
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
  const standalone = detail.classList.contains('reading-body');
  const chapters = item.sections ?? [];
  const sectionList = chapters.map((s, index) => {
    const tag = s.ordered || /step.by.step|walkthrough/i.test(s.title) ? 'ol' : 'ul';
    return `<section class="guide-section" data-guide-section="${index}" tabindex="-1"><h3>${escape(s.title)}</h3>
      ${s.body ? `<p>${escape(s.body)}</p>` : ''}${s.bullets?.length ? `<${tag}>${s.bullets.map(b => `<li>${escape(b)}</li>`).join('')}</${tag}>` : ''}</section>`;
  }).join('');
  const chapterNav = chapters.length >= 3 ? `<nav class="chapter-links" aria-label="In this guide">${chapters.map((s, i) => `<button class="filter" type="button" data-chapter="${i}">${escape(s.title)}</button>`).join('')}</nav>` : '';
  const related = (item.related ?? []).map(x => {
    const found = guides.find(g => normalize(g.name) === normalize(x.query));
    return `<a class="secondary-button" href="${escape(found ? guideLink(found.id) : searchLink(x.query))}">${escape(x.label)}</a>`;
  });
  detail.innerHTML =
    (!standalone && item.description ? `<p>${escape(item.description)}</p>` : '') +
    (item.type === 'Quest' && item.id.startsWith('quest-') ? `<label class="quest-check chapter-check"><input type="checkbox" ${questProgress[item.id] ? 'checked' : ''}> Mark quest complete</label>` : '') +
    (!standalone ? `<p><a href="${guideLink(item.id)}">Open full guide</a></p>` : '') +
    (item.spoiler && item.type === 'Quest' ? `<details class="spoiler-content"><summary>Show walkthrough with story spoilers</summary><div>${chapterNav}${sectionList}</div></details>` : chapterNav + sectionList) +
    (related.length ? `<section class="guide-next"><h3>Related guides</h3><div class="buttons">${related.join('')}</div></section>` : '') +
    `<p class="footnote">${(item.sources ?? []).map(s => link(s.url, s.label)).join(' · ')}</p>`;
  for (const button of detail.querySelectorAll('[data-chapter]')) {
    button.onclick = () => {
      const target = detail.querySelector(`[data-guide-section="${button.dataset.chapter}"]`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'start' });
    };
  }
  detail.querySelector('input')?.addEventListener('change', e => {
    questProgress = { ...questProgress, [item.id]: e.target.checked };
    if (!localWrite('wf-guide-quests', questProgress)) detail.querySelector('.footnote').prepend('Quest status could not be saved on this device. ');
    const tracker = main.querySelector('.quest-route progress');
    if (tracker) {
      const done = guides.filter(g => g.type === 'Quest' && g.id.startsWith('quest-') && questProgress[g.id]).length;
      tracker.value = done;
      main.querySelector('.quest-route strong').textContent = `${done} of ${tracker.max}`;
    }
    const card = detail.closest('.guide-entry');
    if (!card) return;
    const badge = card.querySelector('[data-quest-complete]');
    if (e.target.checked && !badge) card.querySelector('summary').insertAdjacentHTML('beforeend', '<span class="entry-status complete" data-quest-complete>Complete</span>');
    else if (!e.target.checked) badge?.remove();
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
  const attackStats = (item.attacks ?? []).map(attack => `<section class="attack-mode"><h4>${escape(attack.name)}</h4>${table(['Property', 'Value'], [
    ['Fire or attack rate', Number.isFinite(attack.speed) ? escape(attack.speed) : '—'],
    ['Critical chance', Number.isFinite(attack.crit_chance) ? ratio(attack.crit_chance) : '—'],
    ['Critical multiplier', Number.isFinite(attack.crit_mult) ? escape(attack.crit_mult) + '×' : '—'],
    ['Status chance', Number.isFinite(attack.status_chance) ? ratio(attack.status_chance) : '—'],
    ...Object.entries(attack.damage ?? {}).filter(([, value]) => Number.isFinite(value) && value > 0).map(([type, value]) => [escape(statLabel(type)) + ' damage', escape(value)]),
    ...(attack.falloff ? [['Falloff', `${escape(attack.falloff.start)}–${escape(attack.falloff.end)} m · ${ratio(attack.falloff.reduction * 100)} maximum reduction`]] : []),
  ])}</section>`).join('');
  const specialties = Object.entries(item.refinements ?? {});
  const relicTable = (label, rewards) => `<section><h4>${escape(label)}</h4>${table(['Reward', 'Rarity', 'Chance'], rewards.map(r => [queryLink(r.name ?? r.item), escape(r.rarity ?? '—'), ratio(r.chance)]))}</section>`;
  const preferred = item.group === 'warframes' || item.group === 'weapons';
  const marketMatch = /\bPrime\b/i.test(item.name) && preferred;
  const crafting = [item.buildPrice ? `${item.buildPrice.toLocaleString()} Credits` : '', item.buildTime ? formatDuration(item.buildTime) : '', item.buildQuantity > 1 ? `Makes ${item.buildQuantity}` : ''].filter(Boolean);
  const quickKeys = item.group === 'warframes' ? ['Health', 'Armor', 'Shield', 'Power'] : item.group === 'weapons' ? ['Total Damage', 'Critical Chance', 'Status Chance', 'Fire Rate'] : [];
  const quickStats = quickKeys.map(key => statRows.find(row => row[0].toLowerCase() === key.toLowerCase())).filter(Boolean);
  detail.innerHTML = `${image ? `<img class="hero-detail" src="${image}" alt="${escape(item.name)}" loading="lazy">` : ''}
    ${item.description ? `<p>${itemText(item.description)}</p>` : ''}
    ${item.parentName ? `<p>Gear entry ${queryLink(item.parentName)}</p>` : ''}
    ${item.vaulted === true ? `<p class="availability-note"><strong>Vaulted</strong> in the catalog. Check the <a href="#vault/${encodeURIComponent(item.name)}">Prime Vault</a> for temporary rotation and other ways to get it.</p>` : ''}
    ${quickStats.length ? `<dl class="quick-stats">${quickStats.map(([label, value]) => `<div><dt>${label === 'Power' ? 'Energy' : label}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
    ${acquisitionHtml(item)}
    ${resourceInfoHtml(item)}
    <div class="buttons">
      ${preferred ? `<a class="secondary-button" href="#build/${encodeURIComponent(item.id)}">Plan a build</a>` : ''}
      <a class="secondary-button" href="#drops/${encodeURIComponent(item.name)}">Search official drops</a>
      ${item.family && ['Kuva weapons', 'Tenet weapons', 'Coda weapons', 'Zariman weapons'].includes(item.family) ? `<a class="secondary-button" href="#subjects/${({ 'Kuva weapons': 'kuva', 'Tenet weapons': 'sisters', 'Coda weapons': 'coda', 'Zariman weapons': 'zariman' })[item.family]}">Explore this farming system</a>` : ''}
      ${marketMatch ? `<a class="secondary-button" href="#market/${encodeURIComponent(item.name)}">Check Platinum prices</a>` : ''}
      ${link(itemWiki(item), 'Warframe Wiki')}
    </div>
    ${statRows.length ? `<section><h3>Stats</h3>${table(['Stat', 'Value'], statRows)}</section>` : ''}
    ${attackStats ? `<details class="component-source"><summary>Damage types and firing modes</summary>${attackStats}</details>` : ''}
    ${item.passiveDescription ? `<section><h3>Passive</h3><p>${itemText(item.passiveDescription)}</p></section>` : ''}
    ${abilities.length ? `<section><h3>Abilities</h3>${abilities.map(a => `<div class="ability-row">${imageSrc(a) ? `<img src="${imageSrc(a)}" alt="" width="48" height="48" loading="lazy">` : ''}<div><h4>${escape(a.name)}</h4><p>${itemText(a.description)}</p></div></div>`).join('')}</section>` : ''}
    ${item.levelStats?.length ? `<section><h3>Effects by rank</h3>${table(['Rank', 'Effects'], item.levelStats.map((row, rank) => [String(rank), (row.stats ?? []).map(itemText).join('<br>')]))}</section>` : ''}
    ${componentRows.length ? `<section><h3>Components</h3>${crafting.length ? `<p>${crafting.map(escape).join(' · ')}</p>` : ''}${table(['Component', 'Count', 'Catalog source'], componentRows)}</section>` : ''}
    ${specialties.length ? `<section><h3>Relic rewards</h3>${specialties.map(([label, values]) => relicTable(label, values)).join('')}</section>` : Array.isArray(item.rewards) && item.rewards.length ? relicTable('Rewards', item.rewards) : ''}
    <section data-gear-drops><h3>Published reward sources</h3><p class="muted">Checking official drop tables…</p></section>
    ${item.imageSource ? `<p class="footnote">In-game artwork © Digital Extremes. ${/^https:\/\//.test(item.imageSource) ? link(item.imageSource, 'Image source') : escape(item.imageSource)}</p>` : ''}`;
  const expandedImage = detail.querySelector('.hero-detail');
  expandedImage?.addEventListener('error', () => expandedImage.remove(), { once: true });
  const configured = detail.querySelector('[data-gear-drops]');
  loadDrops().then(data => {
    const found = (data.byItem?.[item.name.toLowerCase()] ?? []).slice(0, 15);
    const fallback = (item.drops ?? []).slice(0, 12);
    const sourceLink = `<a href="#drops/${encodeURIComponent(item.name)}">Browse all matching rows</a>`;
    const componentDrops = (item.components ?? []).filter(part => part.drops?.length);
    configured.innerHTML = '<h3>Published reward sources</h3>' + (found.length
      ? table(['Location', 'Rotation', 'Chance'], found.map(d => [dropLink(d.location), escape(d.rotation || d.stage || '—'), dropChance(d)])) + sourceLink
      : fallback.length ? `<p class="muted">${data.source ? 'Supplemental catalog sources' : 'Offline catalog sources'}</p>` + table(['Location', 'Rarity', 'Chance'], fallback.map(d => [escape(d.location ?? d.name), escape(d.rarity ?? '—'), ratio(d.chance)]))
        : componentDrops.length ? `<p>Craft this item from its components. Each component has its own source.</p>` + componentDrops.map(part => `<details class="component-source"><summary>${escape(part.name)}</summary>${table(['Source', 'Rotation or reward', 'Chance'], part.drops.slice(0, 15).map(drop => [dropLink(drop.location), escape(drop.type ?? drop.rarity ?? '—'), ratio(drop.chance)]))}<p><a href="#drops/${encodeURIComponent(part.name)}">All official rows for this component</a></p></details>`).join('')
          : `<p class="muted">This snapshot has no exact-name reward row. ${acquisition.has(normalize(item.name)) ? 'Follow the acquisition route above for this item’s vendor, quest or activity.' : 'The item’s acquisition route still needs a dedicated review. Use its linked Wiki reference and check the in-game Codex before farming.'}</p>`);
  });
}

function acquisitionHtml(item) {
  const methods = acquisition.get(normalize(item.name)) ?? [];
  if (!methods.length) return '';
  const unresolved = methods.every(method => method.status === 'unverified');
  const classified = methods.every(method => ['internal', 'removed', 'legacy', 'unreleased'].includes(method.status));
  return `<section class="acquisition-panel"><h3>${unresolved ? 'Source verification' : classified ? 'Availability' : 'How to get'} ${escape(item.name)}</h3>${methods.map(method => {
    const guide = guides.find(guide => guide.id === method.guideId);
    return `<div class="acquisition-method"><p class="method-label">${escape(method.method)}</p><p>${escape(method.summary)}</p>
      <ol>${(method.steps ?? []).map(step => `<li>${escape(step)}</li>`).join('')}</ol>
      ${guide ? `<p><a class="primary-button" href="${guideLink(guide.id)}">${escape(guide.name)}</a></p>` : ''}
      <p class="footnote">${(method.sources ?? []).map(source => link(source.url, source.label)).join(' · ')}</p></div>`;
  }).join('')}</section>`;
}

function resourceInfoHtml(item) {
  if (item.group !== 'resources') return '';
  const research = resourceResearch.get(normalize(item.name));
  const location = /(?:Location:|Source:|Obtained from|Blueprint sold by)[\s\S]+/i.exec(item.description ?? '')?.[0];
  const rewardBundle = /\/FusionBundles\//i.test(item.uniqueName ?? '');
  return `<section class="panel"><h3>Resource locations &amp; source notes</h3>
    ${rewardBundle ? `<p>This is an internal Endo reward-bundle entry in the catalog. ${queryLink('Endo')} has the material’s farming instructions.</p>` : ''}
    ${location ? `<p>${escape(location)}</p><p class="footnote">Location supplied by the ${link('https://github.com/WFCD/warframe-items', 'game-data catalog')}.</p>` : ''}
    ${research?.excerpt ? `<blockquote>${escape(research.excerpt)}</blockquote><p class="footnote">${research.status === 'acquisition-excerpt' ? 'Acquisition' : 'Reference'} excerpt from ${link(research.url, 'Warframe Wiki')} · Checked ${escape(formatDate(research.checkedAt))}</p>` : ''}
    ${!acquisition.has(normalize(item.name)) ? `<p class="availability-note">A full farming walkthrough for this resource is still under review. ${link(research?.url ?? itemWiki(item), 'Read the item’s acquisition reference')}.</p>` : ''}
    ${item.components?.length ? '<p>This resource has a crafting recipe. Check its ingredients and quantities below before gathering materials.</p>' : ''}
    </section>`;
}

function listPage({ title, intro, records, labelSet, initial = '', query = '', showSearch = true, autoOpen = false, art, before = '', finder = searchEntries, placeholder = 'Filter these results', onGroup, gallery = false, images = [] }) {
  main.innerHTML = (art ? artHeading(art, title, intro, { images }) : pageHeading(title, intro)) + before + `
    ${showSearch ? `<div class="toolbar"><input id="within-search" type="search" placeholder="${escape(placeholder)}" aria-label="Filter these results"></div>` : ''}
    ${gallery ? '<label class="catalog-record-toggle"><input type="checkbox" data-internal-records> Show internal and unreleased catalog records</label>' : ''}
    <div class="filters" aria-label="Category filters"></div><p class="count" role="status"></p>
    <div class="card-list${gallery ? ' catalog-gallery' : ''}"></div><div class="catalog-footer"><button class="secondary-button" data-more>Load more</button></div>`;
  const box = main.querySelector('#within-search');
  if (box) box.value = query;
  const list = main.querySelector('.card-list');
  const count = main.querySelector('.count');
  const more = main.querySelector('[data-more]');
  const internalRecords = main.querySelector('[data-internal-records]');
  let shown = pageSize;
  let group = initial;
  let results = [];
  const refresh = () => {
    shown = pageSize;
    const visibleRecords = internalRecords && !internalRecords.checked ? records.filter(item => {
      const methods = acquisition.get(normalize(item.name)) ?? [];
      return !methods.length || !methods.every(method => ['internal', 'unreleased'].includes(method.status));
    }) : records;
    results = finder(visibleRecords, box?.value ?? query, group);
    list.replaceChildren(...results.slice(0, shown).map(renderCard));
    count.textContent = results.length ? `Showing ${Math.min(shown, results.length)} of ${results.length.toLocaleString()}` : 'No matching entries.';
    more.hidden = shown >= results.length;
    const first = list.querySelector('details');
    if (autoOpen && query && normalize(results[0]?.name) === normalize(query) && first) first.open = true;
  };
  filters(main.querySelector('.filters'), labelSet, initial, value => {
    if (onGroup) { onGroup(value, box?.value); return; }
    group = value;
    refresh();
  });
  box?.addEventListener('input', refresh);
  internalRecords?.addEventListener('change', refresh);
  more.addEventListener('click', () => {
    list.append(...results.slice(shown, shown + pageSize).map(renderCard));
    shown += pageSize;
    count.textContent = `Showing ${Math.min(shown, results.length)} of ${results.length.toLocaleString()}`;
    more.hidden = shown >= results.length;
  });
  refresh();
}

function guideHub(type, query) {
  const subject = guideGroups[type];
  const routes = [
    ['endgame', 'Kuva weapons', 'Create a Lich, select its weapon, solve the Requiems, and claim it.', '#subjects/kuva'],
    ['endgame', 'Sisters & Tenet weapons', 'Start a Sister or use Ergo Glast’s separate Tenet shop.', '#subjects/sisters'],
    ['live', 'Technocyte Coda', 'Antivirus, the On-lyne fight, Heartcells, and Eleanor’s weapon shop.', '#subjects/coda'],
    ['syndicates', 'The Zariman', 'Holdfasts ranks, Voidplumes, Incarnons, Gyre, and mission rewards.', '#subjects/zariman'],
    ['progression', 'New to Warframe', 'Start with the first few hours, your Foundry, and a build you can afford.', guideLink('first-hours')],
    ['quest', 'Follow the quest path', 'See story milestones in order and check off completed quests.', guideCategory('Quest')],
    ['endgame', 'Returning player', 'Match your last quest to a route back into the game.', guideLink('returning-tenno')],
    ['farming', 'Farm resources', 'Find the mission, what to bring, and when to extract.', guideCategory('Farming')],
    ['syndicates', 'Rank up Syndicates', 'Figure out where to start and what each faction unlocks.', guideCategory('Syndicates')],
    ['vault', 'Get a vaulted Prime', 'Check which gear rotates and which relics you can still open.', '#vault'],
  ];
  let before = '';
  if (type === 'Quest') {
    const quests = guides.filter(item => item.type === 'Quest' && item.id.startsWith('quest-'));
    const done = quests.filter(item => questProgress[item.id]).length;
    const featuredIds = ['quest-awakening', 'quest-the-second-dream', 'quest-the-new-war', 'quest-prologue-to-tau'];
    const milestones = featuredIds.map(id => guides.find(g => g.id === id)).filter(Boolean);
    before = `<section class="quest-route"><div>
      <h2>Main story milestones</h2><p><strong>${done} of ${quests.length}</strong> listed quests complete</p><progress aria-label="Quest progress" value="${done}" max="${Math.max(1, quests.length)}"></progress>
      </div><ol>${milestones.map(g => `<li><a href="${guideLink(g.id)}">${escape(g.name)}</a></li>`).join('')}</ol></section>`;
  } else if (!subject) {
    before = `<div class="art-grid guide-paths">${routes.map(artCard).join('')}</div><p><a class="secondary-button" href="#subjects">Browse every subject</a></p><div class="group-heading"><h2>All guides</h2></div>`;
  } else {
    before = '<p class="browse-back"><a href="#guides">Browse all guide topics</a></p>';
  }
  const records = entries.filter(e => e.group === 'guides');
  const options = [['', 'All guides'], ...Object.entries(guideGroups).filter(([value]) => records.some(g => g.type === value)).map(([value, group]) => [value, group[1]])];
  listPage({
    title: subject?.[1] ?? 'Guides & quests',
    intro: guidesError ? 'The guide snapshot failed to load.' : subject?.[2] ?? 'Choose the route that matches where you are in the game.',
    art: subject?.[0] ?? 'guides',
    records, labelSet: options, initial: subject ? type : '', query, before, finder: findGuides, placeholder: 'Find a guide or quest',
    onGroup: (next, search) => { location.hash = '#guides' + (next || search ? '/' + encodeURIComponent(next) : '') + (search ? '/' + encodeURIComponent(search) : ''); },
  });
}

function subjectPage(id) {
  const subject = subjects.find(subject => subject.id === id);
  if (!subject) {
    main.innerHTML = artHeading('guides', 'Explore every subject', 'Choose an activity to see its unlocks, farming routes, gear and rewards.') +
      `<div class="art-grid">${subjects.map(subject => artCard([subject.art, subject.title, subject.description, '#subjects/' + subject.id])).join('')}</div>` +
      `<p class="footnote"><a href="#coverage">Review the guide’s source coverage</a></p>`;
    return;
  }
  const records = subjectGuides(entries.filter(item => item.group === 'guides'), subject);
  const matchingGear = entries.filter(item => item.group !== 'guides' && !['primes', 'components'].includes(item.group) && (
    ['kuva','sisters','coda'].includes(subject.id)
      ? weaponFamily(item) === ({ kuva: 'Kuva weapons', sisters: 'Tenet weapons', coda: 'Coda weapons' })[subject.id]
      : (acquisition.get(normalize(item.name)) ?? []).some(method => records.some(guide => guide.id === method.guideId))
  ));
  const before = `<p class="browse-back"><a href="#subjects">All subjects</a></p>` +
    (matchingGear.length ? `<details class="subject-gear"><summary>Browse ${matchingGear.length} related items and their acquisition routes</summary><div class="card-list" data-subject-gear></div></details>` : '');
  listPage({ title: subject.title, intro: subject.description, art: subject.art, records,
    labelSet: [], before, finder: findGuides, placeholder: 'Find a guide within this subject' });
  const target = main.querySelector('[data-subject-gear]');
  if (target) target.replaceChildren(...matchingGear.map(renderCard));
}

function coveragePage() {
  const groups = Object.entries(catalog.groups).map(([group, items]) => ({ group, items, report: sourceCoverage(items, acquisition) }));
  main.innerHTML = artHeading('guides', 'Source coverage', 'See which catalog entries have acquisition walkthroughs, published source rows, or a route still awaiting review.') +
    `<section class="panel"><h2>What these counts mean</h2><p>Acquisition routes explain how to obtain an item using its source data. Archived and internal records have availability explanations. Source rows identify drops for an item or its components. Entries under review still require acquisition evidence.</p>
    <p>${guides.length} guides across ${subjects.length} subjects. ${acquisitionLoadErrors.length ? `Some content failed to load: ${acquisitionLoadErrors.map(escape).join(', ')}. Reload to retry.` : 'All bundled guide and acquisition files loaded.'}</p></section>` +
    table(['Category','Entries','Acquisition route','Archived / internal','Source rows only','Needs review'], groups.map(({ group, items, report }) => [escape(categories[group] ?? group), items.length, report.detailed.length, report.classified.length, report.sourceOnly.length, report.missing.length])) +
    groups.filter(({ report }) => report.missing.length).map(({ group, report }) => `<details class="entry-card"><summary><span class="entry-meta"><strong>${escape(categories[group] ?? group)}</strong><small>${report.missing.length} acquisition routes need review</small></span></summary><div class="entry-body">${report.missing.map(item => queryLink(item.name)).join(' · ')}</div></details>`).join('') +
    `<p class="footnote">Drop snapshot ${escape(catalog.source?.dropUpdatedAt ?? 'date unavailable')} · ${link(catalog.source?.url, 'Catalog source')} · ${link('https://www.warframe.com/en/patch-notes', 'Official patch notes')}</p>`;
}

function readGuide(id) {
  const item = guides.find(record => record.id === id);
  if (!item) {
    main.innerHTML = pageHeading('Guide unavailable', 'Open the guide library to find another route.') + '<a href="#guides">Browse guides</a>';
    return;
  }
  const group = guideGroups[item.type];
  main.innerHTML = `<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="#guides">Guides</a>${group ? `<a href="${guideCategory(item.type)}">${escape(group[1])}</a>` : ''}</nav>` +
    artHeading(group?.[0] ?? 'progression', item.name, item.description, { label: group?.[1] }) +
    '<article class="reading-body"></article>' + credits();
  renderGuide(main.querySelector('.reading-body'), item);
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
  main.innerHTML = artHeading('farming', 'Official drop tables', 'Search by reward, node, enemy, rotation or reward pool.') + '<p class="loading" role="status">Loading published PC drop data…</p>';
  const data = await loadDrops();
  if (!current()) return;
  const rows = data.sections?.flatMap(s => (s.rows ?? []).map(row => ({ ...row, name: row.name ?? row.item, section: s.name }))) ?? [];
  main.innerHTML = artHeading('farming', 'Official drop tables', 'Enter an item to find where it drops, or enter a mission name to see its reward pool.') + `
    <p class="browse-back"><a href="${guideCategory('Farming')}">Open farming guides</a> for recommended missions, rotation tips, and alternatives.</p>
    <div class="toolbar"><input id="drop-search" type="search" aria-label="Search drop tables" placeholder="Try Orokin Cell or Hydron">
      <select id="drop-section" aria-label="Drop category"><option value="">All drop categories</option>${(data.sections ?? []).map(s => `<option>${escape(s.name)}</option>`).join('')}</select></div>
    <div data-acquisition-results></div><p class="count" role="status"></p><div data-results></div><button class="secondary-button" data-more>Load more</button>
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
    const term = normalize(search.value);
    const exactItems = entries.filter(item => item.group && normalize(item.name) === term);
    const matchingItems = exactItems.length ? exactItems : term ? searchEntries(entries, search.value).filter(item => item.group).slice(0, 8) : [];
    main.querySelector('[data-acquisition-results]').innerHTML = matchingItems.map(item => `<section><h2>${queryLink(item.name)}</h2>${acquisitionHtml(item)}${resourceInfoHtml(item)}<p>${queryLink(item.name)} — open the catalog entry for its recipe, stats and component sources.</p></section>`).join('');
    paintRows(0);
  }
  let timer;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 120); });
  select.addEventListener('change', update);
  more.addEventListener('click', () => { const offset = shown; shown += pageSize; paintRows(offset); });
  update();
}

function offlinePage() {
  main.innerHTML = artHeading('guides', 'Offline database', 'Take the reference library with you. Download the catalog, farming guides and source snapshots into this browser.') +
    `<section class="panel"><h2>Store a local copy</h2><p>Includes the catalog, official drop snapshot, written guides and the latest bundled price sample. Live feeds need a connection to refresh. Some item art loads from its source when online.</p>
    <button class="primary-button" type="button" data-save>Download offline database</button>
    <p data-offline-status class="count" role="status"></p></section>
    <section class="panel"><h2>Data sources</h2><p>${link('https://www.warframe.com/droptables', 'Official drop tables')} ·
    ${link('https://github.com/WFCD/warframe-items', 'WFCD Warframe Items')} ·
    ${link('https://www.warframe.com/en/guides/quest-guide', 'Official quest guide')}</p>
    <p>Keep a separate backup of saved builds and Mastery from their respective tools. Browser storage can be cleared by browser settings.</p></section>
    <section class="panel"><h2>Artwork &amp; themes</h2><p>Warframe art and screenshots © Digital Extremes.</p>
    <p>${link('https://www.warframe.com/en/news/warframe-fansite-kit', 'Digital Extremes Fan Kit')} ·
    ${link('https://wiki.warframe.com/w/Settings/Interface/Backgrounds_and_Themes', 'In-game theme references')}</p>
    <details class="spoiler-content"><summary>Credits for section artwork</summary><ul data-art-credits><li>Loading artwork credits…</li></ul></details></section>`;
  const creditList = main.querySelector('[data-art-credits]');
  fetch('./assets/visuals/sources.json', { signal: AbortSignal.timeout(8000) }).then(response => {
    if (!response.ok) throw new Error('Credit list unavailable');
    return response.json();
  }).then(art => {
    creditList.innerHTML = art.map(item => `<li>${link(item.source, item.description)}</li>`).join('');
  }).catch(() => { creditList.innerHTML = '<li><a href="./assets/visuals/sources.json">Open the artwork source list</a></li>'; });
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
  document.body.dataset.page = view === 'codex' ? value : view;
  document.body.dataset.section = view === 'vault' || view === 'codex' && value === 'relics' ? 'prime' : view === 'codex' ? value : view;
  document.title = view === 'home' ? 'Warframe Relay' : `${view === 'codex' ? categories[value] ?? 'Codex' : ({ live: 'Star Chart', vault: 'Prime Vault', market: 'Platinum prices', drops: 'Drop tables', build: 'Build calculator', mastery: 'Mastery tracker', offline: 'Offline database', guides: 'Guides', subjects: 'All subjects', search: 'Search' })[view] ?? 'Guide'} · Warframe Relay`;
  for (const nav of document.querySelectorAll('[data-route]')) {
    const active = nav.dataset.route === (view === 'codex' ? `${view}/${arg}` : view === 'guide' ? 'guides' : view);
    if (active) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  }
  if (view === 'home') return cover();
  if (view === 'drops') return dropsPage(value, current);
  if (view === 'live') return renderWorld(main, current);
  if (view === 'market') return renderMarket(main, value, current);
  if (view === 'offline') return offlinePage();
  if (!loaded) { main.innerHTML = '<p class="loading" role="status">Loading the Codex…</p>'; return; }
  if (view === 'guide') return readGuide(value);
  if (view === 'subjects') return subjectPage(value);
  if (view === 'coverage') return coveragePage();
  if (view === 'vault') {
    main.innerHTML = artHeading('vault', 'Prime Vault', 'Browse vaulted Prime gear and relics.') + '<p class="loading" role="status">Loading Vault records…</p>';
    try {
      const { renderVault } = await import('./vault.mjs?v=4');
      if (current()) await renderVault(main, catalog, current, value);
    } catch (error) {
      if (current()) main.insertAdjacentHTML('beforeend', '<p>The Prime Vault could not load. Reload the page to try again.</p>');
      console.error(error);
    }
    return;
  }
  if (view === 'build' || view === 'mastery') {
    const build = view === 'build';
    main.innerHTML = artHeading(build ? 'endgame' : 'syndicates', build ? 'Build calculator' : 'Mastery tracker', build ? 'Choose your gear, then add mods to see how much capacity and Forma the build needs.' : 'Mark the gear you own and record the highest rank you’ve earned on each item.') + '<div data-player></div>';
    try {
      const tools = await import('./player.mjs?v=2');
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
      art: 'guides',
      records: entries, labelSet: [['', 'All'], ...Object.entries(categories), ['primes', 'Prime parts'], ['components', 'Components'], ['guides', 'Guides']],
      query: value, showSearch: false, autoOpen: true,
    });
  }
  if (view === 'guides') return guideHub(value, decode(extra));
  if (view === 'codex' && categories[value]) {
    const records = entries.filter(e => e.group === value || (value === 'relics' && (e.group === 'primes' || (e.group === 'warframes' || e.group === 'weapons') && e.isPrime)));
    const types = [...new Set(records.map(e => e.type).filter(Boolean))].sort();
    const weaponFamilies = value === 'weapons' ? ['Kuva weapons', 'Tenet weapons', 'Coda weapons', 'Zariman weapons', 'Prime weapons', 'Exalted weapons'].map(family => [family, family]) : [];
    return listPage({
      title: categories[value], intro: catalogError ? 'The catalog snapshot failed to load.' : catalogVisuals[value].text,
      art: value === 'relics' ? 'vault' : value === 'resources' ? 'farming' : value === 'warframes' ? 'hero' : 'endgame',
      gallery: true, images: value === 'warframes' ? catalogArtwork(value).slice(0, 2) : [],
      before: catalogNavigation(value) + (value === 'relics' ? '<p class="browse-back"><a href="#vault">Open the Prime Vault</a> to check vaulted gear and Varzia’s rotation.</p>' : '') + `<p class="footnote catalog-date">${records.length.toLocaleString()} catalog records · Source snapshot ${escape(formatDate(catalog.updatedAt))} · <a href="#offline">Sources &amp; offline access</a></p>`,
      records, labelSet: [['', 'All'], ...weaponFamilies, ...types.map(type => [type, type])], query: decode(extra),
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
function setMenu(open) {
  menuToggle.setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('menu-open', open);
}
menuToggle.onclick = () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true');
document.querySelector('#nav').addEventListener('click', event => {
  if (!event.target.closest('a')) return;
  if (menuToggle.getAttribute('aria-expanded') === 'true' && location.hash === event.target.closest('a').hash) menuToggle.focus();
  setMenu(false);
});
document.querySelector('#global-form').addEventListener('submit', event => {
  event.preventDefault();
  const target = searchLink(queryBox.value.trim());
  if (location.hash === target) route();
  else location.hash = target;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menuToggle.focus();
  }
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.target.closest?.('input,textarea,select,[contenteditable]')) {
    event.preventDefault();
    queryBox.focus();
  }
});
window.addEventListener('hashchange', () => {
  if (location.hash === '#main') return;
  window.scrollTo(0, 0);
  setMenu(false);
  route();
  main.focus({ preventScroll: true });
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
route();
const supplementalNames = [...contentPacks.map(pack => pack + '-guides'), ...acquisitionPacks.map(pack => pack + '-acquisition')];
Promise.allSettled([readData('catalog'), readData('guides'), readData('resource-research'), ...supplementalNames.map(readData)]).then(([catalogResult, guidesResult, resourceResult, ...extra]) => {
  if (resourceResult.status === 'fulfilled') resourceResearch = new Map(resourceResult.value.map(row => [normalize(row.name), row]));
  if (catalogResult.status === 'fulfilled') catalog = catalogResult.value;
  else catalogError = true;
  if (guidesResult.status === 'fulfilled') guides = guidesResult.value;
  else guidesError = true;
  const routes = [];
  extra.forEach((result, index) => {
    if (result.status !== 'fulfilled') { acquisitionLoadErrors.push(supplementalNames[index]); return; }
    if (supplementalNames[index].endsWith('-guides')) guides.push(...result.value);
    else routes.push(...result.value);
  });
  acquisition = acquisitionIndex(routes);
  connectGuideOverviews();
  loaded = true;
  entries = catalogEntries(catalog);
  if (/^(home|codex|guides|guide|subjects|coverage|vault|search|build|mastery|drops)(\/|$)/.test(hashRoute())) route();
});
