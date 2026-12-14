import { categoryById, categoryForQuery } from '../lib/categories.js';
import type { DB } from '../db/index.js';
import { parseQuery, type DietFlag, type ParsedQuery } from '../lib/query.js';
import { normText } from '../lib/normalize.js';

export interface SearchOptions {
  q: string;
  retailers?: string[];
  limit?: number;
  offset?: number;
  sort?: 'relevance' | 'price' | 'unit_price';
  /** Restrict to a category id from lib/categories. */
  category?: string;
}

export interface ProductSummary {
  category_id?: string | null;
  id: number;
  name: string;
  size_text: string | null;
  own_brand: string | null;
  image_url: string | null;
  nutriscore: string | null;
  price_cents: number | null;          // lowest price among (selected) retailers
  max_price_cents: number | null;
  unit_price_cents: number | null;
  unit_basis: string | null;
  retailer_count: number;
  offers: { retailer_id: string; price_cents: number; observed_at: string }[];
  nutrition?: { energy_kcal: number | null; protein: number | null; sugars: number | null };
  diet_evidence?: Record<string, 'label' | 'nutrition' | 'name'>;
}

// Each diet flag: SQL over OFF data, plus a name-based fallback (weaker evidence).
const DIET_SQL: Record<DietFlag, { off?: string; name?: string[] }> = {
  high_protein: { off: 'op.protein >= 10', name: ['protein', 'proteine', 'eiwit', 'high protein'] },
  low_sugar: { off: 'op.sugars <= 5', name: ['suikervrij', 'zonder suiker', 'sugar free', 'zero', '0% suiker'] },
  no_added_sugar: { off: "op.labels_tags LIKE '%en:no-added-sugar%'", name: ['zonder toegevoegde suiker', 'zonder toegevoegd suiker', 'ongezoet', 'naturel'] },
  lactose_free: { off: "(op.labels_tags LIKE '%en:no-lactose%' OR op.labels_tags LIKE '%lactose-free%')", name: ['lactosevrij', 'lactose vrij', 'lactose free', 'lactofree', 'haverdrank', 'sojadrank', 'amandeldrank'] },
  gluten_free: { off: "op.labels_tags LIKE '%en:no-gluten%'", name: ['glutenvrij', 'gluten free', 'zonder gluten'] },
  vegan: { off: "op.labels_tags LIKE '%en:vegan%'", name: ['vegan', 'plantaardig', 'plant based'] },
  vegetarian: { off: "(op.labels_tags LIKE '%en:vegetarian%' OR op.labels_tags LIKE '%en:vegan%')", name: ['vegetarisch', 'vegetarian', 'vegan', 'veggie'] },
  organic: { off: "(op.labels_tags LIKE '%en:organic%' OR op.labels_tags LIKE '%en:eu-organic%')", name: ['biologisch', 'bio', 'organic', 'ekoplaza', 'ah biologisch'] },
  low_fat: { off: 'op.fat <= 3', name: ['0% vet', 'mager', 'light', 'vetarm', 'halfvol'] },
  low_salt: { off: 'op.salt <= 0.3', name: ['zoutarm', 'minder zout', 'zonder zout'] },
};

function ftsQuery(keywords: string[], mode: 'and' | 'or'): string | null {
  const toks = keywords.flatMap((k) => normText(k).split(' ')).filter(Boolean).slice(0, 8);
  if (!toks.length) return null;
  return toks.map((t) => `"${t.replace(/"/g, '')}"*`).join(mode === 'and' ? ' ' : ' OR ');
}

