/**
 * Store navigation. No Dutch retailer publishes per-branch product locations or floor
 * plans openly, so everything here is community-contributed and labelled as such.
 * Nothing is invented: a product without a contributed location is "unknown".
 */
import { randomUUID } from 'node:crypto';
import type { DB } from '../db/index.js';
import { nowIso } from '../db/index.js';

export const GRID_W = 24;
export const GRID_H = 16;

/**
 * Branches, filtered by chain and/or text (name, street, city, postcode), sorted by distance when a position
 * is given, otherwise community-mapped branches first.
 */
export function listStores(db: DB, opts: { retailer?: string; q?: string; lat?: number; lon?: number; limit?: number }) {
  const where: string[] = []; const params: unknown[] = [];
  if (opts.retailer) { where.push('s.retailer_id = ?'); params.push(opts.retailer); }
  if (opts.q) {
    const q = `%${opts.q.toLowerCase().trim()}%`;
    const pc = `%${opts.q.toLowerCase().replace(/\s+/g, '')}%`;
    where.push("(lower(s.name) LIKE ? OR lower(s.city) LIKE ? OR lower(s.street) LIKE ? OR replace(lower(s.postcode), ' ', '') LIKE ?)");
    params.push(q, q, q, pc);
  }
  const near = opts.lat != null && opts.lon != null;
  if (near) where.push('s.lat IS NOT NULL');
  // equirectangular distance in km: accurate enough for "nearest supermarket" within the Netherlands
  const dist = near ? `(111.32 * sqrt(((s.lat - ?) * (s.lat - ?)) + ((s.lon - ?) * cos(radians(?))) * ((s.lon - ?) * cos(radians(?)))))` : 'NULL';
  const distParams = near ? [opts.lat, opts.lat, opts.lon, opts.lat, opts.lon, opts.lat] : [];
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  return db.prepare(`SELECT s.*, r.name AS retailer_name, ${dist} AS distance_km,
      (SELECT COUNT(*) FROM store_zones z WHERE z.store_id = s.id) AS zone_count,
      (SELECT COUNT(*) FROM product_locations l WHERE l.store_id = s.id) AS location_count
    FROM stores s JOIN retailers r ON r.id = s.retailer_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${near ? 'distance_km' : 'zone_count + location_count DESC, s.city, s.name'} LIMIT ?`).all(...distParams, ...params, limit);
}

export function createStore(db: DB, userId: string, s: { retailer_id: string; name: string; street?: string; city: string; postcode?: string }) {
  if (!db.prepare('SELECT 1 FROM retailers WHERE id = ?').get(s.retailer_id)) throw new Error('unknown_retailer');
  const id = randomUUID();
  db.prepare(`INSERT INTO stores (id, retailer_id, name, street, city, postcode, source, verification, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'community', 'unverified', ?, ?)`).run(id, s.retailer_id, s.name.slice(0, 100), s.street?.slice(0, 120) ?? null,
    s.city.slice(0, 80), s.postcode?.slice(0, 10) ?? null, userId, nowIso());
  return getStore(db, id);
}

export function getStore(db: DB, id: string) {
  const store = db.prepare('SELECT s.*, r.name AS retailer_name FROM stores s JOIN retailers r ON r.id = s.retailer_id WHERE s.id = ?').get(id);
  if (!store) return null;
  const zones = db.prepare('SELECT * FROM store_zones WHERE store_id = ? ORDER BY label').all(id);
  return { store, zones, grid: { w: GRID_W, h: GRID_H } };
}

export function addZone(db: DB, userId: string, storeId: string, z: { label: string; kind: string; x: number; y: number; w: number; h: number }) {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));
  const x = clamp(z.x, 0, GRID_W - 1), y = clamp(z.y, 0, GRID_H - 1);
  const w = clamp(z.w, 1, GRID_W - x), h = clamp(z.h, 1, GRID_H - y);
  const id = randomUUID();
  db.prepare('INSERT INTO store_zones (id, store_id, label, kind, x, y, w, h, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(id, storeId, z.label.slice(0, 40), ['aisle', 'department', 'entrance', 'checkout'].includes(z.kind) ? z.kind : 'aisle', x, y, w, h, userId, nowIso());
  return id;
}

