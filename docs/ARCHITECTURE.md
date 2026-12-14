# Architecture

## Overview

```
apps/web  (React + Vite PWA)  ──HTTP/JSON──>  apps/api (Fastify, TypeScript)  ──>  SQLite (better-sqlite3, FTS5)
                                                    ▲
                     ingestion (apps/api/src/ingest): Checkjebon git history + Open Food Facts dump
```

One deployable Node process serves both the API (`/api/*`) and the built web app. A native iOS/Android app can use the same JSON API later; nothing in the API is web-specific except the session cookie (a bearer-token variant is a small addition).

## Key decisions

| Decision | Why | Revisit when |
|---|---|---|
| **TypeScript everywhere** | One language for API, ingestion and UI; shared mental model; strong typing for data contracts. | – |
| **Fastify** API | Fast, small, good validation story (we use zod). | – |
| **SQLite + FTS5** | Zero-ops, a single file, sub-10 ms full-text search over ~95k products, trivial backups. Fits one server easily. | Multiple app servers or heavy concurrent writes → move to Postgres (schema is plain SQL; FTS → `tsvector` or Meilisearch). |
| **React + Vite, no UI framework** | Small bundle, fast on phones; a hand-made design system avoids the generic dashboard look. | – |
| **Server-side anonymous users** | Lists work without sign-up but live on the server, so registering later keeps them and they sync across devices. | – |
| **Deterministic query understanding first, LLM second** | Most "smart" searches (price limits, diets, retailers, EN→NL words) are parsed by rules at zero cost. The LLM is only used in the assistant, and only through tools that query our database. | – |
| **Provider-neutral assistant interface** | `AssistantProvider` with `LocalProvider` (free) and `ClaudeProvider`; other vendors can be added without touching the UI. | – |
| **Conservative product matching** | Cross-store identity only for known brand + same normalized name + same pack size. Own brands never merge across retailers. Wrong matches would make price comparison misleading. | Retailer EANs become available → match on EAN. |

## Data model (main tables)

- `data_sources`: every external source with licence, collection method, data date.
- `retailers`: coverage status per chain (`prices` / `no_data`) and notes.
- `offers`: one row per retailer listing: price, pack size, unit price, `source_id`, `verification` (`third_party` today), `observed_at`.
- `offer_prices`: price history (only changes are stored).
- `products`: a cluster of offers we believe are the same item (`identity_key`), aggregates, and the linked Open Food Facts record with `off_match_method` + confidence.
- `off_products`: Dutch products from Open Food Facts.
- `users`, `sessions` (hashed tokens), `lists`, `list_items`, `favourites`.
- `stores`, `store_zones` (grid map), `product_locations` (+ `location_votes`): community navigation data with verification and confidence.

See `apps/api/src/db/schema.sql`.

## API (all JSON)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/meta` | retailers, sources, assistant mode |
| GET | `/api/search?q&retailers&sort&limit&offset` | search with parsed intent |
| GET | `/api/suggest?q` | autocomplete |
| GET | `/api/products/:id` | offers, facts, history |
| GET | `/api/products/:id/alternatives` | alternatives with reasons |
| GET | `/api/compare?ids=1,2,3` | side by side |
| GET | `/api/barcode/:ean` | Open Food Facts record + linked products |
| GET/PATCH | `/api/me` | current (possibly anonymous) user, prefs |
| POST | `/api/auth/register`, `/login`, `/logout` | accounts (scrypt, httpOnly cookie) |
| GET/PUT/DELETE | `/api/favourites[/:productId]` | favourites |
| CRUD | `/api/lists`, `/api/lists/:id/items` | lists |
| GET | `/api/lists/:id/optimize?retailers&extra_trip_cents` | basket optimizer |
| GET/POST | `/api/stores`, `/api/stores/:id`, `/zones`, `/locations`, `/route?list=` | navigation |
| POST | `/api/locations/:id/vote` | confirm/dispute |
| POST | `/api/assistant` | assistant (rate-limited per user per day when AI is on) |

## Security notes

- Passwords: scrypt with per-user salt; session tokens are random 256-bit, stored as SHA-256 hashes; cookie is `httpOnly`, `SameSite=Lax`, `Secure` in production.
- Every input validated with zod; SQL is parameterized; FTS queries are built from sanitized tokens.
- List access is checked per user; store contributions are attributed to users.
- No secrets in the repo; `.env` is git-ignored.
- To do before public launch: rate limiting on all write endpoints, CSRF token for cookie-auth writes from other origins (SameSite=Lax already blocks most), moderation tools for community data, GDPR export/delete endpoints.
