/**
 * Open Food Facts import (ODbL). We stream the official CSV export, keep only products
 * sold in the Netherlands, and store barcode-level product facts (ingredients,
 * allergens, nutrition, images). OFF has no prices.
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import type { DB } from '../db/index.js';
import { DATA_DIR, nowIso } from '../db/index.js';
import { normText, stripTrailingSize } from '../lib/normalize.js';
import { parseSize } from '../lib/units.js';

export const SOURCE_ID = 'openfoodfacts';
const DUMP_URL = 'https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.openfoodfacts.org.products.csv.gz';
const KEEP = ['code', 'last_modified_t', 'product_name', 'generic_name', 'quantity', 'brands', 'categories_tags', 'categories_en',
  'labels_tags', 'stores', 'countries_tags', 'ingredients_text', 'allergens', 'traces_tags', 'serving_size', 'nutriscore_grade',
  'nova_group', 'image_url', 'image_small_url', 'energy-kcal_100g', 'fat_100g', 'saturated-fat_100g', 'carbohydrates_100g',
  'sugars_100g', 'fiber_100g', 'proteins_100g', 'salt_100g'];

export const DEFAULT_TSV = join(DATA_DIR, 'raw', 'off_nl.tsv');

/** Download the full dump (~1.5 GB gz) and write only Dutch products to a small TSV. */
export async function downloadNlSubset(target = DEFAULT_TSV) {
  mkdirSync(join(target, '..'), { recursive: true });
  const res = await fetch(DUMP_URL);
  if (!res.ok || !res.body) throw new Error(`OFF download failed: ${res.status}`);
  const rl = createInterface({ input: Readable.fromWeb(res.body as never).pipe(createGunzip()), crlfDelay: Infinity });
  const tmp = `${target}.tmp`;
  const out = createWriteStream(tmp);
  let header: string[] | null = null; let idx: number[] = []; let kept = 0; let ci = -1;
  for await (const line of rl) {
    const cols = line.split('\t');
    if (!header) {
      header = cols; idx = KEEP.map((k) => header!.indexOf(k)); ci = header.indexOf('countries_tags');
      out.write(KEEP.join('\t') + '\n'); continue;
    }
    if (cols.length !== header.length || !cols[ci]?.includes('en:netherlands')) continue;
    out.write(idx.map((i) => (i >= 0 ? cols[i] : '')).join('\t') + '\n'); kept++;
  }
  await new Promise<void>((res, rej) => out.end((e?: Error | null) => (e ? rej(e) : res())));
  renameSync(tmp, target);
  console.log(`[off] kept ${kept} Dutch products`);
}

const unquote = (s: string) => (s.length > 1 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/""/g, '"') : s);

const f = (s: string | undefined) => {
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 && n < 5000 ? n : null;
};

export function offMatchKeys(brands: string, name: string, size: { value: number; unit: string } | null) {
  const brand = normText((brands || '').split(',')[0] ?? '');
  let n = normText(stripTrailingSize(name));
  if (brand && !n.startsWith(brand)) n = `${brand} ${n}`;
  const nameKey = brand && n.split(' ').length >= 2 ? n : null;
  if (!size || !n) return { key: null, sorted: null, name: nameKey };
  const sizeKey = `${size.value}${size.unit}`;
  return { key: `${n}|${sizeKey}`, sorted: `${Array.from(new Set(n.split(' '))).sort().join(' ')}|${sizeKey}`, name: nameKey };
}

