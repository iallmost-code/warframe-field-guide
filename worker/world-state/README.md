# Live world-state Worker

Browsers are not allowed to read Warframe's own world-state feed (`https://api.warframe.com/cdn/worldState.php`), and
WarframeStat.us sometimes stops updating for hours. This small Cloudflare Worker fetches Warframe's feed, turns its
internal ids into names, and serves the result with the permission header the World page needs. Responses are cached for
30 seconds. If the Worker is missing or failing, the World page falls back to WarframeStat.us and the bundled snapshot.

## Files

- `translate.mjs` turns the raw feed into the shape the page reads (fissures, invasions, alerts, sortie, Archon Hunt, Baro).
- `handler.mjs` is the Worker: it fetches the feed and the name tables, translates, caches, and adds CORS headers.
- `worker.mjs` is both files joined into one, ready to paste. Rebuild it with `node scripts/build-worker.mjs`; a test fails if it is out of date.

## Deploy (no tools needed)

1. In the Cloudflare dashboard open **Workers & Pages**, choose **Create**, then **Create Worker**, name it `warframe-world-state` and deploy the sample.
2. Choose **Edit code**, delete the sample, paste the whole of `worker.mjs`, and choose **Deploy**.
3. Open `https://<your-worker>.workers.dev/world` in a browser. You should see JSON beginning `{"source":"api.warframe.com",...`.
4. Put that address in `public/world-source.mjs` as `worldProxy` (for example `https://warframe-world-state.<account>.workers.dev/world`).

Only `https://iallmost-code.github.io` (and localhost on port 4173) is allowed to read the Worker from a browser. To allow another
address, add it to `allowedOrigins` in `handler.mjs` and rebuild.

If step 3 shows `{"error":"Warframe returned 403"}`, Warframe's content network is refusing Cloudflare's addresses. The page keeps
working from its other sources, but the live feed cannot come through this Worker.