export function search(db: DB, opts: SearchOptions) {
  const parsed = parseQuery(opts.q ?? '');
  const retailers = Array.from(new Set([...(opts.retailers ?? []), ...parsed.retailers])).filter((r) => /^[a-z]+$/.test(r));
  const limit = Math.min(Math.max(opts.limit ?? 24, 1), 60);
  const offset = Math.max(opts.offset ?? 0, 0);

  const category = opts.category && categoryById(opts.category) ? opts.category : undefined;
  const boostCategory = categoryForQuery(parsed.keywords);
  let result = runSearch(db, parsed, retailers, limit, offset, 'and', opts.sort, category, boostCategory);
  let relaxed = false;
  if (result.items.length === 0 && parsed.keywords.length > 1 && offset === 0) {
    result = runSearch(db, parsed, retailers, limit, offset, 'or', opts.sort, category, boostCategory);
    relaxed = true;
  }
  return { query: opts.q, parsed, retailers, category: category ?? null, relaxed, ...result };
}

function runSearch(db: DB, parsed: ParsedQuery, retailers: string[], limit: number, offset: number, mode: 'and' | 'or', sortOpt?: string, category?: string, boostCategory?: string | null) {
  const params: unknown[] = [];
  const where: string[] = ['p.retailer_count > 0'];
  const fts = ftsQuery(parsed.keywords, mode);
  const retailerIn = retailers.length ? `AND o.retailer_id IN (${retailers.map(() => '?').join(',')})` : '';
  const priceExpr = `(SELECT MIN(o.price_cents) FROM offers o WHERE o.product_id = p.id AND o.active = 1 ${retailerIn})`;
  const unitExpr = `(SELECT MIN(o.unit_price_cents) FROM offers o WHERE o.product_id = p.id AND o.active = 1 ${retailerIn})`;

  let from = 'products p';
  if (fts) {
    from = 'products_fts f JOIN products p ON p.id = f.rowid';
    where.push('products_fts MATCH ?');
  }
  const selectParams: unknown[] = [...retailers, ...retailers];
  if (fts) params.push(fts);
  if (retailers.length) {
    where.push(`EXISTS (SELECT 1 FROM offers o WHERE o.product_id = p.id AND o.active = 1 ${retailerIn})`);
    params.push(...retailers);
  }
  if (category) {
    where.push('p.category_id = ?');
    params.push(category);
  }
  if (parsed.maxPriceCents) {
    where.push(`${priceExpr} <= ?`);
    params.push(...retailers, parsed.maxPriceCents);
  }
  if (parsed.maxKcal) {
    where.push('op.energy_kcal IS NOT NULL AND op.energy_kcal <= ?');
    params.push(parsed.maxKcal);
  }
  for (const flag of parsed.diet) {
    const d = DIET_SQL[flag];
    const ors: string[] = [];
    if (d.off) ors.push(`(op.code IS NOT NULL AND ${d.off})`);
    // name evidence only for flags where nutrition data isn't strictly required
    if (d.name && !(flag === 'high_protein' || flag === 'low_sugar' || flag === 'low_fat' || flag === 'low_salt') ) {
      for (const n of d.name) { ors.push(`(' ' || lower(p.name) || ' ') LIKE ?`); params.push(`% ${n}%`); }
    } else if (d.name) {
      // weaker: allow name evidence only when there is no OFF nutrition to contradict it
      for (const n of d.name) { ors.push(`(op.code IS NULL AND (' ' || lower(p.name) || ' ') LIKE ?)`); params.push(`% ${n}%`); }
    }
    where.push(`(${ors.join(' OR ')})`);
  }
  if (!fts && !parsed.maxPriceCents && !parsed.diet.length && !parsed.maxKcal && !retailers.length && !category) {
    return { items: [] as ProductSummary[], total: 0 };
  }

  const sort = sortOpt && sortOpt !== 'relevance' ? sortOpt : parsed.sort;
  let order: string;
  const orderParams: unknown[] = [];
  switch (sort) {
    case 'price': order = 'price_cents IS NULL, price_cents ASC'; break;
    case 'unit_price': order = 'unit_price_cents IS NULL, unit_price_cents ASC, price_cents ASC'; break;
    case 'protein': order = 'op.protein IS NULL, op.protein DESC'; break;
    default:
      if (fts) {
        // bm25 + boosts: exact phrase in the name, more retailers, known product facts; penalize long names.
        const phrase = parsed.keywords.join(' ').toLowerCase();
        // whole-word phrase match counts more than a prefix hit ("bananen" vs "bananenchips")
        order = `bm25(products_fts, 4.0, 6.0, 1.0) - (instr(' ' || lower(p.core_name) || ' ', ?) > 0) * 4 - (instr(lower(p.core_name), ?) > 0) * 1.5
          - (substr(' ' || lower(p.core_name), -length(?)) = ?) * (CASE WHEN length(p.core_name) - length(replace(p.core_name, ' ', '')) <= 2 THEN 3 ELSE 1 END)
          - (lower(p.core_name) = ?) * 3 + (p.size_value IS NULL) * 0.5
          + (instr(p.core_name, '-') > 0 OR instr(' ' || lower(p.core_name) || ' ', ' met ') > 0) * 1.5
          - (p.category_id IS NOT NULL AND p.category_id = ?) * 3
          - min(p.retailer_count, 6) * 0.5 - (op.code IS NOT NULL) * 0.3 + length(p.core_name) * 0.03 ASC`;
        orderParams.push(` ${phrase} `, phrase, ` ${phrase}`, ` ${phrase}`, phrase, boostCategory ?? '');
      } else order = 'p.retailer_count DESC, price_cents ASC';
  }

  const sql = `SELECT p.id, p.name, p.size_text, p.own_brand, p.retailer_count, p.max_price_cents, p.unit_basis, p.category_id,
      ${priceExpr} AS price_cents, ${unitExpr} AS unit_price_cents,
      op.image_small_url AS image_url, op.nutriscore, op.energy_kcal, op.protein, op.sugars
    FROM ${from} LEFT JOIN off_products op ON op.code = p.off_code
    WHERE ${where.join(' AND ')}
    ORDER BY ${order}
    LIMIT ? OFFSET ?`;
  const rows = db.prepare(sql).all(...selectParams, ...params, ...orderParams, limit, offset) as (ProductSummary & { energy_kcal: number | null; protein: number | null; sugars: number | null })[];
  const countSql = `SELECT COUNT(*) c FROM ${from} LEFT JOIN off_products op ON op.code = p.off_code WHERE ${where.join(' AND ')}`;
  const total = (db.prepare(countSql).get(...params) as { c: number }).c;
  return { items: attachOffers(db, rows).map(({ energy_kcal, protein, sugars, ...r }) => ({ ...r, nutrition: { energy_kcal, protein, sugars } })), total };
}

