import { worldCycles } from './cycles.mjs?v=1';
import { normalize, timeLeft } from './core.mjs?v=3';
import { artHeading, escape, link, localRead, localWrite, pageHeading, readData, sourcesTab, table } from './view.mjs?v=5';

// Warframe's own world state, translated by the Worker in worker/world-state (it adds the CORS header browsers need).
// Empty until the Worker is deployed; the page then goes straight to WarframeStat.us.
const workerSource = '';
const worldSource = 'https://api.warframestat.us/pc';
const staleAfter = 10 * 60000;
const marketSource = 'https://warframe.market/items/';
const date = value => {
  const result = new Date(value);
  return value && Number.isFinite(+result) ? result.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown';
};

function reward(value) {
  if (!value) return '';
  return [
    ...(value.items ?? []),
    ...(value.countedItems ?? []).map(x => `${x.count > 1 ? x.count + ' × ' : ''}${x.type ?? x.key}`),
    ...(value.credits ? [`${value.credits.toLocaleString()} Credits`] : []),
  ].filter(Boolean).join(' · ');
}

function timed(timestamp) {
  return `<span data-expiry="${escape(timestamp)}">${escape(timeLeft(timestamp))}</span>`;
}

// Entries the provider still lists but that have already ended, finished or not yet started are not shown.
export function activeWorldEntries(rows, now = Date.now()) {
  return (Array.isArray(rows) ? rows : []).filter(row => !row.completed && (!row.activation || Date.parse(row.activation) <= now) && (!row.expiry || Date.parse(row.expiry) > now));
}

function splitActive(rows) {
  return activeWorldEntries(rows);
}

// Of the responses we have, the one with the newest timestamp wins. On a tie the earlier entry (the preferred source) wins.
export function freshestWorld(candidates) {
  return candidates.filter(entry => entry?.data && Number.isFinite(Date.parse(entry.data.timestamp)))
    .sort((a, b) => Date.parse(b.data.timestamp) - Date.parse(a.data.timestamp))[0];
}

async function fetchWorld(url) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(11500) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const result = await response.json();
  if (!Number.isFinite(Date.parse(result.timestamp))) throw new Error('Missing response timestamp');
  return result;
}

const cycleName = state => state ? state.charAt(0).toUpperCase() + state.slice(1) : '';

function cycleLine(cycle) {
  if (cycle.pending) return `<strong>${escape(cycle.label)}</strong> · Waiting for a world-state update`;
  return `<strong>${escape(cycle.label)}</strong> · ${escape(cycleName(cycle.state))} · <span data-cycle-expiry="${escape(cycle.expiry)}">${timed(cycle.expiry)}</span>${cycle.projected ? ' <span class="muted" title="The world-state feed is behind, so this is worked out from the cycle\'s fixed length.">(estimated)</span>' : ''}`;
}

function panel(title, content) {
  return `<section class="panel"><h2>${escape(title)}</h2>${content}</section>`;
}

function list(rows, empty) {
  return rows.length ? `<ul>${rows.map(text => `<li>${text}</li>`).join('')}</ul>` : `<p class="muted">${escape(empty)}</p>`;
}

