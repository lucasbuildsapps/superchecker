# Project log

## 2026-12-14 (evening, Amsterdam time)
- Repo set up; brief saved as docs/PROJECT_INSTRUCTIONS.md.
- Research: retailer sites unreachable from the build environment; found Checkjebon open price data (MIT, daily, 10 chains with data) and Open Food Facts bulk export. Chose these as the first legitimate sources.
- Built ingestion (with price history from git), schema with provenance, conservative matching (brand + name + size; own brands never merged).
- Built API (search, products, alternatives, lists, optimizer, auth, stores/navigation, assistant) and the PWA.
- Tests: 31 API/library tests, 4 Playwright journeys in Chrome, all passing.
- Name chosen: **Mandje** (temporary, easy to change).

## 2026-12-14, late evening
- Categories: 20 shopping categories, assigned per product from Open Food Facts tags, then the brand's dominant OFF category, then name rules (~56% of products categorised; labelled as automatic in the UI). Used as a search filter (`category=`), a ranking boost for one-word category queries, and as browse chips on the home page. Older databases are migrated and categorised on boot.
- Laptop deployment diagnosed: server fine, Windows network profile "Public" + node.exe block rules stop LAN access. Fix given to Lucas (Private profile + firewall rule for 8787).

## 2026-12-15, night
- Recipes (user-written) with cost per supermarket; pack-size-aware product matching.
- 5,065 store branches from Overture Maps Places; "near me" sorting; optimizer limited to chains within 3 km.
- "Cheaper now" price drops and price changes on favourites from the real price history.
- Local assistant intents: cheapest, alternatives, make-a-list.
- Review fixes: security headers + CSP, no query strings in logs (search terms, positions), X-Forwarded-For only trusted with TRUST_PROXY=1 (rate limit couldn't be bypassed by spoofing), secure cookie by request protocol (HTTP on a home network keeps working, HTTPS gets Secure).
- Found by a from-scratch install test: on a fresh database the OFF name-match index was never created (it only existed in the upgrade path), so linking products ran for 15+ minutes. Indexes are now always ensured; a fresh full ingest takes ~10 min (mostly downloads), the build step ~15 s. Regression test added.