export function deleteZone(db: DB, storeId: string, zoneId: string) {
  db.prepare('DELETE FROM store_zones WHERE id = ? AND store_id = ?').run(zoneId, storeId);
}

export function productLocations(db: DB, storeId: string, productIds: number[]) {
  if (!productIds.length) return [];
  return db.prepare(`SELECT l.*, z.label AS zone_label, z.x, z.y, z.w, z.h,
      CASE WHEN l.confirmations - l.disputes >= 3 THEN 'high' WHEN l.confirmations - l.disputes >= 1 THEN 'medium' ELSE 'low' END AS confidence
    FROM product_locations l LEFT JOIN store_zones z ON z.id = l.zone_id
    WHERE l.store_id = ? AND l.product_id IN (${productIds.map(() => '?').join(',')}) AND l.confirmations > l.disputes
    ORDER BY l.product_id, (l.confirmations - l.disputes) DESC`).all(storeId, ...productIds);
}

export function addLocation(db: DB, userId: string, storeId: string, loc: { product_id: number; zone_id?: string | null; aisle?: string; shelf?: string; note?: string }) {
  if (loc.zone_id && !db.prepare('SELECT 1 FROM store_zones WHERE id = ? AND store_id = ?').get(loc.zone_id, storeId)) throw new Error('unknown_zone');
  if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(loc.product_id)) throw new Error('product_not_found');
  // Same product + same zone/aisle already reported → count as a confirmation instead of a duplicate.
  const existing = db.prepare(`SELECT id FROM product_locations WHERE store_id = ? AND product_id = ? AND COALESCE(zone_id,'') = COALESCE(?, '') AND COALESCE(aisle,'') = COALESCE(?, '')`)
    .get(storeId, loc.product_id, loc.zone_id ?? null, loc.aisle ?? null) as { id: string } | undefined;
  if (existing) { vote(db, userId, existing.id, 1); return existing.id; }
  const id = randomUUID(); const now = nowIso();
  db.prepare(`INSERT INTO product_locations (id, store_id, product_id, zone_id, aisle, shelf, note, verification, confirmations, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'community', 1, ?, ?, ?)`).run(id, storeId, loc.product_id, loc.zone_id ?? null, loc.aisle?.slice(0, 20) ?? null,
    loc.shelf?.slice(0, 40) ?? null, loc.note?.slice(0, 200) ?? null, userId, now, now);
  db.prepare('INSERT OR REPLACE INTO location_votes (location_id, user_id, vote, created_at) VALUES (?, ?, 1, ?)').run(id, userId, now);
  return id;
}

export function vote(db: DB, userId: string, locationId: string, v: 1 | -1) {
  db.transaction(() => {
    db.prepare('INSERT OR REPLACE INTO location_votes (location_id, user_id, vote, created_at) VALUES (?, ?, ?, ?)').run(locationId, userId, v, nowIso());
    db.prepare(`UPDATE product_locations SET
        confirmations = (SELECT COUNT(*) FROM location_votes WHERE location_id = ? AND vote = 1),
        disputes = (SELECT COUNT(*) FROM location_votes WHERE location_id = ? AND vote = -1), updated_at = ?
      WHERE id = ?`).run(locationId, locationId, nowIso(), locationId);
  })();
}

type Pt = { x: number; y: number };
const centre = (z: { x: number; y: number; w: number; h: number }): Pt => ({ x: z.x + z.w / 2, y: z.y + z.h / 2 });
const dist = (a: Pt, b: Pt) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * Walking route for a shopping list: nearest-neighbour from the entrance, improved with 2-opt,
 * ending at the checkout. Manhattan distance approximates walking along aisles.
 */
