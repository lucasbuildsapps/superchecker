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
- 🟡 Side-by-side compare (API done, no UI yet)

## P2 Intelligence
- ✅ Natural-language query parsing (NL/EN, price, kcal, diets, retailers)
- ✅ Basket optimizer (single vs two-store split, trip cost)
- 🟡 AI assistant: Claude provider implemented with database tools; needs `ANTHROPIC_API_KEY` to activate and be tested live
- ⬜ Recipes and meal planning (assistant can do it with AI key; no recipe database yet)

## P3 Differentiation
- ✅ Barcode scanning (BarcodeDetector + ZXing fallback, manual entry)
- ✅ Community store maps, product locations, votes, walking route
- ⬜ Seed store branches from OpenStreetMap

## P4 Commercial readiness
- ⬜ Deployment (needs a hosting account)
- ⬜ Scheduled daily price refresh
- ⬜ Analytics (privacy-friendly), rate limiting, moderation
