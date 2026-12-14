# Project log

## 2026-12-14 (evening, Amsterdam time)
- Repo set up; brief saved as docs/PROJECT_INSTRUCTIONS.md.
- Research: retailer sites unreachable from the build environment; found Checkjebon open price data (MIT, daily, 10 chains with data) and Open Food Facts bulk export. Chose these as the first legitimate sources.
- Built ingestion (with price history from git), schema with provenance, conservative matching (brand + name + size; own brands never merged).
- Built API (search, products, alternatives, lists, optimizer, auth, stores/navigation, assistant) and the PWA.
- Tests: 31 API/library tests, 4 Playwright journeys in Chrome, all passing.
- Name chosen: **Mandje** (temporary, easy to change).
