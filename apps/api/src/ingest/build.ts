/**
 * Builds canonical products from retailer offers, links them to Open Food Facts
 * records, computes price aggregates and rebuilds the search index.
 *
 * Matching rules (deliberately conservative):
 *  - Offers from different retailers join the same product only when their normalized
 *    name (minus size) AND parsed pack size are identical, and the product is not an
 *    own-brand item. Everything else stays separate and can surface as an alternative.
 *  - An OFF record is linked only when brand+name+size match exactly, or the same
 *    token set + size match. Confidence is stored and shown in the UI.
 */
import type { DB } from '../db/index.js';
import { nowIso } from '../db/index.js';
import { CATEGORY_RULES_VERSION, brandCategory, isNonFood, categorize, categorizeFromOffTags } from '../lib/categories.js';
import { coreName, identityKey, normText, ownBrandOf, stripTrailingSize } from '../lib/normalize.js';

interface OfferRow { id: number; retailer_id: string; retailer_ref: string; name: string; size_text: string | null; size_value: number | null; size_unit: string | null }

export function buildProducts(db: DB) {
  const now = nowIso();
  const offers = db.prepare('SELECT id, retailer_id, retailer_ref, name, size_text, size_value, size_unit FROM offers WHERE active = 1').all() as OfferRow[];
  const upsert = db.prepare(`INSERT INTO products (identity_key, name, core_name, own_brand, size_text, size_value, size_unit, updated_at)
    VALUES (@key, @name, @core, @own, @size_text, @size_value, @size_unit, @now)
    ON CONFLICT(identity_key) DO UPDATE SET name=excluded.name, core_name=excluded.core_name, own_brand=excluded.own_brand,
      size_text=excluded.size_text, size_value=excluded.size_value, size_unit=excluded.size_unit, updated_at=excluded.updated_at
    RETURNING id`);
  const setOffer = db.prepare('UPDATE offers SET product_id = ?, match_method = ? WHERE id = ?');

  const brands = knownBrands(db);
  db.transaction(() => {
    for (const o of offers) {
      const size = o.size_value && o.size_unit ? { value: o.size_value, unit: o.size_unit } : null;
      const candidate = identityKey(o.name, size);
      // Only claim cross-retailer identity for names that start with a known (non-retailer) brand.
      const ik = candidate && startsWithBrand(candidate.split('|')[0], brands) ? candidate : null;
      const own = size ? ownBrandOf(normText(stripTrailingSize(o.name))) : null;
      const key = ik ?? (own ? `own:${o.retailer_id}:${normText(stripTrailingSize(o.name))}|${size!.value}${size!.unit}` : `offer:${o.retailer_id}:${o.retailer_ref}`);
      const display = stripTrailingSize(o.name) || o.name;
      const n = normText(display);
      const row = upsert.get({
        key, name: display, core: coreName(o.name), own: ownBrandOf(n), size_text: size ? formatSize(size) : o.size_text,
        size_value: size?.value ?? null, size_unit: size?.unit ?? null, now,
      }) as { id: number };
      setOffer.run(row.id, ik ? 'identity_key' : own ? 'own_brand_same_retailer' : 'single', o.id);
    }
  })();

  // Aggregates over active offers
  db.exec(`UPDATE products SET
      min_price_cents = (SELECT MIN(price_cents) FROM offers o WHERE o.product_id = products.id AND o.active = 1),
      max_price_cents = (SELECT MAX(price_cents) FROM offers o WHERE o.product_id = products.id AND o.active = 1),
      min_unit_price_cents = (SELECT MIN(unit_price_cents) FROM offers o WHERE o.product_id = products.id AND o.active = 1),
      unit_basis = (SELECT unit_basis FROM offers o WHERE o.product_id = products.id AND o.active = 1 AND unit_basis IS NOT NULL LIMIT 1),
      retailer_count = (SELECT COUNT(DISTINCT retailer_id) FROM offers o WHERE o.product_id = products.id AND o.active = 1)`);

  linkOpenFoodFacts(db);
  assignCategories(db);
  rebuildSearchIndex(db);
  const stats = db.prepare(`SELECT COUNT(*) products, SUM(retailer_count > 1) multi, SUM(off_code IS NOT NULL) with_off FROM products WHERE retailer_count > 0`).get();
  console.log('[build] products', stats);
  return stats;
}

