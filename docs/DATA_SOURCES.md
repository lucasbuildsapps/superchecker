# Data sources and limitations

Researched 14 December 2026.

## What we use

### Checkjebon open price data (prices)
- https://github.com/supermarkt/checkjebon, MIT licence; the README explicitly invites reuse of the price data.
- Daily snapshot (`data/supermarkets.json`) of shelf prices from supermarket websites. Fields: name, retailer product link/id, price, pack size. **No EAN, no promotions, no loyalty prices, no availability per branch.**
- We read the git history to timestamp each price with the day the source observed it and to build price history.
- Coverage on 12 Dec 2026: AH 16,173 · Lidl 23,725 (via boodschaapje.nl, third party) · PLUS 16,129 · Jumbo 15,443 · DekaMarkt 10,728 · SPAR 7,836 · Dirk 7,438 · Hoogvliet 7,410 · Poiesz 1,729 · Vomar 887 (only part of the range is online). Aldi and Ekoplaza are listed but empty.
- Shown in the app as "online shelf price via open data, seen on <date>" (`verification = third_party`).

### Open Food Facts (product facts)
- https://world.openfoodfacts.org, database under ODbL, images CC BY-SA. Attribution is shown on every product page.
- We stream the official CSV export and keep products sold in the Netherlands (~115k).
- Linked to priced products by brand + name + pack size (exact or word-order-insensitive), or by brand + name only (shown as "pack size may differ"). ~21k of ~95k priced products have a link.

## Per retailer

| Retailer | Prices today | Notes / next step |
|---|---|---|
| Albert Heijn | ✅ via Checkjebon | AH has no public API. Bonus (promo) data would need an agreement. |
| Jumbo | ✅ via Checkjebon | No public API. |
| Lidl | ✅ via boodschaapje.nl (third party) | Lidl NL has no online assortment; weekly folder only. |
| Aldi | ❌ | Aldi NL publishes few prices online. Candidate: partnership or community receipts. |
| PLUS | ✅ | |
| Dirk | ✅ | |
| Vomar | ⚠️ partial (887) | Most of the range isn't online. |
| Picnic | ❌ | App-only, requires account; no open feed. Do not scrape authenticated APIs. |
| SPAR | ✅ | Prices can vary per franchise store. |
| Hoogvliet | ✅ | |
| Ekoplaza | ❌ | Has a web shop; not indexed by Checkjebon yet. Candidate for a respectful, robots-compliant indexer or a data agreement. |

We do not scrape retailer websites directly from this project; the cloud build environment cannot reach them either. Any future direct integration should respect each site's terms and robots.txt, or (better) go through an agreement.

## Promotions and loyalty prices
Not available from any open source we found. Options: (1) data partnerships, (2) parsing public weekly folders where terms allow, (3) community-reported promotions with clear labelling. Until then the UI says promotions are not included.

## In-store navigation
No Dutch retailer publishes per-branch floor plans or product locations openly (AH's app has an aisle feature for some stores, but no public API). Mandje therefore uses community data:
- Users add a branch (labelled "added by users, not verified"), draw zones on a grid, and report where a product is.
- Each location has confirmations/disputes; confidence is shown; disputed locations drop out of routes.
- Nothing is estimated or invented. Unknown locations are shown as unknown.
- Next: seed branch lists from OpenStreetMap (ODbL), retailer partnerships for planograms.

## Overture Maps Places — supermarket branches
- What: 5,065 Dutch supermarket branches (name, address, postcode, position) for AH, Jumbo, Aldi, SPAR, PLUS, Lidl, Dirk, DekaMarkt, Ekoplaza, Vomar, Poiesz and Hoogvliet.
- Licence: CDLA-Permissive-2.0 (attribution shown in the app as "address: Overture Maps").
- How: `scripts/overture_stores.py <release>` reads only the Netherlands row groups of the public Places GeoParquet on S3 (anonymous) and writes `apps/api/src/ingest/data/stores_nl.json`; `npm run ingest` (and the server on first boot) loads it. Release used: 2026-11-18.0.
- Labelled `third_party`: listings can be outdated. Floor plans and product locations remain community-only; branches the community mapped are never deleted by a refresh.