export async function renderWorld(root, current) {
  root.innerHTML = pageHeading('World state', 'Find active fissures, invasions, alerts and the current world cycles.') +
    `<div class="toolbar"><button type="button" class="secondary-button" data-refresh>Refresh now</button><span class="count" role="status" data-wire-status></span></div>
    <div data-world></div>${sourcesTab([{ url: 'https://api.warframe.com/cdn/worldState.php', label: 'Warframe official world state feed' }, { url: 'https://github.com/WFCD/warframe-worldstate-data', label: 'WFCD world state data tables' }, { url: 'https://docs.warframestat.us/', label: 'WarframeStat.us community API' }])}`;
  const target = root.querySelector('[data-world]');
  const status = root.querySelector('[data-wire-status]');
  const button = root.querySelector('[data-refresh]');
  let data = localRead('wf-guide-world', null);
  let fissureMode = 'all';

  const paint = () => {
    if (!data) return;
    const alerts = splitActive(data.alerts);
    const fissures = splitActive(data.fissures).filter(f => fissureMode === 'all' || (fissureMode === 'hard' ? f.isHard : fissureMode === 'storm' ? f.isStorm : !f.isHard && !f.isStorm));
    const invasions = splitActive(data.invasions);
    const cycles = worldCycles(data);
    const trader = data.voidTrader;
    const traderText = trader?.active && Date.parse(trader.expiry) > Date.now()
      ? `<p>${escape(trader.location)} · Leaves in ${timed(trader.expiry)}</p>${list((trader.inventory ?? []).map(i => escape(`${i.item} · ${i.ducats} Ducats · ${i.credits.toLocaleString()} Credits`)), 'No inventory in this response.')}`
      : trader?.activation && Date.parse(trader.activation) > Date.now() ? `<p>Arrives at ${escape(trader.location)} in ${timed(trader.activation)}.</p>` : '<p class="muted">Next visit is unavailable in this response.</p>';
    const sortie = splitActive([data.sortie].filter(Boolean))[0];
    const archon = splitActive([data.archonHunt].filter(Boolean))[0];
    target.innerHTML = `<h2 class="world-feed-heading">System overview</h2><div class="live-grid">${panel('World cycles', list(cycles.map(cycleLine), 'No cycles available.'))}
      ${panel('Alerts', list(alerts.map(a => `<strong>${escape(a.mission?.description || a.mission?.node || 'Alert')}</strong> · ${escape(a.mission?.node)} · ${escape(reward(a.mission?.reward))} · ${timed(a.expiry)}`), 'No active alerts in this response.'))}
      ${panel('Void Trader', traderText)}
      ${panel('The Steel Path', data.steelPath?.currentReward && Date.parse(data.steelPath.expiry) > Date.now() ? `<p>${escape(data.steelPath.currentReward.name)} · ${escape(data.steelPath.currentReward.cost)} Steel Essence · ${timed(data.steelPath.expiry)}</p>` : '<p class="muted">Rotation unavailable.</p>')}
      ${panel('Sortie', sortie ? `<p>Reset in ${timed(sortie.expiry)}</p>${list((sortie.variants ?? []).map(m => `<strong>${escape(m.node)}</strong> · ${escape(m.missionType)} · ${escape(m.modifier)}`), 'No missions listed.')}` : '<p class="muted">Sortie unavailable.</p>')}
      ${panel('Archon Hunt', archon ? `<p>Reset in ${timed(archon.expiry)}</p>${list((archon.missions ?? []).map(m => `<strong>${escape(m.node)}</strong> · ${escape(m.type)}`), 'No missions listed.')}` : '<p class="muted">Archon Hunt unavailable.</p>')}
    </div>
    ${panel('Void fissures', `<div class="toolbar"><label for="fissure-mode">Show</label><select id="fissure-mode"><option value="all">All fissures</option><option value="normal">Normal</option><option value="hard">Steel Path</option><option value="storm">Void Storm</option></select></div>${fissures.length ? table(['Tier', 'Mission', 'Mode', 'Time left'], fissures.map(f => [escape(f.tier), escape(`${f.node} · ${f.missionType}`), f.isHard ? 'Steel Path' : f.isStorm ? 'Void Storm' : 'Normal', timed(f.expiry)])) : '<p class="muted">No active fissures match.</p>'}`)}
    ${panel('Invasions', list(invasions.map(i => `<strong>${escape(i.node)}</strong> · ${escape(i.desc)} · ${escape([reward(i.attacker?.reward), reward(i.defender?.reward)].filter(Boolean).join(' / '))}`), 'No active invasions.'))}
    ${panel('Nightwave', list(splitActive(data.nightwave?.activeChallenges).map(a => `<strong>${escape(a.title)}</strong> · ${escape(a.desc)} · ${escape(a.reputation)} Standing`), 'No active challenges in this response.'))}`;
    const selector = target.querySelector('#fissure-mode');
    selector.value = fissureMode;
    selector.addEventListener('change', () => { fissureMode = selector.value; paint(); target.querySelector('#fissure-mode')?.focus(); });
  };

  const refresh = async () => {
    button.disabled = true;
    status.textContent = 'Contacting the world-state service…';
    try {
      const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
      // Worker first (Warframe's own feed), then WarframeStat.us. A fresh answer ends the search.
      const sources = [workerSource && ['the live feed', workerSource], ['WarframeStat.us', local ? './api/world' : worldSource]].filter(Boolean);
      const received = [];
      for (const [label, url] of sources) {
        try {
          const result = await fetchWorld(url);
          received.push({ label, data: result, network: true });
          if (Date.now() - Date.parse(result.timestamp) <= staleAfter) break;
        } catch (error) { console.warn(`${label} request failed`, error.message); }
      }
      if (!current()) return;
      const bundled = received.some(entry => Date.now() - Date.parse(entry.data.timestamp) <= staleAfter) ? null : await readData('world').catch(() => null);
      if (!current()) return;
      const best = freshestWorld([...received, bundled && { label: 'the bundled snapshot', data: bundled }, data && { label: 'the saved copy', data }]);
      if (!best) throw new Error('No world state available');
      if (best.data !== data) {
        data = best.data;
        if (best.network) localWrite('wf-guide-world', data);
      }
      const age = Date.now() - Date.parse(data.timestamp);
      status.textContent = !best.network
        ? 'Live refresh unavailable. Showing world-state snapshot from ' + date(data.timestamp)
        : age > staleAfter
          ? `The world-state providers have not updated since ${date(data.timestamp)}. Cycle timers are worked out from their fixed lengths; fissures, invasions and the sortie may be out of date. · Auto-refresh every minute`
          : 'Connected · PC world state ' + date(data.timestamp) + ' · Auto-refresh every minute';
      paint();
    } catch (error) {
      if (!current()) return;
      console.warn('World state request failed', error.message);
      status.textContent = data ? 'Live refresh unavailable. Showing world-state snapshot from ' + date(data.timestamp) : 'World state is unavailable. Try again when connected.';
      paint();
    } finally { if (current()) button.disabled = false; }
  };
  button.addEventListener('click', refresh);
  if (data) status.textContent = 'Saved world state ' + date(data.timestamp) + ' · Checking for updates…';
  paint();
  await refresh();
  if (!current()) return;
  const interval = setInterval(() => {
    if (!current()) { clearInterval(interval); return; }
    for (const el of target.querySelectorAll('[data-expiry]')) el.textContent = timeLeft(el.dataset.expiry);
    if ([...target.querySelectorAll('[data-cycle-expiry]')].some(el => Date.parse(el.dataset.cycleExpiry) <= Date.now())) paint();
  }, 15000);
  const refreshClock = setInterval(() => {
    if (!current()) { clearInterval(refreshClock); return; }
    if (!document.hidden && !button.disabled) refresh();
  }, 60000);
}

