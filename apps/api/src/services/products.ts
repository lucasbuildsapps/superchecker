import type { DB } from '../db/index.js';
import { normText } from '../lib/normalize.js';
import { attachOffers } from './search.js';

export function getProduct(db: DB, id: number) {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!p) return null;
  const offers = db.prepare(`SELECT o.id, o.retailer_id, r.name AS retailer_name, o.name, o.url, o.size_text, o.price_cents, o.promo_price_cents,
      o.loyalty_price_cents, o.unit_price_cents, o.unit_basis, o.verification, o.observed_at, o.first_seen_at, o.match_method,
      o.source_id, ds.name AS source_name, r.price_source_note
    FROM offers o JOIN retailers r ON r.id = o.retailer_id LEFT JOIN data_sources ds ON ds.id = o.source_id
    WHERE o.product_id = ? AND o.active = 1 ORDER BY o.price_cents ASC`).all(id) as { id: number; observed_at: string }[];
  const off = p.off_code ? db.prepare('SELECT * FROM off_products WHERE code = ?').get(p.off_code as string) : null;
  const history = db.prepare(`SELECT o.retailer_id, h.observed_on, h.price_cents FROM offer_prices h JOIN offers o ON o.id = h.offer_id
    WHERE o.product_id = ? ORDER BY h.observed_on`).all(id);
  // Same product line in other pack sizes ("AH Halfvolle melk" 1 l vs 1,5 l), to compare price per kg/l.
  const packSizes = p.core_name && p.size_unit ? db.prepare(`SELECT p2.id, p2.name, p2.size_text, p2.size_value, p2.min_price_cents AS price_cents,
      p2.min_unit_price_cents AS unit_price_cents, p2.unit_basis, p2.retailer_count
    FROM products p2 WHERE p2.core_name = ? AND p2.size_unit = ? AND p2.id != ? AND p2.retailer_count > 0 AND p2.size_value IS NOT NULL
      AND p2.size_value != ? AND p2.min_unit_price_cents IS NOT NULL
      AND p2.own_brand IS ?          -- own-brand lines stay within their own retailer (AH melk ≠ Jumbo melk)
    ORDER BY p2.size_value LIMIT 8`).all(p.core_name, p.size_unit, id, p.size_value ?? -1, p.own_brand ?? null) : [];
  const noData = db.prepare(`SELECT id, name, coverage_note FROM retailers WHERE coverage_status != 'prices' ORDER BY sort_order`).all();
  return {
    product: p,
    offers,
    facts: off ? { ...(off as object), match_method: p.off_match_method, match_confidence: p.off_match_confidence } : null,
    history,
    pack_sizes: packSizes,
    retailers_without_data: noData,
  };
}

type AltRow = {
  id: number; name: string; size_text: string | null; own_brand: string | null; size_unit: string | null; size_value: number | null;
  price_cents: number | null; unit_price_cents: number | null; unit_basis: string | null; retailer_count: number;
  image_url: string | null; nutriscore: string | null; sugars: number | null; protein: number | null; energy_kcal: number | null; salt: number | null; saturated_fat: number | null;
};

const NUTRI_RANK: Record<string, number> = { a: 1, b: 2, c: 3, d: 4, e: 5 };

/**
 * Alternatives: products whose core name (minus own-brand prefix and size) shares the
 * important words, in the same unit family. Every recommendation carries machine-checkable reasons.
 */
