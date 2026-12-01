// World cycles with a fixed length (Warframe Wiki: Plains of Eidolon, Orb Vallis, Cambion Drift, Zariman Ten Zero).
// WarframeStat.us sometimes stops updating for a while. When a cycle has already ended in its last response, roll it
// forward from the boundary it reported instead of showing a dead timer.
const MINUTE = 60_000;
const loops = {
  cetus: [['day', 100 * MINUTE], ['night', 50 * MINUTE]],
  vallis: [['warm', 400_000], ['cold', 20 * MINUTE]],
  zariman: [['grineer', 150 * MINUTE], ['corpus', 150 * MINUTE]],
};
// The wiki gives each loop to within about a second, so projecting far ahead would drift. Past a day, say nothing.
const longestProjection = 24 * 60 * MINUTE;

export function projectCycle(kind, cycle, now = Date.now()) {
  if (!cycle) return null;
  const expiry = Date.parse(cycle.expiry);
  if (!Number.isFinite(expiry)) return null;
  const state = String(cycle.state ?? (cycle.isCorpus === true ? 'corpus' : cycle.isCorpus === false ? 'grineer' : '')).toLowerCase();
  if (expiry > now) return { state, expiry: cycle.expiry, projected: false };
  const loop = loops[kind];
  const start = loop?.findIndex(([name]) => name === state) ?? -1;
  if (start < 0 || now - expiry > longestProjection) return { state: '', expiry: cycle.expiry, projected: false, pending: true };
  let index = start;
  let end = expiry;
  while (end <= now) {
    index = (index + 1) % loop.length;
    end += loop[index][1];
  }
  return { state: loop[index][0], expiry: new Date(end).toISOString(), projected: true };
}

// Cambion Drift follows the Plains of Eidolon: Fass while it is day there, Vome while it is night.
export function projectCambion(cambion, cetus, now = Date.now()) {
  if (!cambion) return null;
  const own = projectCycle('cambion', cambion, now);
  if (own && !own.pending) return own;
  if (!cetus || cetus.pending || !cetus.state) return own;
  return { state: cetus.state === 'day' ? 'fass' : 'vome', expiry: cetus.expiry, projected: true };
}

export function worldCycles(data, now = Date.now()) {
  const cetus = projectCycle('cetus', data.cetusCycle, now);
  const rows = [
    ['Earth', projectCycle('earth', data.earthCycle, now)],
    ['Cetus', cetus],
    ['Orb Vallis', projectCycle('vallis', data.vallisCycle, now)],
    ['Cambion Drift', projectCambion(data.cambionCycle, cetus, now)],
    ['Duviri', projectCycle('duviri', data.duviriCycle, now)],
    ['Zariman', projectCycle('zariman', data.zarimanCycle, now)],
  ];
  return rows.filter(([, cycle]) => cycle).map(([label, cycle]) => ({ label, ...cycle }));
}