export function marketSampleFreshness(timestamp, now = Date.now()) {
  const sampledAt = Date.parse(timestamp);
  if (!Number.isFinite(sampledAt)) return { stale: true, label: 'Sample time unknown' };
  const hours = Math.max(0, (now - sampledAt) / 3600000);
  const age = hours < 1 ? 'less than an hour old' : hours < 48 ? Math.floor(hours) + ' hours old' : Math.floor(hours / 24) + ' days old';
  return { stale: hours > 1, label: (hours > 1 ? 'Stale sample · ' : 'Sample · ') + age };
}

function price(value) {
  return Number.isFinite(value) ? `${value.toLocaleString()} Platinum` : '—';
}

function observations(item) {
  const source = sourcesTab([{ url: marketSource + encodeURIComponent(item.slug), label: 'View current listings on Warframe.market' }]);
  const valid = (item.history ?? []).filter(point => Number.isFinite(point.ask)).slice(-24);
  const top = Math.max(...valid.map(point => point.ask), 1);
  const bars = valid.map(point => `<span style="--bar-height:${Math.max(2, Math.round(point.ask / top * 110))}px" title="${escape(date(point.at) + ' · ' + price(point.ask))}"></span>`).join('');
  return `<p><strong>${escape(marketSampleFreshness(item.sampledAt).label)}</strong> · ${escape(date(item.sampledAt))}.</p>${source}
    ${valid.length > 1 ? `<h4>Lowest observed asks over time</h4><div class="market-bars" aria-hidden="true">${bars}</div>` : ''}
    ${table(['Observed', 'Lowest asking', 'Highest bid'], (item.history ?? []).slice(-7).reverse().map(point => [escape(date(point.at)), price(point.ask), price(point.bid)]))}`;
}

