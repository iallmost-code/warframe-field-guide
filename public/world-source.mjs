// Where the World page gets Warframe's live world state.
//
// worldProxy is the address of the small Cloudflare Worker in worker/world-state/. Warframe's own feed is the freshest
// source, but browsers cannot read it directly, so the Worker fetches it and passes it on. While this is empty the page
// uses WarframeStat.us and the bundled snapshot only.
export const worldProxy = '';

// What the live feed supplies. Everything else (cycles, Nightwave, the Steel Path rotation) stays with the other source.
const liveFields = ['fissures', 'invasions', 'alerts', 'sortie', 'archonHunt', 'voidTrader'];

export function mergeLive(base, live) {
  if (!live) return base;
  const merged = { ...(base ?? {}), timestamp: live.timestamp, liveSource: live.source ?? 'live' };
  for (const field of liveFields) if (field in live) merged[field] = live[field];
  return merged;
}

export function freshest(...states) {
  return states.filter(state => state && Number.isFinite(Date.parse(state.timestamp))).sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0] ?? null;
}