export function planRoute(db: DB, storeId: string, items: { item_id: string; product_id: number; name: string | null }[]) {
  const data = getStore(db, storeId);
  if (!data) return null;
  const zones = data.zones as { id: string; label: string; kind: string; x: number; y: number; w: number; h: number }[];
  const entrance = zones.find((z) => z.kind === 'entrance');
  const checkout = zones.find((z) => z.kind === 'checkout');
  const locs = productLocations(db, storeId, items.map((i) => i.product_id)) as { product_id: number; zone_id: string | null; aisle: string | null; shelf: string | null; confidence: string; zone_label: string | null }[];
  const best = new Map<number, (typeof locs)[number]>();
  for (const l of locs) if (!best.has(l.product_id)) best.set(l.product_id, l);

  // Group stops by zone
  const stopsByZone = new Map<string, { zone: (typeof zones)[number]; items: unknown[] }>();
  const unknown: unknown[] = []; const aisleOnly: unknown[] = [];
  for (const i of items) {
    const l = best.get(i.product_id);
    if (!l) { unknown.push(i); continue; }
    const z = zones.find((zz) => zz.id === l.zone_id);
    if (!z) { aisleOnly.push({ ...i, aisle: l.aisle, shelf: l.shelf, confidence: l.confidence }); continue; }
    if (!stopsByZone.has(z.id)) stopsByZone.set(z.id, { zone: z, items: [] });
    stopsByZone.get(z.id)!.items.push({ ...i, aisle: l.aisle, shelf: l.shelf, confidence: l.confidence });
  }
  const stops = Array.from(stopsByZone.values());
  const start: Pt = entrance ? centre(entrance) : { x: 0, y: GRID_H - 1 };
  const end: Pt | null = checkout ? centre(checkout) : null;

  // nearest neighbour
  const order: typeof stops = []; const left = [...stops]; let cur = start;
  while (left.length) {
    let bi = 0;
    for (let k = 1; k < left.length; k++) if (dist(cur, centre(left[k].zone)) < dist(cur, centre(left[bi].zone))) bi = k;
    const [s] = left.splice(bi, 1); order.push(s); cur = centre(s.zone);
  }
  // 2-opt
  const pathLen = (o: typeof stops) => {
    let d = 0, c = start;
    for (const s of o) { d += dist(c, centre(s.zone)); c = centre(s.zone); }
    if (end) d += dist(c, end);
    return d;
  };
  let improved = true;
  while (improved && order.length > 3) {
    improved = false;
    for (let a = 0; a < order.length - 1; a++) for (let b = a + 1; b < order.length; b++) {
      const cand = [...order.slice(0, a), ...order.slice(a, b + 1).reverse(), ...order.slice(b + 1)];
      if (pathLen(cand) < pathLen(order) - 1e-9) { order.splice(0, order.length, ...cand); improved = true; }
    }
  }
  return {
    store: data.store, grid: data.grid, zones,
    route: order.map((s, idx) => ({ step: idx + 1, zone: s.zone, items: s.items })),
    start, end, distance_cells: Math.round(pathLen(order)),
    aisle_only: aisleOnly, unknown,
  };
}

/** Per chain: the nearest branch within `km`, for "only supermarkets near me". */
export function chainsNear(db: DB, lat: number, lon: number, km = 3) {
  const rows = db.prepare(`SELECT retailer_id, MIN(d) AS distance_km, COUNT(*) AS branches FROM (
      SELECT s.retailer_id, 111.32 * sqrt(((s.lat - ?) * (s.lat - ?)) + ((s.lon - ?) * cos(radians(?))) * ((s.lon - ?) * cos(radians(?)))) AS d
      FROM stores s WHERE s.lat BETWEEN ? AND ? AND s.lon BETWEEN ? AND ?)
    WHERE d <= ? GROUP BY retailer_id ORDER BY distance_km`).all(lat, lat, lon, lat, lon, lat,
    lat - km / 111, lat + km / 111, lon - km / 60, lon + km / 60, km) as { retailer_id: string; distance_km: number; branches: number }[];
  return rows.map((r) => ({ ...r, distance_km: Math.round(r.distance_km * 100) / 100 }));
}
