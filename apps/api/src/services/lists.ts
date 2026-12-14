import { randomUUID } from 'node:crypto';
import type { DB } from '../db/index.js';
import { nowIso } from '../db/index.js';

export function listLists(db: DB, userId: string) {
  return db.prepare(`SELECT l.*, (SELECT COUNT(*) FROM list_items i WHERE i.list_id = l.id) AS item_count,
      (SELECT COUNT(*) FROM list_items i WHERE i.list_id = l.id AND i.checked = 1) AS checked_count
    FROM lists l WHERE user_id = ? ORDER BY updated_at DESC`).all(userId);
}

export function createList(db: DB, userId: string, name: string) {
  const id = randomUUID();
  const now = nowIso();
  db.prepare('INSERT INTO lists (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, userId, name.slice(0, 80), now, now);
  return getList(db, userId, id);
}

export function ownsList(db: DB, userId: string, listId: string) {
  return !!db.prepare('SELECT 1 FROM lists WHERE id = ? AND user_id = ?').get(listId, userId);
}

export function getList(db: DB, userId: string, listId: string) {
  const list = db.prepare('SELECT * FROM lists WHERE id = ? AND user_id = ?').get(listId, userId);
  if (!list) return null;
  const items = db.prepare(`SELECT i.*, p.name AS product_name, p.size_text, p.min_price_cents, p.retailer_count, op.image_small_url AS image_url
    FROM list_items i LEFT JOIN products p ON p.id = i.product_id LEFT JOIN off_products op ON op.code = p.off_code
    WHERE i.list_id = ? ORDER BY i.checked, i.position, i.created_at`).all(listId);
  return { ...(list as object), items };
}

export function renameList(db: DB, listId: string, name: string) {
  db.prepare('UPDATE lists SET name = ?, updated_at = ? WHERE id = ?').run(name.slice(0, 80), nowIso(), listId);
}

export function deleteList(db: DB, listId: string) {
  db.prepare('DELETE FROM lists WHERE id = ?').run(listId);
}

export function addItem(db: DB, listId: string, item: { product_id?: number | null; free_text?: string | null; quantity?: number }) {
  if (item.product_id) {
    const existing = db.prepare('SELECT id FROM list_items WHERE list_id = ? AND product_id = ? AND checked = 0').get(listId, item.product_id) as { id: string } | undefined;
    if (existing) {
      db.prepare('UPDATE list_items SET quantity = quantity + ? WHERE id = ?').run(item.quantity ?? 1, existing.id);
      touch(db, listId);
      return existing.id;
    }
    if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(item.product_id)) throw new Error('product_not_found');
  }
  const id = randomUUID();
  const pos = (db.prepare('SELECT COALESCE(MAX(position), 0) + 1 p FROM list_items WHERE list_id = ?').get(listId) as { p: number }).p;
  db.prepare('INSERT INTO list_items (id, list_id, product_id, free_text, quantity, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, listId, item.product_id ?? null, item.free_text?.slice(0, 120) ?? null, Math.max(1, Math.min(item.quantity ?? 1, 99)), pos, nowIso());
  touch(db, listId);
  return id;
}

export function updateItem(db: DB, listId: string, itemId: string, patch: { quantity?: number; checked?: boolean; product_id?: number | null }) {
  if (patch.quantity !== undefined) db.prepare('UPDATE list_items SET quantity = ? WHERE id = ? AND list_id = ?').run(Math.max(1, Math.min(patch.quantity, 99)), itemId, listId);
  if (patch.checked !== undefined) db.prepare('UPDATE list_items SET checked = ? WHERE id = ? AND list_id = ?').run(patch.checked ? 1 : 0, itemId, listId);
  if (patch.product_id !== undefined) db.prepare('UPDATE list_items SET product_id = ? WHERE id = ? AND list_id = ?').run(patch.product_id, itemId, listId);
  touch(db, listId);
}

export function deleteItem(db: DB, listId: string, itemId: string) {
  db.prepare('DELETE FROM list_items WHERE id = ? AND list_id = ?').run(itemId, listId);
  touch(db, listId);
}

function touch(db: DB, listId: string) {
  db.prepare('UPDATE lists SET updated_at = ? WHERE id = ?').run(nowIso(), listId);
}

/**
 * Basket optimizer. For each priced list item, look at the retailers that sell that exact
 * product (identity-matched offers). Computes:
 *   - total per single retailer (with missing items),
 *   - the best single store,
 *   - the best split over two stores, and whether it beats single-store after a per-trip cost.
 */
export interface ItemPrice { cents: number; product_id: number; name: string; equivalent: boolean }

export function optimizeList(db: DB, userId: string, listId: string, opts: { retailers?: string[]; extraTripCents?: number; equivalents?: boolean }) {
  const list = getList(db, userId, listId) as { items: { id: string; product_id: number | null; quantity: number; product_name: string | null; free_text: string | null; checked: number }[] } | null;
  if (!list) return null;
  const extraTrip = opts.extraTripCents ?? 250;
  const useEq = opts.equivalents ?? true;
  const items = list.items.filter((i) => i.product_id);
  const unpriced = list.items.filter((i) => !i.product_id).map((i) => ({ id: i.id, name: i.free_text }));
  const retailerRows = db.prepare(`SELECT id, name FROM retailers r WHERE EXISTS (SELECT 1 FROM offers o WHERE o.retailer_id = r.id AND o.active = 1) ORDER BY sort_order`).all() as { id: string; name: string }[];
  const allowed = opts.retailers?.length ? retailerRows.filter((r) => opts.retailers!.includes(r.id)) : retailerRows;
  const exactStmt = db.prepare('SELECT retailer_id, MIN(price_cents) price FROM offers WHERE product_id = ? AND active = 1 GROUP BY retailer_id');
  const prodStmt = db.prepare('SELECT id, name, core_name, size_value, size_unit FROM products WHERE id = ?');
  // Equivalent = same core name (brand-neutral for own brands), same unit family, pack size within -25%/+33%.
  const eqStmt = db.prepare(`SELECT p.id, p.name, p.size_value, o.retailer_id, o.price_cents
    FROM products p JOIN offers o ON o.product_id = p.id AND o.active = 1
    WHERE p.core_name = ? AND p.size_unit = ? AND p.size_value BETWEEN ? AND ? AND p.id != ?`);

  const matrix = items.map((i) => {
    const prices: Record<string, ItemPrice> = {};
    for (const r of exactStmt.all(i.product_id) as { retailer_id: string; price: number }[]) {
      prices[r.retailer_id] = { cents: r.price * i.quantity, product_id: i.product_id!, name: i.product_name ?? '', equivalent: false };
    }
    const p = prodStmt.get(i.product_id) as { core_name: string; size_value: number | null; size_unit: string | null } | undefined;
    if (useEq && p?.size_value && p.size_unit && p.core_name.split(' ').length >= 1 && p.core_name.length >= 3) {
      for (const e of eqStmt.all(p.core_name, p.size_unit, p.size_value * 0.75, p.size_value * 1.34, i.product_id) as { id: number; name: string; size_value: number; retailer_id: string; price_cents: number }[]) {
        if (prices[e.retailer_id] && !prices[e.retailer_id].equivalent) continue; // exact product wins
        // scale to the same amount as the original pack
        const cents = Math.round((e.price_cents / e.size_value) * p.size_value) * i.quantity;
        if (!prices[e.retailer_id] || cents < prices[e.retailer_id].cents) prices[e.retailer_id] = { cents, product_id: e.id, name: e.name, equivalent: true };
      }
    }
    return { item_id: i.id, product_id: i.product_id!, name: i.product_name, quantity: i.quantity, prices };
  });

  const perStore = allowed.map((r) => {
    let total = 0; const missing: string[] = []; let equivalents = 0;
    for (const m of matrix) {
      const pr = m.prices[r.id];
      if (pr) { total += pr.cents; if (pr.equivalent) equivalents++; } else missing.push(m.item_id);
    }
    return { retailer_id: r.id, name: r.name, total_cents: total, available: matrix.length - missing.length, equivalents, missing };
  }).sort((a, b) => b.available - a.available || a.total_cents - b.total_cents);

  const bestSingle = perStore[0] ?? null;

  let bestSplit: null | { retailers: string[]; total_cents: number; available: number; assignment: Record<string, string> } = null;
  for (let a = 0; a < allowed.length; a++) {
    for (let b = a + 1; b < allowed.length; b++) {
      const ra = allowed[a].id, rb = allowed[b].id;
      let total = 0, available = 0; const assignment: Record<string, string> = {};
      for (const m of matrix) {
        const pa = m.prices[ra]?.cents, pb = m.prices[rb]?.cents;
        if (pa == null && pb == null) continue;
        available++;
        if (pb == null || (pa != null && pa <= pb)) { total += pa!; assignment[m.item_id] = ra; } else { total += pb; assignment[m.item_id] = rb; }
      }
      if (new Set(Object.values(assignment)).size < 2) continue;
      if (!bestSplit || available > bestSplit.available || (available === bestSplit.available && total < bestSplit.total_cents)) {
        bestSplit = { retailers: [ra, rb], total_cents: total, available, assignment };
      }
    }
  }

  let advice: { code: string; savings_cents?: number } = { code: 'single_store' };
  if (bestSingle && bestSplit) {
    if (bestSplit.available > bestSingle.available) advice = { code: 'split_for_availability' };
    else {
      const savings = bestSingle.total_cents - bestSplit.total_cents;
      advice = savings > extraTrip ? { code: 'split_worth_it', savings_cents: savings } : { code: 'split_not_worth_it', savings_cents: savings };
    }
  }
  return { items: matrix, unpriced, per_store: perStore, best_single: bestSingle, best_split: bestSplit, extra_trip_cents: extraTrip, equivalents: useEq, advice };
}