function formatSize(s: { value: number; unit: string }) {
  if (s.unit === 'g') return s.value >= 1000 ? `${+(s.value / 1000).toFixed(3)} kg` : `${s.value} g`;
  if (s.unit === 'ml') return s.value >= 1000 ? `${+(s.value / 1000).toFixed(3)} l` : `${s.value} ml`;
  return `${s.value} st`;
}

export function linkOpenFoodFacts(db: DB) {
  const products = db.prepare('SELECT id, name, size_value, size_unit FROM products WHERE retailer_count > 0').all() as
    { id: number; name: string; size_value: number; size_unit: string }[];
  const byKey = db.prepare(`SELECT code FROM off_products WHERE match_key = ?
    ORDER BY (energy_kcal IS NOT NULL) DESC, (image_url IS NOT NULL) DESC, last_modified DESC LIMIT 1`);
  const bySorted = db.prepare(`SELECT code FROM off_products WHERE match_key_sorted = ?
    ORDER BY (energy_kcal IS NOT NULL) DESC, (image_url IS NOT NULL) DESC, last_modified DESC LIMIT 1`);
  const byName = db.prepare(`SELECT code FROM off_products WHERE match_key_name = ? AND energy_kcal IS NOT NULL
    ORDER BY (ingredients IS NOT NULL) DESC, (image_url IS NOT NULL) DESC, last_modified DESC LIMIT 1`);
  // A record without nutrition or ingredients adds nothing for the user; skip it so a richer record can match.
  const hasFacts = db.prepare('SELECT 1 FROM off_products WHERE code = ? AND (energy_kcal IS NOT NULL OR ingredients IS NOT NULL)').pluck();
  const set = db.prepare('UPDATE products SET off_code = ?, off_match_method = ?, off_match_confidence = ?, category = (SELECT categories FROM off_products WHERE code = ?) WHERE id = ?');
  let exact = 0, tokens = 0, nameOnly = 0;
  db.transaction(() => {
    db.exec('UPDATE products SET off_code = NULL, off_match_method = NULL, off_match_confidence = NULL');
    for (const p of products) {
      const n = normText(p.name);
      if (n.split(' ').length < 2) continue;
      if (p.size_value == null) {
        const nm = byName.get(n) as { code: string } | undefined;
        if (nm) { set.run(nm.code, 'brand_name_only', 0.6, nm.code, p.id); nameOnly++; }
        continue;
      }
      const sizeKey = `${p.size_value}${p.size_unit}`;
      const e = byKey.get(`${n}|${sizeKey}`) as { code: string } | undefined;
      if (e && hasFacts.get(e.code)) { set.run(e.code, 'brand_name_size_exact', 0.9, e.code, p.id); exact++; continue; }
      const sorted = `${Array.from(new Set(n.split(' '))).sort().join(' ')}|${sizeKey}`;
      const t = bySorted.get(sorted) as { code: string } | undefined;
      if (t && hasFacts.get(t.code)) { set.run(t.code, 'brand_name_size_tokens', 0.75, t.code, p.id); tokens++; continue; }
      const nm = byName.get(n) as { code: string } | undefined;
      if (nm) { set.run(nm.code, 'brand_name_only', 0.6, nm.code, p.id); nameOnly++; continue; }
      // Fall back to a same-size record without facts: still gives barcode and photo.
      const bare = e ?? t;
      if (bare) { set.run(bare.code, e ? 'brand_name_size_exact' : 'brand_name_size_tokens', e ? 0.9 : 0.75, bare.code, p.id); exact++; }
    }
  })();
  console.log(`[build] OFF links: exact=${exact} token=${tokens} name_only=${nameOnly}`);
}

