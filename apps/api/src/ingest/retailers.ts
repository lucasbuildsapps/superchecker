import type { DB } from '../db/index.js';

/**
 * Retailers we track. Coverage status reflects what we can legitimately obtain today,
 * researched per retailer (see docs/DATA_SOURCES.md).
 */
export const RETAILERS = [
  { id: 'ah', name: 'Albert Heijn', website: 'https://www.ah.nl', base: 'https://www.ah.nl/producten/product/', order: 1 },
  { id: 'jumbo', name: 'Jumbo', website: 'https://www.jumbo.com', base: 'https://www.jumbo.com/producten/', order: 2 },
  { id: 'lidl', name: 'Lidl', website: 'https://www.lidl.nl', base: 'https://boodschaapje.nl/product/', order: 3,
    note: 'Lidl publishes no online assortment; prices come from boodschaapje.nl via Checkjebon.' },
  { id: 'aldi', name: 'Aldi', website: 'https://www.aldi.nl', base: 'https://www.aldi.nl/producten/', order: 4 },
  { id: 'plus', name: 'PLUS', website: 'https://www.plus.nl', base: 'https://www.plus.nl/product/', order: 5 },
  { id: 'dirk', name: 'Dirk', website: 'https://www.dirk.nl', base: 'https://www.dirk.nl/boodschappen/x/x/x/', order: 6 },
  { id: 'vomar', name: 'Vomar', website: 'https://www.vomar.nl', base: 'https://www.vomar.nl/producten/', order: 7,
    note: 'Small subset of the assortment is published online.' },
  { id: 'hoogvliet', name: 'Hoogvliet', website: 'https://www.hoogvliet.com', base: 'https://www.hoogvliet.com/product/', order: 8 },
  { id: 'spar', name: 'SPAR', website: 'https://www.spar.nl', base: 'https://www.spar.nl/', order: 9 },
  { id: 'dekamarkt', name: 'DekaMarkt', website: 'https://www.dekamarkt.nl', base: 'https://www.dekamarkt.nl/boodschappen/x/x/x/', order: 10 },
  { id: 'poiesz', name: 'Poiesz', website: 'https://www.poiesz-supermarkten.nl', base: 'https://webwinkel.poiesz-supermarkten.nl/boodschappen/producten/', order: 11 },
  { id: 'picnic', name: 'Picnic', website: 'https://picnic.app/nl', base: null, order: 12,
    note: 'App-only; no open price feed available yet.' },
  { id: 'ekoplaza', name: 'Ekoplaza', website: 'https://www.ekoplaza.nl', base: 'https://www.ekoplaza.nl/producten/product/', order: 13,
    note: 'Not yet indexed by any open price dataset.' },
] as const;

export function upsertRetailers(db: DB) {
  const stmt = db.prepare(`INSERT INTO retailers (id, name, website, product_url_base, coverage_status, coverage_note, sort_order)
    VALUES (@id, @name, @website, @base, 'no_data', @note, @order)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name, website=excluded.website, product_url_base=excluded.product_url_base,
      coverage_note=excluded.coverage_note, sort_order=excluded.sort_order`);
  for (const r of RETAILERS) stmt.run({ note: null, ...r });
}