export function attachOffers<T extends { id: number }>(db: DB, rows: T[]): (T & { offers: ProductSummary['offers'] })[] {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const offers = db.prepare(`SELECT product_id, retailer_id, MIN(price_cents) price_cents, MAX(observed_at) observed_at FROM offers
    WHERE active = 1 AND product_id IN (${ids.map(() => '?').join(',')}) GROUP BY product_id, retailer_id ORDER BY price_cents`).all(...ids) as
    { product_id: number; retailer_id: string; price_cents: number; observed_at: string }[];
  const by = new Map<number, ProductSummary['offers']>();
  for (const o of offers) {
    if (!by.has(o.product_id)) by.set(o.product_id, []);
    by.get(o.product_id)!.push({ retailer_id: o.retailer_id, price_cents: o.price_cents, observed_at: o.observed_at });
  }
  return rows.map((r) => ({ ...r, offers: by.get(r.id) ?? [] }));
}

/** Lightweight autocomplete: product names by prefix. */
export function suggest(db: DB, q: string, limit = 8) {
  const fts = ftsQuery([q], 'and');
  if (!fts) return [];
  return db.prepare(`SELECT p.id, p.name, p.size_text FROM products_fts f JOIN products p ON p.id = f.rowid
    WHERE products_fts MATCH ? ORDER BY bm25(products_fts, 4.0, 6.0, 1.0) - p.retailer_count * 0.6 LIMIT ?`).all(fts, limit);
}