export async function renderMarket(root, query, current) {
  const heading = artHeading('vault', 'Platinum prices', 'Compare sampled PC crossplay asks and bids, then open current listings before trading.');
  root.innerHTML = heading + '<p class="loading" role="status">Loading price snapshots…</p>';
  let data;
  try { data = await readData('market'); } catch {
    if (current()) root.innerHTML = heading + `<p class="error">The price snapshot is unavailable.</p>${sourcesTab([{ url: 'https://warframe.market/', label: 'Browse Warframe.market' }])}`;
    return;
  }
  if (!current()) return;
  let watch = localRead('wf-guide-price-watch', {});
  root.innerHTML = heading + `
    <p class="muted">Prices are scheduled asking and bidding samples, not a live quote or completed trades. Each item shows its own sample time.</p>
    <div class="toolbar"><button type="button" class="secondary-button" data-refresh-market>Check for newer snapshot</button><input type="search" id="market-search" aria-label="Filter Platinum prices" placeholder="Find a Prime set">
    <label class="quest-check"><input type="checkbox" data-watch-only> Watchlist only</label>
    <select aria-label="Sort prices" id="market-sort"><option value="name">Name</option><option value="lowest">Lowest ask</option><option value="highest">Highest ask</option></select></div>
    <p role="status" data-market-freshness></p><p class="count" role="status"></p><div class="card-list"></div>
    <p class="footnote">Prices come from Warframe.market samples. This guide adds farm and acquisition context. Most recent listings may differ from the sampled prices.</p>${sourcesTab([{ url: 'https://warframe.market/', label: 'Warframe.market' }])}`;
  const search = root.querySelector('#market-search');
  const sort = root.querySelector('#market-sort');
  const watchOnly = root.querySelector('[data-watch-only]');
  const rows = root.querySelector('.card-list');
  const count = root.querySelector('.count');
  const freshness = root.querySelector('[data-market-freshness]');
  const snapshotAge = () => {
    const stale = data.items.filter(item => marketSampleFreshness(item.sampledAt).stale).length;
    freshness.textContent = 'Published snapshot: ' + date(data.updatedAt) + '. ' + (stale ? stale + ' of ' + data.items.length + ' samples are stale or have unknown age. ' : '') + 'Published samples are checked on a 30-minute schedule; provider outages can delay updates. Live listings open on Warframe.market.';
  };
  snapshotAge();
  const refreshButton = root.querySelector('[data-refresh-market]');
  refreshButton.addEventListener('click', async () => {
    refreshButton.disabled = true;
    freshness.textContent = 'Checking the published snapshot…';
    try {
      const response = await fetch('./data/market.json', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error('Snapshot request failed');
      const fresh = await response.json();
      if (!Array.isArray(fresh.items) || !fresh.updatedAt) throw new Error('Invalid snapshot');
      if (!current()) return;
      data = fresh; snapshotAge(); paint();
    } catch { if (current()) freshness.textContent = 'Could not refresh. Showing the previously loaded snapshot from ' + date(data.updatedAt) + '.'; }
    finally { if (current()) refreshButton.disabled = false; }
  });
  search.value = query;
  function paint() {
    const terms = normalize(search.value).split(' ').filter(Boolean);
    const items = data.items.filter(item => terms.every(term => normalize(item.name).includes(term)) && (!watchOnly.checked || watch[item.slug])).sort((a, b) => {
      if (sort.value === 'lowest') return (a.ask ?? Infinity) - (b.ask ?? Infinity) || a.name.localeCompare(b.name);
      if (sort.value === 'highest') return (b.ask ?? -1) - (a.ask ?? -1) || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
    count.textContent = items.length ? `${items.length} Prime sets` : 'No matching Prime sets.';
    rows.replaceChildren(...items.map(item => {
      const detail = document.createElement('details');
      detail.className = 'entry-card';
      detail.innerHTML = `<summary><span class="entry-meta"><strong>${escape(item.name)}</strong><small>Ask ${price(item.ask)} · Bid ${price(item.bid)} · ${escape(marketSampleFreshness(item.sampledAt).label)} · ${escape(date(item.sampledAt))}</small></span></summary>
        <div class="entry-body"><div class="buttons"><button class="secondary-button" type="button" aria-pressed="${Boolean(watch[item.slug])}">${watch[item.slug] ? 'Remove from watchlist' : 'Add to watchlist'}</button>
        <a class="secondary-button" href="#search/${encodeURIComponent(item.name.replace(/ set$/i, ''))}">Find this gear and its farms</a></div>
        ${observations(item)}</div>`;
      const button = detail.querySelector('button');
      button.addEventListener('click', () => {
        watch = { ...watch, [item.slug]: !watch[item.slug] };
        const saved = localWrite('wf-guide-price-watch', watch);
        if (watchOnly.checked) { paint(); watchOnly.focus(); }
        else {
          button.textContent = watch[item.slug] ? 'Remove from watchlist' : 'Add to watchlist';
          button.setAttribute('aria-pressed', String(Boolean(watch[item.slug])));
        }
        if (!saved) count.textContent = 'Watchlist could not be saved on this device.';
      });
      detail.open = items.length === 1;
      return detail;
    }));
  }
  search.addEventListener('input', paint);
  sort.addEventListener('change', paint);
  watchOnly.addEventListener('change', paint);
  paint();
  const marketClock = setInterval(() => {
    if (!current()) { clearInterval(marketClock); return; }
    if (!document.hidden && !refreshButton.disabled) refreshButton.click();
  }, 300000);
}
