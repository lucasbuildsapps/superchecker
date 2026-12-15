# Mandje: handover (morning of 15 December 2026)

## What was built
Mandje is a mobile-first web app (PWA, Dutch and English) for comparing Dutch supermarket products and prices.
- **API**: Fastify + SQLite (FTS5) in `apps/api`. **Web**: React + Vite in `apps/web`. One Node process serves both.
- **Data pipeline**: imports open price data and Open Food Facts, merges products conservatively across supermarkets, links nutrition data, assigns categories and refreshes prices every day.

## What actually works (verified in tests and in the browser)
- Search across about 95,000 real products, with autocomplete and natural-language filters ("vegan yoghurt under €2", "less than 400 kcal", "melk bij AH").
- Browsing by category (20 categories, assigned automatically and labelled that way).
- Product page: prices per supermarket with dates, unit prices, 3–4 weeks of price history, nutrition, ingredients, allergens and Nutri-Score (if linked to Open Food Facts), with the source and match confidence shown.
- **"Cheaper now"** on the home page: real shelf-price drops of the past week (from the price history, labelled "not necessarily a promotion"), and price changes shown on your favourites.
- Alternatives with a reason (own brand, cheaper per kg/l, better Nutri-Score, less sugar...), plus a side-by-side compare.
- Shopping lists: several lists, quantities, ticking items off, free-text items. The **optimizer** finds the cheapest single store or a two-store split, optionally with similar products (clearly labelled). One tap limits it to the chains that have a branch within 3 km of you.
- Ticking items off works **offline** in the shop; changes are sent when you're back online.
- Accounts: works anonymously straight away, and you can register later. Lists and favourites move with you.
- **Recipes**: write your own recipe (one ingredient per line). Mandje finds the best matching product at each supermarket, counts whole packs ("500 g gehakt" = 2 × 300 g) and shows the cost per store and per person, labelled as an estimate. One tap puts everything on a list, and you can tick several recipes to make a **week menu** on one list (duplicates merged).
- Barcode scan (camera or typing the code).
- **5,065 real supermarket branches** (Overture Maps open data, labelled as third-party): find the nearest one with "Near me" or by town/postcode, and set it as your store.
- Store maps: pick a branch, draw departments, report where a product is (community data with votes), and get a walking route. **No maps were made up**: everything there is entered by users.
- The assistant works without a key in "local" mode: product questions, "where is … cheapest", "alternatives to …" and "make a list with milk, bread and eggs" (it builds the list for you). With an `ANTHROPIC_API_KEY` it uses Claude with database tools (not tested live yet).

## Supermarkets and data sources
| Supermarket | Prices | Source |
|---|---|---|
| Albert Heijn, Jumbo, Lidl, PLUS, Dirk, Vomar (partial), Hoogvliet, SPAR, DekaMarkt, Poiesz | yes | Checkjebon open dataset (MIT, daily) |
| Aldi, Picnic, Ekoplaza | no | not in an open source; shown as "no data" |

Store branches come from Overture Maps Places (CDLA-Permissive-2.0). Product information comes from Open Food Facts (ODbL, about 115,000 Dutch products, 21,000+ linked to price products). **Promotions are not included**: there is no open source for them. Prices are third-party data and labelled that way, never "verified".

## What isn't finished
- Phone access to the laptop: a firewall (most likely McAfee) is blocking it. The fix is in the thread.
- Promotions/bonus prices, Aldi/Picnic/Ekoplaza.
- Floor plans and product locations start empty (community input needed). Branch addresses come from open data and can be out of date.
- The AI assistant with Claude hasn't been tested live (needs a key). Recipes are your own; there's no built-in recipe collection yet.
- The Docker/Fly deployment is ready but couldn't be tested here.
- Categories are about 75–80% correct. Single-word searches are good but not perfect.

## How to run it
```
npm install
npm run ingest      # first time ~10 min (downloads Open Food Facts), after that prices in <1 min
npm run build
npm start           # http://localhost:8787
```
On the laptop: `C:\Users\lucas\supermarkt\superchecker`, start with `start-mandje.cmd`; LAN address http://192.168.68.107:8787. Prices refresh automatically every day at 08:30.

## Credentials
None required. Optional: `ANTHROPIC_API_KEY` (AI assistant), `FLY_API_TOKEN` (cloud deploy). Set them only as environment variables, never in code or chat.

## Deployment status
See docs/HOME_SERVER.md to move it to the home server (Docker compose file included, one command).
Running on Lucas's laptop (only while it's on). The next step is the home server (Docker) or Fly.io.

## Tests
- 43 unit/API tests (vitest) pass, and so does the typecheck.
- 12 Playwright end-to-end journeys pass: search → product → compare → alternatives → list → optimize; language switch; barcode; store map + route; compare; categories; recipe → cost → list; stores near me; price drops on the home page; optimizer near me; ticking off items offline; week menu.

## Next 10 priorities
1. Fix phone access (McAfee) and move to the home server so it's always on.
2. Find an open/legitimate source for promotions and add it, clearly labelled.
3. Seed the first floor plans for a few branches (with Lucas's own store first) and invite people to fill in product locations.
4. Better ranking for single-word searches, using click data.
5. Turn on the AI assistant with a key and test it on real questions.
6. An open-licensed recipe collection to start from, and meal suggestions based on what's cheap this week.
7. Push notifications for favourites that get cheaper (price changes are already shown in the app).
8. Rate limiting, moderation of community store data, backups.
9. Privacy-friendly analytics and a privacy statement (GDPR).
10. Brand and domain choice, plus app-store packaging (TWA/Capacitor).

## Commercial opportunities
Optional premium (household lists, price alerts, meal plans), affiliate links to Picnic/delivery services where allowed, anonymised price-trend insights for researchers/media, and partnerships with supermarkets for verified store maps. Advertising never inside the price comparison itself, so users can trust it.
