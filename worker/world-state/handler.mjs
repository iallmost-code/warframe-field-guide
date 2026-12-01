import { translateWorldState } from './translate.mjs';

// Cloudflare Worker: fetches Warframe's own world-state feed, which browsers cannot read directly, translates it into the
// shape the World page uses and serves it with the permission header browsers need. Responses are cached for 30 seconds.
const feed = 'https://api.warframe.com/cdn/worldState.php';
const dataRoot = 'https://raw.githubusercontent.com/WFCD/warframe-worldstate-data/master/data/';
const tableNames = ['solNodes', 'missionTypes', 'fissureModifiers', 'sortieData', 'languages'];
const allowedOrigins = new Set(['https://iallmost-code.github.io', 'http://127.0.0.1:4173', 'http://localhost:4173']);
const tableLife = 6 * 3600_000;
// An honest name for the requests this Worker makes, so Warframe's servers can see who is asking.
const agent = 'WarframeRelayWorldState/1.0 (+https://iallmost-code.github.io/warframe-field-guide/)';
let loaded;

async function loadTables() {
  if (loaded && Date.now() - loaded.at < tableLife) return loaded.tables;
  const entries = await Promise.all(tableNames.map(async table => {
    const response = await fetch(dataRoot + table + '.json', { cf: { cacheTtl: 86400, cacheEverything: true } });
    if (!response.ok) throw new Error(`${table} table returned ${response.status}`);
    return [table, await response.json()];
  }));
  loaded = { at: Date.now(), tables: Object.fromEntries(entries) };
  return loaded.tables;
}

function corsHeaders(request) {
  const origin = request.headers.get('Origin');
  const headers = { Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
  if (allowedOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

const answer = (response, extra) => {
  const result = new Response(response.body, response);
  for (const [key, value] of Object.entries(extra)) result.headers.set(key, value);
  return result;
};

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors });
    const url = new URL(request.url);
    if (url.pathname !== '/' && url.pathname !== '/world') return new Response('Not found', { status: 404, headers: cors });
    const cache = typeof caches === 'undefined' ? undefined : caches.default;
    const cacheKey = new Request(url.origin + '/world');
    const hit = await cache?.match(cacheKey);
    if (hit) return answer(hit, cors);
    try {
      const [response, tables] = await Promise.all([fetch(feed, { headers: { 'User-Agent': agent }, cf: { cacheTtl: 30, cacheEverything: true } }), loadTables()]);
      if (!response.ok) throw new Error(`Warframe returned ${response.status}`);
      const body = JSON.stringify(translateWorldState(await response.json(), tables));
      const result = new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=30' } });
      ctx?.waitUntil?.(cache?.put(cacheKey, result.clone()));
      return answer(result, cors);
    } catch (error) {
      return new Response(JSON.stringify({ error: String(error.message ?? error) }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
  },
};
