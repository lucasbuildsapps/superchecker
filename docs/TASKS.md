# Task tracker

Legend: ✅ done & tested · 🟡 partly · ⬜ todo

## P0 Foundation
- ✅ Monorepo (API + web), TypeScript, CI workflow
- ✅ SQLite schema with provenance (source, method, timestamps, verification)
- ✅ Ingestion: Checkjebon prices + 3 weeks history, Open Food Facts NL subset
- ✅ Product clustering across retailers (conservative), OFF linking with confidence
- ✅ Search (FTS5) with ranking, autocomplete
- ✅ Responsive mobile-first UI, PWA manifest + service worker

## P1 Core value
- ✅ Price comparison per retailer with dates, unit prices
- ✅ Product details: nutrition, ingredients, allergens, Nutri-Score
- ✅ Alternatives with data-backed reasons
- ✅ Shopping lists (multiple, quantities, check-off, free text auto-linking)
- ✅ Accounts (anonymous → registered, login merge), favourites, preferred retailers
- ✅ Side-by-side compare page
- ✅ Categories (browse, filter, search boost; automatic, labelled as such)

- ✅ Price drops this week (home) and price changes on favourites, from real price history

## P2 Intelligence
- ✅ Natural-language query parsing (NL/EN, price, kcal, diets, retailers)
- ✅ Basket optimizer (single vs two-store split, trip cost, optional labelled equivalents)
- 🟡 AI assistant: Claude provider implemented with database tools; needs `ANTHROPIC_API_KEY` to activate and be tested live
- ✅ Recipes: user-written, ingredient cost per supermarket (pack-size aware, labelled estimate), add to list
- ✅ Week menu: several recipes on one list, products merged
- ⬜ Open recipe collection; meal suggestions from this week's price drops

## P3 Differentiation
- ✅ Barcode scanning (BarcodeDetector + ZXing fallback, manual entry)
- ✅ Community store maps, product locations, votes, walking route
- ✅ 5,065 real store branches from Overture Maps (open data), 'near me' sorting, postcode search

## P4 Commercial readiness
- 🟡 Deployment: runs on Lucas's laptop (LAN); Dockerfile + Fly config ready but unverified
- ✅ Scheduled daily price refresh (08:30 Amsterdam, in-process)
- ✅ Rate limiting (per IP; stricter on login and assistant)
- ⬜ Analytics (privacy-friendly), moderation
