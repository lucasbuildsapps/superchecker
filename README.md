# Mandje

Mandje ("little basket") is a mobile-first web app (PWA) for grocery shopping in the Netherlands, in Dutch and English.

- **Search** real supermarket products, also in plain language ("high-protein yoghurt under €2", "lactosevrije melk bij Jumbo").
- **Compare prices** of the same product across supermarkets. Every price shows its source and the date it was observed.
- **Alternatives**: own-brand equivalents, cheaper per kg/l, better Nutri-Score, less sugar/salt, more protein, each with the reason.
- **Product facts**: ingredients, allergens and nutrition from Open Food Facts, with how the record was matched.
- **Shopping lists** with a **basket optimizer**: cheapest single store vs. splitting across two stores, including whether the saving is worth an extra trip.
- **Barcode scanning** with the phone camera (or typing the code).
- **Store navigation**: community-built store maps, product locations with confirmations/disputes, and an optimized walking route for your list.
- **Assistant**: works without AI (database search). With an Anthropic API key, it plans meals and builds lists using only real products and prices.
- **Accounts**: works anonymously; registering keeps your lists and lets you log in on other devices.

## Data (honest summary)

| What | Source | Freshness |
|---|---|---|
| Prices for AH, Jumbo, Lidl\*, PLUS, Dirk, Hoogvliet, SPAR, Vomar\*\*, DekaMarkt, Poiesz | [Checkjebon open price data](https://github.com/supermarkt/checkjebon) (MIT), online shelf prices | Daily snapshots; 3 weeks of history imported |
| Ingredients, allergens, nutrition, photos, barcodes | [Open Food Facts](https://world.openfoodfacts.org) (ODbL) | Monthly dump |
| In-store locations, store maps | Users of Mandje (community) | Live |

\* Lidl via boodschaapje.nl. \*\* Vomar publishes a small part of its range online.
No price data yet for Aldi, Picnic and Ekoplaza. Promotions and loyalty-card prices are not in the source. See [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

## Run it locally

Requirements: Node.js 22+, git, about 2 GB free disk for the one-time data import.

```bash
npm install
npm run ingest      # downloads Open Food Facts (≈1.5 GB stream, keeps ~115k Dutch products) and Checkjebon prices; ~5–15 min first time
npm run build       # builds the web app
npm start           # http://localhost:8787
```

For development with hot reload: `npm run dev -w apps/api` and `npm run dev -w apps/web` (http://localhost:5173).

Re-run `npm run ingest -- --skip-off` daily to refresh prices (fast); run the full ingest monthly for Open Food Facts.

## Tests

```bash
npm run typecheck
npm test            # API + library tests (vitest, fixture database)
npm run e2e         # browser journeys (Playwright, Chrome) against a copy of your local database
```

## Configuration

See [.env.example](.env.example). Only `ANTHROPIC_API_KEY` unlocks extra functionality (the AI assistant). Never commit real keys.

## Docs

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): stack, decisions, schema, API
- [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md): per-retailer research, licences, limitations
- [docs/TASKS.md](docs/TASKS.md): backlog and status
- [docs/PROJECT_LOG.md](docs/PROJECT_LOG.md): what happened when
- [docs/PROJECT_INSTRUCTIONS.md](docs/PROJECT_INSTRUCTIONS.md): the original brief
