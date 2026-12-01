# World-state Worker

A small Cloudflare Worker (free tier) that gives the field guide a live world state.

Warframe publishes its raw world state at <https://api.warframe.com/cdn/worldState.php>. It is fresh to within a minute, but it sends no CORS header, so a browser cannot read it from the site. This Worker fetches it, translates Warframe's internal ids into names, caches the result for 45 seconds, and returns JSON in the WarframeStat.us shape that `public/live.mjs` already reads. It adds `Access-Control-Allow-Origin` for `https://iallmost-code.github.io` and for `localhost` / `127.0.0.1` during development.

- `GET /` or `GET /world` returns the world state. `timestamp` is the feed's own time.
- `src/translate.mjs` is pure (no network), and the tests in `tests/world-worker.test.mjs` run it against captured feed data.
- `src/tables.json` holds the id-to-name tables. Rebuild with `node worker/world-state/scripts/build-tables.mjs`. It downloads only plain JSON tables from [WFCD/warframe-worldstate-data](https://github.com/WFCD/warframe-worldstate-data) and runs no third-party code.
- No secrets are used or stored.

## What comes from the feed and what is computed

Fissures, Void Storms, invasions, the sortie, the Archon Hunt, alerts, Baro and Nightwave come straight from the feed. Cetus and Cambion Drift use the Cetus bounty reset in the feed (floored to the minute, because the reset runs a few seconds after the cycle boundary). The Zariman, Orb Vallis, Earth and Duviri cycles and the Steel Path reward are not in the feed, so they are worked out from a fixed anchor taken from observed boundaries and the cycle lengths on the wiki. The Zariman cycle also takes its boundary from the feed.

## Deploy

```bash
cd worker/world-state
npx wrangler login
npx wrangler deploy
```

Then set `workerSource` in `public/live.mjs` to the printed `https://warframe-world-state.<account>.workers.dev` address.