export function getAlternatives(db: DB, id: number, limit = 12) {
  const base = db.prepare(`SELECT p.*, p.min_price_cents AS price_cents, p.min_unit_price_cents AS unit_price_cents, op.nutriscore, op.sugars, op.protein, op.energy_kcal, op.salt, op.saturated_fat
    FROM products p LEFT JOIN off_products op ON op.code = p.off_code WHERE p.id = ?`).get(id) as (AltRow & { core_name: string }) | undefined;
  if (!base) return null;
  const words = normText(base.core_name).split(' ').filter((w) => w.length > 2 && !/^\d/.test(w));
  if (!words.length) return { base, items: [] };
  // Drop the brand word(s) for branded products so own-brand equivalents can match:
  // try with all words, then without the first word.
  // Two candidate pools: same words (often same brand), and words minus the first one
  // (usually the brand) so own-brand equivalents and other brands surface too.
  const brandWord = words[0];
  const pools: AltRow[][] = [];
  for (const w of [words, words.slice(1)]) {
    if (!w.length) { pools.push([]); continue; }
    const q = w.slice(0, 5).map((t) => `"${t}"*`).join(' ');
    const args: unknown[] = [`{core_name}: (${q})`];
    if (base.size_unit) args.push(base.size_unit);
    pools.push(db.prepare(`SELECT p.id, p.name, p.size_text, p.own_brand, p.size_unit, p.size_value, p.min_price_cents AS price_cents,
        p.min_unit_price_cents AS unit_price_cents, p.unit_basis, p.retailer_count, p.core_name,
        op.image_small_url AS image_url, op.nutriscore, op.sugars, op.protein, op.energy_kcal, op.salt, op.saturated_fat
      FROM products_fts f JOIN products p ON p.id = f.rowid LEFT JOIN off_products op ON op.code = p.off_code
      WHERE products_fts MATCH ? AND p.retailer_count > 0 ${base.size_unit ? 'AND p.size_unit = ?' : ''}
      ORDER BY bm25(products_fts, 1.0, 6.0, 0.5) LIMIT 40`).all(...args) as (AltRow & { core_name: string })[]);
  }
  // A flavour or variant the base doesn't have makes it a different product ("halfvolle choco melk" is no
  // alternative for "halfvolle melk").
  const baseWords = new Set(normText(base.core_name).split(' '));
  const VARIANT = /^(choco|chocolade|chocomel|cacao|aardbei|aardbeien|vanille|banaan|framboos|frambozen|mango|perzik|kers|kersen|karamel|caramel|koffie|mocca|honing|citroen|sinaasappel|munt|kaneel|hazelnoot|kokos|pistache|cappuccino|aroma|zero|light|lactosevrij|lactofree|suikervrij|ongezoet|gezoet|paprika|naturel|pittig|knoflook)$/;
  const differentVariant = (r: { core_name: string }) => normText(r.core_name).split(' ').some((w) => VARIANT.test(w) && !baseWords.has(w));
  for (const pool of pools) for (let i = pool.length - 1; i >= 0; i--) if (differentVariant(pool[i] as AltRow & { core_name: string })) pool.splice(i, 1);
  const seen = new Set<number>([id]);
  const rows: AltRow[] = [];
  const same = pools[0], other = (pools[1] as (AltRow & { core_name: string })[]).filter((r) => !normText(r.name).startsWith(brandWord + ' '));
  for (let i = 0; i < Math.max(same.length, other.length); i++) {
    for (const r of [other[i], same[i]]) if (r && !seen.has(r.id)) { seen.add(r.id); rows.push(r); }
  }
  const items = rows.map((r) => {
    const reasons: { code: string; detail?: string }[] = [];
    if (r.own_brand) reasons.push({ code: 'own_brand', detail: r.own_brand });
    if (base.unit_price_cents && r.unit_price_cents && r.unit_basis === base.unit_basis) {
      const diff = (r.unit_price_cents - base.unit_price_cents) / base.unit_price_cents;
      if (diff <= -0.05) reasons.push({ code: 'cheaper_per_unit', detail: `${Math.round(-diff * 100)}%` });
      if (diff >= 0.05) reasons.push({ code: 'pricier_per_unit', detail: `${Math.round(diff * 100)}%` });
    }
    if (base.nutriscore && r.nutriscore && NUTRI_RANK[r.nutriscore] < NUTRI_RANK[base.nutriscore]) {
      reasons.push({ code: 'better_nutriscore', detail: `${base.nutriscore.toUpperCase()} → ${r.nutriscore.toUpperCase()}` });
    }
    if (base.sugars != null && r.sugars != null && r.sugars < base.sugars * 0.75 && base.sugars - r.sugars >= 1) {
      reasons.push({ code: 'less_sugar', detail: `${r.sugars} g vs ${base.sugars} g /100g` });
    }
    if (base.protein != null && r.protein != null && r.protein > base.protein * 1.25 && r.protein - base.protein >= 1) {
      reasons.push({ code: 'more_protein', detail: `${r.protein} g vs ${base.protein} g /100g` });
    }
    if (base.salt != null && r.salt != null && r.salt < base.salt * 0.75 && base.salt - r.salt >= 0.1) {
      reasons.push({ code: 'less_salt', detail: `${r.salt} g vs ${base.salt} g /100g` });
    }
    let score = 0;
    for (const x of reasons) score += x.code === 'pricier_per_unit' ? -1 : x.code === 'cheaper_per_unit' ? 2 : 1;
    return { ...r, reasons, score };
  })
    .sort((a, b) => b.score - a.score || (a.unit_price_cents ?? 1e12) - (b.unit_price_cents ?? 1e12))
    .slice(0, limit);
  return { base, items: attachOffers(db, items) };
}

export function getByBarcode(db: DB, code: string) {
  const off = db.prepare('SELECT * FROM off_products WHERE code = ?').get(code) as Record<string, unknown> | undefined;
  if (!off) return null;
  const products = db.prepare(`SELECT id, name, size_text, min_price_cents, retailer_count, off_match_method FROM products WHERE off_code = ? AND retailer_count > 0`).all(code);
  return { facts: off, products };
}
