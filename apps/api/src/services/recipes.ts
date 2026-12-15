/**
 * User-written recipes with an ingredient cost estimate per supermarket.
 * For each ingredient line we either use the product the user picked, or the best search match at each
 * supermarket. Matches are estimates and are returned with the product name so the UI can show them.
 */
import { randomUUID } from 'node:crypto';
import type { DB } from '../db/index.js';
import { nowIso } from '../db/index.js';
import { search } from './search.js';
import { normText } from '../lib/normalize.js';
import { addItem } from './lists.js';

const QTY_UNITS = '(?:g|gr|gram|kg|kilo|ml|cl|dl|l|liter|el|tl|eetlepels?|theelepels?|stuks?|st|tenen|teentjes?|teen|blikjes?|blik|pakjes?|pak|zakjes?|zak|potjes?|pot|flesjes?|fles|dozen|doos|bosjes?|bos|snufje|scheutje|handje|cups?|tbsp|tsp|pieces?|cloves?|cans?|x)';
const LEAD_QTY = new RegExp(`^\\s*(?:\\d+(?:[.,]\\d+)?|½|¼|¾|een|één|twee|drie|a|an|one|two|three)?\\s*(?:-\\s*\\d+\\s*)?${QTY_UNITS}?\\.?\\s+(?:van\\s+|of\\s+)?`, 'i');

