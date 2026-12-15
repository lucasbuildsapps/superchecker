/**
 * Supermarket branches from Overture Maps Places (CDLA-Permissive-2.0), extracted by
 * scripts/overture_stores.py into ./data/stores_nl.json. These are third-party listings: addresses and
 * positions can be out of date, and the UI labels them that way. Floor plans and product locations stay
 * community-only.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DB } from '../db/index.js';
import { nowIso } from '../db/index.js';

const FILE = join(dirname(fileURLToPath(import.meta.url)), 'data', 'stores_nl.json');
export const STORES_SOURCE = 'overture_places';

interface Row { id: string; retailer_id: string; name: string; street: string | null; postcode: string | null; city: string | null; lat: number; lon: number }

export function importStores(db: DB, file = FILE) {
  const data = JSON.parse(readFileSync(file, 'utf8')) as { release: string; license: string; stores: Row[] };
  const known = new Set((db.prepare('SELECT id FROM retailers').all() as { id: string }[]).map((r) => r.id));
  const now = nowIso();
  db.prepare(`INSERT INTO data_sources (id, name, url, license, collection_method, description)
    VALUES (?, 'Overture Maps Places', 'https://overturemaps.org', ?, 'open_dataset', 'Supermarket branches (name, address, position) in the Netherlands.')
    ON CONFLICT(id) DO UPDATE SET license = excluded.license`).run(STORES_SOURCE, data.license);
  const up = db.prepare(`INSERT INTO stores (id, retailer_id, name, street, city, postcode, lat, lon, source, verification, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'third_party', ?)
    ON CONFLICT(id) DO UPDATE SET retailer_id = excluded.retailer_id, name = excluded.name, street = excluded.street, city = excluded.city,
      postcode = excluded.postcode, lat = excluded.lat, lon = excluded.lon`);
  let n = 0;
  db.transaction(() => {
    db.exec('CREATE TEMP TABLE IF NOT EXISTS keep_ids (id TEXT PRIMARY KEY)');
    db.exec('DELETE FROM keep_ids');
    const keep = db.prepare('INSERT OR IGNORE INTO keep_ids VALUES (?)');
    for (const s of data.stores) {
      if (!known.has(s.retailer_id)) continue;
      up.run(s.id, s.retailer_id, s.name, s.street, s.city, s.postcode, s.lat, s.lon, STORES_SOURCE, now);
      keep.run(s.id);
      n++;
    }
    // branches gone from the dataset: remove, unless the community already mapped them
    db.prepare(`DELETE FROM stores WHERE source = ? AND id NOT IN (SELECT id FROM keep_ids)
      AND NOT EXISTS (SELECT 1 FROM store_zones z WHERE z.store_id = stores.id)
      AND NOT EXISTS (SELECT 1 FROM product_locations l WHERE l.store_id = stores.id)`).run(STORES_SOURCE);
    db.prepare('UPDATE data_sources SET last_import_at = ?, data_as_of = ?, record_count = ? WHERE id = ?').run(now, data.release.slice(0, 10), n, STORES_SOURCE);
  })();
  console.log(`[stores] ${n} branches from Overture ${data.release}`);
  return n;
}
