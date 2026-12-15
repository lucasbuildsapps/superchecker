/**
 * Price changes from the price history (Checkjebon snapshots). A drop here is a change in the shelf price
 * the source saw; it is not necessarily a promotion, and the UI says so.
 */
import type { DB } from '../db/index.js';

const FOOD = ['ontbijt', 'kaas', 'zuivel', 'brood', 'groente', 'fruit', 'vlees', 'vis', 'vega', 'pasta', 'conserven', 'snoep', 'diepvries', 'koffie', 'alcohol', 'dranken', 'baby', 'huisdier', 'verzorging', 'huishouden'];

export function latestSnapshot(db: DB): string | null {
  return (db.prepare('SELECT MAX(observed_on) d FROM offer_prices').get() as { d: string | null }).d;
}

const BEFORE = `(SELECT price_cents FROM offer_prices h WHERE h.offer_id = o.id AND h.observed_on <= date(?, ?) ORDER BY h.observed_on DESC LIMIT 1)`;

/** Biggest relative price drops over the last `days` days, for grocery products (categorised). */
const dropCaches = new WeakMap<DB, Map<string, { at: number; value: ReturnType<typeof computeDrops> }>>();

/** Cached for 10 minutes per parameter set (the data changes once a day). */
export function priceDrops(db: DB, opts: { days?: number; limit?: number; retailers?: string[]; category?: string } = {}) {
  const key = JSON.stringify([opts.days, opts.limit, opts.retailers?.slice().sort(), opts.category]);
  let dropCache = dropCaches.get(db);
  if (!dropCache) { dropCache = new Map(); dropCaches.set(db, dropCache); }
  const hit = dropCache.get(key);
  if (hit && Date.now() - hit.at < 600_000) return hit.value;
  const value = computeDrops(db, opts);
  if (dropCache.size > 200) dropCache.clear();
  dropCache.set(key, { at: Date.now(), value });
  return value;
}

function computeDrops(db: DB, opts: { days?: number; limit?: number; retailers?: string[]; category?: string }) {
  const latest = latestSnapshot(db);
  if (!latest) return { since: null, as_of: null, items: [] };
  const days = Math.min(Math.max(opts.days ?? 7, 1), 21);
  const cats = opts.category ? [opts.category] : FOOD;
  const rIn = opts.retailers?.length ? `AND o.retailer_id IN (${opts.retailers.map(() => '?').join(',')})` : '';
  const rows = db.prepare(`SELECT * FROM (
      SELECT o.retailer_id, o.product_id, p.name, p.size_text, o.price_cents AS now_cents, ${BEFORE} AS before_cents,
        (SELECT MIN(h.observed_on) FROM offer_prices h WHERE h.offer_id = o.id AND h.observed_on > date(?, ?) AND h.price_cents = o.price_cents) AS changed_on
      FROM offers o JOIN products p ON p.id = o.product_id
      WHERE o.active = 1 AND p.category_id IN (${cats.map(() => '?').join(',')}) ${rIn})
    WHERE before_cents IS NOT NULL AND now_cents < before_cents
      AND now_cents >= before_cents * 0.3          -- >70% off is almost always a clearance or a data glitch
      AND before_cents - now_cents >= 10
    ORDER BY (before_cents - now_cents) * 1.0 / before_cents DESC, before_cents - now_cents DESC
    LIMIT ?`).all(latest, `-${days} day`, latest, `-${days} day`, ...cats, ...(opts.retailers ?? []), Math.min(opts.limit ?? 24, 60)) as
    { retailer_id: string; product_id: number; name: string; size_text: string | null; now_cents: number; before_cents: number; changed_on: string | null }[];
  return { since: shift(latest, -days), as_of: latest, items: rows.map((r) => ({ ...r, pct: Math.round((1 - r.now_cents / r.before_cents) * 100) })) };
}

/** Per product: current vs `days` ago at each retailer, only where the price changed. */
export function priceChanges(db: DB, productIds: number[], days = 7) {
  const latest = latestSnapshot(db);
  if (!latest || !productIds.length) return {};
  const rows = db.prepare(`SELECT o.product_id, o.retailer_id, o.price_cents AS now_cents, ${BEFORE} AS before_cents
    FROM offers o WHERE o.active = 1 AND o.product_id IN (${productIds.map(() => '?').join(',')})`).all(latest, `-${days} day`, ...productIds) as
    { product_id: number; retailer_id: string; now_cents: number; before_cents: number | null }[];
  const out: Record<number, { retailer_id: string; now_cents: number; before_cents: number }[]> = {};
  for (const r of rows) if (r.before_cents != null && r.before_cents !== r.now_cents) (out[r.product_id] ??= []).push(r as never);
  return out;
}

function shift(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