export function rebuildSearchIndex(db: DB) {
  db.exec(`INSERT INTO products_fts(products_fts) VALUES('delete-all')`);
  db.exec(`INSERT INTO products_fts(rowid, name, core_name, extra)
    SELECT p.id, p.name, p.core_name,
      COALESCE(op.brands, '') || ' ' || COALESCE(op.categories, '') || ' ' || COALESCE(op.generic_name, '')
    FROM products p LEFT JOIN off_products op ON op.code = p.off_code
    WHERE p.retailer_count > 0`);
}

/** Brands seen on at least 3 Dutch products in Open Food Facts (normalized), minus retailer own brands. */
export function knownBrands(db: DB): Set<string> {
  const rows = db.prepare(`SELECT brands FROM off_products WHERE brands IS NOT NULL AND brands != ''`).all() as { brands: string }[];
  const counts = new Map<string, number>();
  for (const r of rows) {
    const b = normText(r.brands.split(',')[0] ?? '');
    if (b.length >= 2) counts.set(b, (counts.get(b) ?? 0) + 1);
  }
  const set = new Set<string>();
  for (const [b, c] of counts) if (c >= 3 && !ownBrandOf(b)) set.add(b);
  return set;
}

export function startsWithBrand(normName: string, brands: Set<string>): boolean {
  const words = normName.split(' ');
  for (let k = Math.min(4, words.length - 1); k >= 1; k--) {
    if (brands.has(words.slice(0, k).join(' '))) return true;
  }
  return false;
}

/**
 * Category per product. Order of evidence: Open Food Facts category tags (when linked), then the
 * brand's dominant OFF category (a brand like "Taksi" is all drinks), then name rules.
 */
export function assignCategories(db: DB) {
  const rows = db.prepare(`SELECT p.id, p.core_name, p.name, op.categories_tags tags FROM products p
    LEFT JOIN off_products op ON op.code = p.off_code WHERE p.retailer_count > 0`).all() as { id: number; core_name: string; name: string; tags: string | null }[];
  const brandOf = (name: string) => normText(name).split(' ')[0] ?? '';
  const off = new Map<number, string>();
  const brandVotes = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const c = categorizeFromOffTags(r.tags);
    if (!c) continue;
    off.set(r.id, c);
    const b = brandOf(r.name);
    if (!brandVotes.has(b)) brandVotes.set(b, new Map());
    const m = brandVotes.get(b)!;
    m.set(c, (m.get(c) ?? 0) + 1);
  }
  const brandCat = new Map<string, string>();
  for (const [b, m] of brandVotes) {
    const total = [...m.values()].reduce((a, n) => a + n, 0);
    const [best, n] = [...m.entries()].sort((x, y) => y[1] - x[1])[0];
    if (total >= 4 && n / total >= 0.8) brandCat.set(b, best);
  }
  const set = db.prepare('UPDATE products SET category_id = ? WHERE id = ?');
  const stats = { off: 0, brand: 0, name: 0, none: 0 };
  db.transaction(() => {
    for (const r of rows) {
      let c = off.get(r.id) ?? null;
      if (!c && isNonFood(normText(r.name))) { set.run(null, r.id); stats.none++; continue; }
      if (c) stats.off++;
      else if ((c = brandCategory(normText(r.name)))) stats.brand++;
      else if ((c = brandCat.get(brandOf(r.name)) ?? null)) stats.brand++;
      else if ((c = categorize(r.core_name))) stats.name++;
      else stats.none++;
      set.run(c, r.id);
    }
  })();
  db.pragma(`user_version = ${CATEGORY_RULES_VERSION}`);
  console.log('[build] categories', stats);
}
