# Warframe Field Guide

An unofficial, free Warframe fan guide with a searchable Codex, official PC drop tables, progression and farming guides, a Prime Vault browser, the live PC world state, Prime set price observations, a build calculator, and local Mastery tracking.

## Run locally

Use Node.js 24 or later and run `node scripts/serve.mjs`. Open the printed local address. The site has no runtime package dependencies.

Use the Offline database page to store the catalog, guides, drop tables and price snapshot. Saves are browser-local and are scoped to the site address. Use the player tools' JSON exports to move progress to another browser or the hosted version.

## Update and publish

- Run `node --test` to check the application logic and data contracts.
- Run `node scripts/market.mjs` for a new PC crossplay Prime set snapshot. It respects the market API request limit and records asks and bids separately. GitHub Pages refreshes the snapshot on its scheduled workflow, using the preceding deployed snapshot to preserve history.
- Run `node scripts/build-data.mjs` to refresh the catalog and drop tables, then `node scripts/build-resource-routes.mjs` to rebuild the how-to-get routes for resources without a hand-written route. Review the resulting snapshot date, counts and warnings before publishing a refresh.
- Routes the official data cannot describe (event items, vendor purchases, plants and similar) are written by hand in `scripts/resource-notes.json`. Add an entry there for any resource the tests report as too thin.
- Guide text carries the information itself. Source links are kept in a collapsed Sources tab on each guide, route and item page.
- The deploy workflow refreshes the catalog first and runs the tests. If the refreshed data fails them, it deploys the committed data instead.
- GitHub Pages uses the included workflow. Set the Pages source to GitHub Actions in repository settings. It publishes `public/` without a build step.

## Sources

Digital Extremes owns the Warframe name and imagery. Each section image is attributed in [the artwork manifest](public/assets/visuals/sources.json). Catalog artwork is attributed in entries to the [WFCD Warframe Items archive](https://github.com/WFCD/warframe-items). The app uses [Digital Extremes' published PC drop tables](https://www.warframe.com/droptables), the [WarframeStat.us API](https://docs.warframestat.us/) and the [Warframe.market public API](https://docs.warframe.market/docs/api/overview/).

Theme palettes reference the original in-game Dark Lotus, Vitruvian, and Pom-2 previews. The selector uses the three original [in-game theme icons archived by the Warframe Wiki](https://wiki.warframe.com/w/Settings/Interface/Backgrounds_and_Themes).
