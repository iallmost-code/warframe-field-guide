import { escape } from './view.mjs?v=3';
import { timeLeft } from './core.mjs?v=3';

// Mission regions come from the provider's node labels, not substring guesses.
export function missionRegion(node) {
  return String(node ?? '').match(/\(([^()]+)\)\s*$/)?.[1] ?? '';
}
export function activeWorldEntries(rows, now = Date.now()) {
  return (Array.isArray(rows) ? rows : []).filter(row => !row.completed && (!row.activation || Date.parse(row.activation) <= now) && (!row.expiry || Date.parse(row.expiry) > now));
}
export function worldActivities(data, now = Date.now()) {
  const activities = [];
  const add = (rows, kind, title, expiry) => {
    for (const row of activeWorldEntries(rows, now)) {
      const node = row.node ?? row.mission?.node;
      activities.push({ kind, node, region: missionRegion(node), title: title(row), expiry: row.expiry ?? expiry, raw: row });
    }
  };
  add(data.fissures, 'fissure', f => `${f.tier} · ${f.missionType} · ${f.isStorm ? 'Void Storm' : f.isHard ? 'Steel Path' : 'Normal'}`);
  add(data.invasions, 'invasion', i => i.desc || 'Invasion');
  add(data.alerts, 'alert', a => a.mission?.description || a.mission?.type || 'Alert');
  if (activeWorldEntries([data.sortie].filter(Boolean), now).length) add(data.sortie.variants, 'sortie', m => `Sortie · ${m.missionType}`, data.sortie.expiry);
  if (activeWorldEntries([data.archonHunt].filter(Boolean), now).length) add(data.archonHunt.missions, 'archon', m => `Archon Hunt · ${m.type}`, data.archonHunt.expiry);
  return activities;
}
const destinations = ['Mercury','Venus','Earth','Mars','Deimos','Phobos','Ceres','Jupiter','Europa','Saturn','Uranus','Neptune','Pluto','Eris','Sedna','Void','Lua','Kuva Fortress','Zariman'];
// Labels sit alongside the planets in Digital Extremes' Star Chart screenshot.
const pins = [['Mercury',44,60],['Venus',54,68],['Earth',63,51],['Mars',61,34],['Jupiter',30,50],['Saturn',50,86],['Uranus',73,79],['Neptune',74,33],['Pluto',84,51],['Void',12,35]];
const kinds = [['all','All activity'],['fissure','Void fissures'],['invasion','Invasions'],['alert','Alerts'],['sortie','Sortie'],['archon','Archon Hunt']];

export function renderStarChart(root, data, state = { region: 'all', kind: 'all' }) {
  if (!root) return;
  const activities = worldActivities(data);
  const regions = [...new Set([...destinations, ...activities.map(a => a.region).filter(Boolean)])];
  const counts = region => activities.filter(a => a.region === region && (state.kind === 'all' || state.kind === a.kind)).length;
  const filtered = activities.filter(a => (state.region === 'all' || state.region === a.region) && (state.kind === 'all' || state.kind === a.kind));
  const button = (region, pin = false, x = 0, y = 0) => `<button type="button" class="${pin ? 'chart-pin' : 'chart-destination'}" data-region="${escape(region)}" aria-pressed="${state.region === region}"${pin ? ` style="--pin-x:${x}%;--pin-y:${y}%"` : ''}><span>${escape(region)}</span><b aria-label="${counts(region)} activities">${counts(region)}</b></button>`;
  root.innerHTML = `<section class="star-chart" aria-labelledby="star-chart-title">
    <div class="chart-title"><div><p class="chart-eyebrow">Navigation / Origin System</p><h2 id="star-chart-title">The Star Chart</h2></div><span class="chart-total">${activities.length} active missions in feed</span></div>
    <div class="chart-map"><img src="./assets/visuals/guides.webp" alt="Warframe's in-game Star Chart with the Origin System and a meditating Tenno" width="1600" height="900"><div class="chart-shade"></div><div class="chart-map-caption">Choose your destination<span>Explore the activity feed below</span></div>${pins.map(p => button(p[0], true, p[1], p[2])).join('')}</div>
    <div class="chart-controls"><div class="chart-toolbar"><button type="button" class="chart-destination" data-region="all" aria-pressed="${state.region === 'all'}">Entire system <b>${activities.length}</b></button><label>Activity <select data-chart-kind>${kinds.map(([v,label]) => `<option value="${v}"${state.kind === v ? ' selected' : ''}>${label}</option>`).join('')}</select></label></div><div class="chart-destinations" aria-label="Star Chart destinations">${regions.map(r => button(r)).join('')}</div>
    <div class="chart-results-heading"><h3>${escape(state.region === 'all' ? 'Across the Origin System' : state.region)}</h3><span role="status">${filtered.length} matching ${filtered.length === 1 ? 'mission' : 'missions'}</span></div>
    <div class="chart-missions">${filtered.length ? filtered.map(a => `<article class="chart-mission"><span class="chart-mission-kind">${escape(kinds.find(k => k[0] === a.kind)?.[1] ?? a.kind)}</span><h4>${escape(a.node || 'Location unavailable')}</h4><p>${escape(a.title)}</p>${a.expiry ? `<span class="chart-timer" data-expiry="${escape(a.expiry)}">${escape(timeLeft(a.expiry))}</span>` : '<span class="chart-timer">Until completed</span>'}</article>`).join('') : '<p class="chart-empty">No active missions of this type are listed here. Try another destination or activity.</p>'}</div>
    <p class="chart-note">Official Warframe Star Chart image. Mission matches use the location in the world-state feed. This activity view does not represent your personal unlocks, Junction progress, or every playable node.</p></div></section>`;
  for (const b of root.querySelectorAll('[data-region]')) b.addEventListener('click', () => { const r = b.dataset.region; state.region = r; renderStarChart(root, data, state); root.querySelector(`.chart-destinations [data-region="${CSS.escape(r)}"], .chart-toolbar [data-region="${CSS.escape(r)}"]`)?.focus({ preventScroll: true }); });
  root.querySelector('[data-chart-kind]').addEventListener('change', e => { state.kind = e.target.value; renderStarChart(root, data, state); root.querySelector('[data-chart-kind]').focus({ preventScroll: true }); });
}