export async function importOpenFoodFacts(db: DB, tsv = DEFAULT_TSV, refresh = false) {
  if (refresh || !existsSync(tsv)) await downloadNlSubset(tsv);
  const rl = createInterface({ input: createReadStream(tsv), crlfDelay: Infinity });
  let header: string[] | null = null;
  const ins = db.prepare(`INSERT INTO off_products (code, name, generic_name, brands, quantity, size_value, size_unit, categories, categories_tags,
      labels_tags, stores, ingredients, allergens, traces, serving_size, nutriscore, nova, image_url, image_small_url,
      energy_kcal, fat, saturated_fat, carbs, sugars, fiber, protein, salt, last_modified, match_key, match_key_sorted, match_key_name)
    VALUES (@code,@name,@generic_name,@brands,@quantity,@size_value,@size_unit,@categories,@categories_tags,@labels_tags,@stores,@ingredients,
      @allergens,@traces,@serving_size,@nutriscore,@nova,@image_url,@image_small_url,@energy_kcal,@fat,@saturated_fat,@carbs,@sugars,@fiber,
      @protein,@salt,@last_modified,@match_key,@match_key_sorted,@match_key_name)
    ON CONFLICT(code) DO UPDATE SET name=excluded.name, generic_name=excluded.generic_name, brands=excluded.brands, quantity=excluded.quantity,
      size_value=excluded.size_value, size_unit=excluded.size_unit, categories=excluded.categories, categories_tags=excluded.categories_tags,
      labels_tags=excluded.labels_tags, stores=excluded.stores, ingredients=excluded.ingredients, allergens=excluded.allergens,
      traces=excluded.traces, serving_size=excluded.serving_size, nutriscore=excluded.nutriscore, nova=excluded.nova,
      image_url=excluded.image_url, image_small_url=excluded.image_small_url, energy_kcal=excluded.energy_kcal, fat=excluded.fat,
      saturated_fat=excluded.saturated_fat, carbs=excluded.carbs, sugars=excluded.sugars, fiber=excluded.fiber, protein=excluded.protein,
      salt=excluded.salt, last_modified=excluded.last_modified, match_key=excluded.match_key, match_key_sorted=excluded.match_key_sorted, match_key_name=excluded.match_key_name`);
  let batch: Record<string, unknown>[] = []; let n = 0;
  const flush = db.transaction((rows: Record<string, unknown>[]) => { for (const r of rows) ins.run(r); });
  for await (const line of rl) {
    const cols = line.split('\t');
    if (!header) { header = cols; continue; }
    const r: Record<string, string> = {};
    header.forEach((h, i) => (r[h] = unquote(cols[i] ?? '')));
    const code = r.code?.trim();
    if (!code || !/^\d{6,14}$/.test(code) || !r.product_name?.trim()) continue;
    const size = parseSize(r.quantity);
    const keys = offMatchKeys(r.brands, r.product_name, size);
    const tagsClean = (t: string) => t.split(',').filter(Boolean).map((x) => x.replace(/^[a-z]{2}:/, '')).join(', ');
    batch.push({
      code, name: r.product_name.trim(), generic_name: r.generic_name || null, brands: r.brands || null, quantity: r.quantity || null,
      size_value: size?.value ?? null, size_unit: size?.unit ?? null, categories: r.categories_en || null, categories_tags: r.categories_tags || null,
      labels_tags: r.labels_tags || null, stores: r.stores || null, ingredients: r.ingredients_text || null,
      allergens: r.allergens ? tagsClean(r.allergens) : null, traces: r.traces_tags ? tagsClean(r.traces_tags) : null,
      serving_size: r.serving_size || null,
      nutriscore: /^[a-e]$/.test(r.nutriscore_grade) ? r.nutriscore_grade : null,
      nova: /^[1-4]$/.test(r.nova_group) ? Number(r.nova_group) : null,
      image_url: r.image_url || null, image_small_url: r.image_small_url || null,
      energy_kcal: f(r['energy-kcal_100g']), fat: f(r.fat_100g), saturated_fat: f(r['saturated-fat_100g']), carbs: f(r.carbohydrates_100g),
      sugars: f(r.sugars_100g), fiber: f(r.fiber_100g), protein: f(r.proteins_100g), salt: f(r.salt_100g),
      last_modified: r.last_modified_t ? new Date(Number(r.last_modified_t) * 1000).toISOString() : null,
      match_key: keys.key, match_key_sorted: keys.sorted, match_key_name: keys.name,
    });
    if (batch.length >= 5000) { flush(batch); n += batch.length; batch = []; }
  }
  flush(batch); n += batch.length;
  db.prepare(`INSERT INTO data_sources (id, name, url, license, collection_method, description, last_import_at, data_as_of, record_count)
    VALUES (?, 'Open Food Facts', 'https://world.openfoodfacts.org', 'ODbL 1.0 (database), CC BY-SA (images)', 'open_dataset',
      'Crowd-sourced product facts: barcodes, ingredients, allergens, nutrition and photos.', ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET last_import_at=excluded.last_import_at, data_as_of=excluded.data_as_of, record_count=excluded.record_count`)
    .run(SOURCE_ID, nowIso(), nowIso(), n);
  console.log(`[off] imported ${n} products`);
  return n;
}