/** "500 g gehakt" → "gehakt"; "2 teentjes knoflook" → "knoflook"; "snufje zout" → "zout". */
export function ingredientQuery(line: string): string {
  let s = line.replace(/\(.*?\)/g, ' ').replace(/,.*$/, '').trim();
  for (let i = 0; i < 2; i++) s = s.replace(LEAD_QTY, '');
  return s.replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** Amount the recipe needs, when the line starts with a weight or volume ("500 g", "1,5 kg", "250 ml"). */
export function neededAmount(line: string): { value: number; unit: 'g' | 'ml' } | null {
  const m = line.trim().toLowerCase().match(/^(\d+(?:[.,]\d+)?)\s*(g|gr|gram|kg|kilo|ml|cl|dl|l|liter)\b/);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  const f: Record<string, [number, 'g' | 'ml']> = { g: [1, 'g'], gr: [1, 'g'], gram: [1, 'g'], kg: [1000, 'g'], kilo: [1000, 'g'], ml: [1, 'ml'], cl: [10, 'ml'], dl: [100, 'ml'], l: [1000, 'ml'], liter: [1000, 'ml'] };
  const [factor, unit] = f[m[2]];
  return n > 0 ? { value: n * factor, unit } : null;
}

/** Whole packs needed: at least what the user set, more if one pack is smaller than the amount the recipe needs. */
function packsFor(line: string, userPacks: number, size: { size_value: number | null; size_unit: string | null } | undefined) {
  const need = neededAmount(line);
  if (!need || !size?.size_value || size.size_unit !== need.unit) return userPacks;
  return Math.max(userPacks, Math.min(10, Math.ceil(need.value / size.size_value - 0.05)));
}

export interface RecipeInput { name: string; servings?: number; instructions?: string | null; items: { text: string; product_id?: number | null; packs?: number }[] }

export function listRecipes(db: DB, userId: string) {
  return db.prepare(`SELECT r.id, r.name, r.servings, r.updated_at, (SELECT COUNT(*) FROM recipe_items i WHERE i.recipe_id = r.id) AS item_count
    FROM recipes r WHERE r.user_id = ? ORDER BY r.updated_at DESC`).all(userId);
}

export function ownsRecipe(db: DB, userId: string, id: string) {
  return Boolean(db.prepare('SELECT 1 FROM recipes WHERE id = ? AND user_id = ?').get(id, userId));
}

export function saveRecipe(db: DB, userId: string, input: RecipeInput, id?: string) {
  const rid = id ?? randomUUID();
  const now = nowIso();
  const checkProduct = db.prepare('SELECT 1 FROM products WHERE id = ?');
  db.transaction(() => {
    if (id) {
      db.prepare('UPDATE recipes SET name = ?, servings = ?, instructions = ?, updated_at = ? WHERE id = ?')
        .run(input.name.slice(0, 120), clampServings(input.servings), input.instructions?.slice(0, 8000) ?? null, now, rid);
      db.prepare('DELETE FROM recipe_items WHERE recipe_id = ?').run(rid);
    } else {
      db.prepare('INSERT INTO recipes (id, user_id, name, servings, instructions, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(rid, userId, input.name.slice(0, 120), clampServings(input.servings), input.instructions?.slice(0, 8000) ?? null, now, now);
    }
    const ins = db.prepare('INSERT INTO recipe_items (id, recipe_id, text, product_id, packs, position) VALUES (?, ?, ?, ?, ?, ?)');
    input.items.filter((i) => i.text.trim()).slice(0, 60).forEach((i, k) => {
      const pid = i.product_id && checkProduct.get(i.product_id) ? i.product_id : null;
      ins.run(randomUUID(), rid, i.text.trim().slice(0, 160), pid, Math.max(1, Math.min(i.packs ?? 1, 20)), k);
    });
  })();
  return rid;
}

const clampServings = (n?: number) => Math.max(1, Math.min(Math.round(n ?? 2), 50));

export function deleteRecipe(db: DB, id: string) {
  db.prepare('DELETE FROM recipes WHERE id = ?').run(id);
}

interface Match { product_id: number; name: string; size_text: string | null; price_cents: number; packs: number; picked: boolean }

/** Recipe with a cost estimate per supermarket (one or more whole packs per ingredient). */
export function getRecipe(db: DB, id: string) {
  const recipe = db.prepare('SELECT id, name, servings, instructions, created_at, updated_at FROM recipes WHERE id = ?').get(id) as
    { id: string; name: string; servings: number; instructions: string | null } | undefined;
  if (!recipe) return null;
  const items = db.prepare(`SELECT i.id, i.text, i.product_id, i.packs, p.name AS product_name, p.size_text
    FROM recipe_items i LEFT JOIN products p ON p.id = i.product_id WHERE i.recipe_id = ? ORDER BY i.position`).all(id) as
    { id: string; text: string; product_id: number | null; packs: number; product_name: string | null; size_text: string | null }[];
  const retailers = db.prepare(`SELECT id, name FROM retailers r WHERE EXISTS (SELECT 1 FROM offers o WHERE o.retailer_id = r.id AND o.active = 1) ORDER BY sort_order`).all() as { id: string; name: string }[];
  const pickedStmt = db.prepare('SELECT retailer_id, MIN(price_cents) price FROM offers WHERE product_id = ? AND active = 1 GROUP BY retailer_id');
  const sizeStmt = db.prepare('SELECT size_value, size_unit FROM products WHERE id = ?');
  const size = (id: number) => sizeStmt.get(id) as { size_value: number | null; size_unit: string | null } | undefined;

  const rows = items.map((it) => {
    const per: Record<string, Match | null> = {};
    const picked = it.product_id ? new Map((pickedStmt.all(it.product_id) as { retailer_id: string; price: number }[]).map((r) => [r.retailer_id, r.price])) : new Map();
    const q = ingredientQuery(it.text);
    for (const r of retailers) {
      const p = picked.get(r.id);
      if (p != null) {
        const packs = packsFor(it.text, it.packs, size(it.product_id!));
        per[r.id] = { product_id: it.product_id!, name: it.product_name!, size_text: it.size_text, price_cents: p * packs, packs, picked: true };
        continue;
      }
      if (!q) { per[r.id] = null; continue; }
      const hit = bestMatch(db, q, r.id, it.text);
      const packs = hit ? packsFor(it.text, it.packs, size(hit.id)) : it.packs;
      per[r.id] = hit && hit.price_cents != null ? { product_id: hit.id, name: hit.name, size_text: hit.size_text, price_cents: hit.price_cents * packs, packs, picked: false } : null;
    }
    return { ...it, query: q, per_retailer: per };
  });

  const totals = retailers.map((r) => {
    const found = rows.filter((row) => row.per_retailer[r.id]);
    const total = found.reduce((s, row) => s + row.per_retailer[r.id]!.price_cents, 0);
    return { retailer_id: r.id, name: r.name, total_cents: total, found: found.length, missing: rows.length - found.length,
      per_serving_cents: Math.round(total / recipe.servings) };
  }).sort((a, b) => a.missing - b.missing || a.total_cents - b.total_cents);

  return { ...recipe, items: rows, totals, retailers,
    note: 'Estimate: whole packs at current prices; unpicked ingredients use the best search match per store.' };
}

/**
 * Best product for an ingredient at one store: among the top search hits, prefer a product whose name is
 * just the ingredient ("AH Spaghetti" for "spaghetti"), then one that ends with it in a few words
 * ("Volkoren spaghetti"), then the top hit. Within a tier the cheapest wins.
 */
function bestMatch(db: DB, q: string, retailerId: string, line?: string) {
  const sizeStmt = db.prepare('SELECT size_value, size_unit FROM products WHERE id = ?');
  const sizes = (id: number) => sizeStmt.get(id) as { size_value: number | null; size_unit: string | null } | undefined;
  const nq = normText(q);
  // simple Dutch/English plural forms: ui → uien, tomaat → tomaten, ei → eieren, appel → appels
  const forms = new Set([nq, `${nq}en`, `${nq}s`, `${nq}n`, `${nq}eren`, nq.replace(/aa([^aeiou])$/, 'a$1en'), nq.replace(/oo([^aeiou])$/, 'o$1en')]);
  const words = nq.split(' ').length;
  const coreStmt = (ids: number[]) => new Map((db.prepare(`SELECT id, core_name FROM products WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as { id: number; core_name: string }[]).map((r) => [r.id, normText(r.core_name)]));
  type Hit = ReturnType<typeof search>['items'][number];
  let first: Hit | undefined;
  const pool: { h: Hit; t: number }[] = [];
  for (const query of [q, ...[...forms].filter((f) => f !== nq && !f.includes(' '))]) {
    const hits = search(db, { q: query, retailers: [retailerId], limit: 12 }).items.filter((h) => h.price_cents != null);
    if (!hits.length) continue;
    first ??= hits[0];
    const cores = coreStmt(hits.map((h) => h.id));
    const tier = (id: number) => {
      const c = cores.get(id) ?? '';
      if (forms.has(c)) return 0;
      if ([...forms].some((f) => c.endsWith(` ${f}`)) && c.split(' ').length <= words + 1) return 1;
      return 2;
    };
    for (const h of hits) { const t = tier(h.id); if (t < 2) pool.push({ h, t }); }
  }
  if (!pool.length) return first;
  const best = Math.min(...pool.map((p) => p.t));
  // Cost for what the recipe needs (whole packs). Without a stated amount, ignore packs far smaller than
  // the typical one (an 18 g sauce sachet is not "an onion") and take the cheapest pack.
  let cands = pool.filter((p) => p.t === best).map((p) => ({ h: p.h, size: sizes(p.h.id) }));
  const need = line ? neededAmount(line) : null;
  if (!need) {
    const vals = cands.map((c) => c.size?.size_value).filter((v): v is number => !!v).sort((x, y) => x - y);
    const median = vals[Math.floor(vals.length / 2)];
    if (median) cands = cands.filter((c) => !c.size?.size_value || c.size.size_value >= median / 4);
  }
  const cost = (c: (typeof cands)[number]) => c.h.price_cents! * packsFor(line ?? '', 1, c.size);
  return cands.sort((x, y) => cost(x) - cost(y))[0].h;
}

/** Add the recipe's ingredients to a shopping list (picked product, else the cheapest match, else free text). */
export function recipeToList(db: DB, recipeId: string, listId: string, retailerId?: string) {
  const r = getRecipe(db, recipeId);
  if (!r) return 0;
  let n = 0;
  for (const it of r.items) {
    const options = (retailerId ? [it.per_retailer[retailerId]] : Object.values(it.per_retailer)).filter(Boolean) as Match[];
    options.sort((a, b) => a.price_cents - b.price_cents);
    const m = it.product_id ? options.find((o) => o.product_id === it.product_id) ?? null : options[0] ?? null;
    const pid = it.product_id ?? m?.product_id ?? null;
    addItem(db, listId, pid ? { product_id: pid, quantity: m?.packs ?? it.packs } : { free_text: it.text, quantity: 1 });
    n++;
  }
  return n;
}
