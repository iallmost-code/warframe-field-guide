import tables from './tables.json' with { type: 'json' };
import { translateWorldState } from './translate.mjs';

export const feedUrl = 'https://api.warframe.com/cdn/worldState.php';
const maxAge = 45; // seconds the translated answer is reused. The official feed itself says max-age=38.

// The published site and local development. Anything else gets the data without a CORS header, so browsers will not read it.
const allowed = origin => origin === 'https://iallmost-code.github.io' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin ?? '');

function headers(request, extra = {}) {
  const origin = request.headers.get('Origin');
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Vary': 'Origin',
    ...(allowed(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
    ...extra,
  };
}

export async function handle(request, { fetchFeed = () => fetch(feedUrl, { cf: { cacheTtl: 30, cacheEverything: true } }), cache, now = () => Date.now() } = {}) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: headers(request, { 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400' }) });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD, OPTIONS' } });
  const path = new URL(request.url).pathname;
  if (path !== '/' && path !== '/world') return new Response(JSON.stringify({ error: 'Not found' }), { status: 404, headers: headers(request) });

  // The cache stores the translated body only, keyed without the caller's origin, so every site shares one entry.
  const key = new Request(new URL('/world', request.url).href);
  const hit = await cache?.match(key);
  if (hit) return new Response(hit.body, { status: 200, headers: headers(request, { 'Cache-Control': `public, max-age=${maxAge}`, 'X-World-Cache': 'hit' }) });
  try {
    const upstream = await fetchFeed();
    if (!upstream.ok) throw new Error(`Official feed returned ${upstream.status}`);
    const body = JSON.stringify(translateWorldState(await upstream.json(), tables, now()));
    await cache?.put(key, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${maxAge}` } }));
    return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers: headers(request, { 'Cache-Control': `public, max-age=${maxAge}`, 'X-World-Cache': 'miss' }) });
  } catch (error) {
    return new Response(JSON.stringify({ error: String(error.message ?? error) }), { status: 502, headers: headers(request, { 'Cache-Control': 'no-store' }) });
  }
}

export default {
  fetch(request, env, ctx) {
    return handle(request, { cache: caches.default });
  },
};
