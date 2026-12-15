import { beforeAll, describe, expect, it } from 'vitest';
import { openDb, type DB } from '../src/db/index.js';
import { upsertRetailers } from '../src/ingest/retailers.js';
import { buildProducts } from '../src/ingest/build.js';
import { buildApp } from '../src/app.js';

/** Small fixture database: real-looking rows, but only used in tests. */
function fixture(): DB {
  const db = openDb(':memory:');
  upsertRetailers(db);
  db.prepare(`INSERT INTO data_sources (id, name, collection_method) VALUES ('checkjebon','Checkjebon','open_dataset')`).run();
  const ins = db.prepare(`INSERT INTO offers (retailer_id, retailer_ref, name, size_text, size_value, size_unit, price_cents, unit_price_cents, unit_basis, source_id, observed_at, first_seen_at, last_seen_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'checkjebon', '2026-12-12', '2026-12-12', '2026-12-12')`);
  const rows: [string, string, string, number, string, number][] = [
    ['ah', 'a1', 'Calvé Pindakaas', 350, 'g', 389], ['jumbo', 'j1', 'Calvé Pindakaas', 350, 'g', 359], ['plus', 'p1', 'Calvé Pindakaas', 350, 'g', 399],
    ['ah', 'a2', 'AH Pindakaas', 350, 'g', 199], ['jumbo', 'j2', 'Jumbo Pindakaas', 350, 'g', 189],
    ['ah', 'a3', 'Arla Lactofree halfvolle melk', 1000, 'ml', 199], ['jumbo', 'j3', 'Arla Lactofree halfvolle melk', 1000, 'ml', 209],
    ['plus', 'p4', 'Optimel Drinkyoghurt protein', 500, 'ml', 179],
  ];
  for (const [r, ref, n, v, u, p] of rows) ins.run(r, ref, n, `${v} ${u}`, v, u, p, Math.round((p / v) * 1000), u === 'g' ? 'kg' : 'l');
  db.prepare(`INSERT INTO off_products (code, name, brands, quantity, size_value, size_unit, energy_kcal, protein, sugars, match_key, match_key_sorted, match_key_name)
    VALUES ('8720182000000','Pindakaas','Calvé','350 g',350,'g',620,25,6,'calve pindakaas|350g','calve pindakaas|350g','calve pindakaas')`).run();
  db.exec(`INSERT INTO off_products (code, name, brands, quantity, size_value, size_unit, match_key, match_key_sorted, match_key_name) VALUES ('1','Brand','Calvé','1',1,'g','x','x','calve x'),('2','B','Calvé','1',1,'g','y','y','calve y'),('3','A','Arla','1',1,'g','z','z','arla z'),('4','A','Arla','1',1,'g','w','w','arla w'),('5','A','Arla','1',1,'g','v','v','arla v')`);
  buildProducts(db);
  return db;
}

describe('API', () => {
  let db: DB; let app: ReturnType<typeof buildApp>;
  beforeAll(async () => { db = fixture(); app = buildApp(db, { serveWeb: false }); await app.ready(); });

  it('groups the same branded product across retailers but not own brands', async () => {
    const r = await app.inject({ url: '/api/search?q=pindakaas' });
    const items = r.json().items as { name: string; offers: unknown[] }[];
    const calve = items.find((i) => i.name === 'Calvé Pindakaas')!;
    expect(calve.offers).toHaveLength(3);
    expect(items.filter((i) => i.name.endsWith('Pindakaas') && i.name !== 'Calvé Pindakaas')).toHaveLength(2);
  });

  it('product detail has offers sorted by price with provenance, plus OFF facts', async () => {
    const s = await app.inject({ url: '/api/search?q=calve%20pindakaas' });
    const id = s.json().items[0].id;
    const d = (await app.inject({ url: `/api/products/${id}` })).json();
    expect(d.offers.map((o: { price_cents: number }) => o.price_cents)).toEqual([359, 389, 399]);
    expect(d.offers[0]).toMatchObject({ verification: 'third_party', observed_at: '2026-12-12' });
    expect(d.facts).toMatchObject({ code: '8720182000000', protein: 25, match_method: 'brand_name_size_exact' });
    const alts = (await app.inject({ url: `/api/products/${id}/alternatives` })).json();
    const own = alts.items.find((a: { name: string }) => a.name === 'Jumbo Pindakaas');
    expect(own.reasons.map((r: { code: string }) => r.code)).toEqual(expect.arrayContaining(['own_brand', 'cheaper_per_unit']));
  });

  it('applies price and diet filters', async () => {
    const r = (await app.inject({ url: '/api/search?q=' + encodeURIComponent('lactosevrije melk onder €2') })).json();
    expect(r.items.map((i: { name: string }) => i.name)).toEqual(['Arla Lactofree halfvolle melk']);
    expect(r.items[0].price_cents).toBe(199);
  });

  it('404s and validates', async () => {
    expect((await app.inject({ url: '/api/products/999999' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/products/abc' })).statusCode).toBe(400);
    expect((await app.inject({ url: '/api/barcode/12' })).statusCode).toBe(400);
  });

  it('anonymous user → list → optimize → register keeps the list → login from a new device merges', async () => {
    const me = await app.inject({ url: '/api/me' });
    const cookie = me.cookies.find((c) => c.name === 'mandje_session')!;
    const h = { cookie: `mandje_session=${cookie.value}` };
    const list = (await app.inject({ method: 'POST', url: '/api/lists', headers: h, payload: { name: 'Week' } })).json();
    const search = (await app.inject({ url: '/api/search?q=pindakaas' })).json().items as { id: number; name: string }[];
    const calve = search.find((i) => i.name === 'Calvé Pindakaas')!;
    const milk = (await app.inject({ url: '/api/search?q=lactofree' })).json().items[0];
    await app.inject({ method: 'POST', url: `/api/lists/${list.id}/items`, headers: h, payload: { product_id: calve.id, quantity: 2 } });
    await app.inject({ method: 'POST', url: `/api/lists/${list.id}/items`, headers: h, payload: { product_id: milk.id } });
    await app.inject({ method: 'POST', url: `/api/lists/${list.id}/items`, headers: h, payload: { free_text: 'brood' } });
    const opt = (await app.inject({ url: `/api/lists/${list.id}/optimize?extra_trip_cents=0&equivalents=0`, headers: h })).json();
    // AH: 2*389+199 = 977; Jumbo: 2*359+209 = 927; PLUS lacks milk
    expect(opt.best_single).toMatchObject({ retailer_id: 'jumbo', total_cents: 927, available: 2 });
    expect(opt.best_split.total_cents).toBe(2 * 359 + 199);
    expect(opt.advice.code).toBe('split_worth_it');
    expect(opt.unpriced).toHaveLength(1);
    // with equivalents, PLUS has no milk but AH/Jumbo own-brand pindakaas become options
    const eq = (await app.inject({ url: `/api/lists/${list.id}/optimize?extra_trip_cents=0`, headers: h })).json();
    const jumboPeanut = eq.items[0].prices.jumbo;
    expect(jumboPeanut).toMatchObject({ equivalent: false, cents: 718 });

    // someone else cannot read it
    const other = await app.inject({ url: '/api/me' });
    const h2 = { cookie: `mandje_session=${other.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    expect((await app.inject({ url: `/api/lists/${list.id}`, headers: h2 })).statusCode).toBe(404);

    // register upgrades the anonymous account
    const reg = await app.inject({ method: 'POST', url: '/api/auth/register', headers: h, payload: { email: 'test@example.com', password: 'correct horse' } });
    expect(reg.statusCode).toBe(200);
    const h3 = { cookie: `mandje_session=${reg.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    expect((await app.inject({ url: '/api/lists', headers: h3 })).json()).toHaveLength(1);
    expect((await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'test@example.com', password: 'whatever12' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'test@example.com', password: 'wrong-pass' } })).statusCode).toBe(401);

    // login from the second (anonymous) device with its own list merges lists
    await app.inject({ method: 'POST', url: '/api/lists', headers: h2, payload: { name: 'Phone list' } });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', headers: h2, payload: { email: 'test@example.com', password: 'correct horse' } });
    const h4 = { cookie: `mandje_session=${login.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    expect((await app.inject({ url: '/api/lists', headers: h4 })).json()).toHaveLength(2);
  });

  it('optimizer offers own-brand equivalents at other stores, labelled as such', async () => {
    const me = await app.inject({ url: '/api/me' });
    const h = { cookie: `mandje_session=${me.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    const list = (await app.inject({ method: 'POST', url: '/api/lists', headers: h, payload: { name: 'Eq' } })).json();
    const ah = (await app.inject({ url: '/api/search?q=ah%20pindakaas' })).json().items.find((i: { name: string }) => i.name === 'AH Pindakaas');
    await app.inject({ method: 'POST', url: `/api/lists/${list.id}/items`, headers: h, payload: { product_id: ah.id } });
    const opt = (await app.inject({ url: `/api/lists/${list.id}/optimize`, headers: h })).json();
    expect(opt.items[0].prices.ah).toMatchObject({ cents: 199, equivalent: false });
    expect(opt.items[0].prices.jumbo).toMatchObject({ cents: 189, equivalent: true, name: 'Jumbo Pindakaas' });
    expect(opt.best_single.retailer_id).toBe('jumbo');
    const off = (await app.inject({ url: `/api/lists/${list.id}/optimize?equivalents=0`, headers: h })).json();
    expect(off.items[0].prices.jumbo).toBeUndefined();
  });

  it('store navigation: community store, zones, locations, votes and a route', async () => {
    const me = await app.inject({ url: '/api/me' });
    const h = { cookie: `mandje_session=${me.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    const store = (await app.inject({ method: 'POST', url: '/api/stores', headers: h, payload: { retailer_id: 'ah', name: 'AH Test', city: 'Utrecht' } })).json();
    expect(store.store.verification).toBe('unverified');
    const sid = store.store.id;
    const zone = async (label: string, kind: string, x: number, y: number) =>
      (await app.inject({ method: 'POST', url: `/api/stores/${sid}/zones`, headers: h, payload: { label, kind, x, y, w: 2, h: 4 } })).json();
    await zone('Ingang', 'entrance', 0, 12); await zone('Kassa', 'checkout', 20, 12); await zone('Gang 1', 'aisle', 4, 2);
    const z = await zone('Gang 9', 'aisle', 18, 2);
    const g1 = z.zones.find((x: { label: string }) => x.label === 'Gang 1').id, g9 = z.zones.find((x: { label: string }) => x.label === 'Gang 9').id;
    const items = (await app.inject({ url: '/api/search?q=pindakaas' })).json().items as { id: number }[];
    const milk = (await app.inject({ url: '/api/search?q=lactofree' })).json().items[0];
    await app.inject({ method: 'POST', url: `/api/stores/${sid}/locations`, headers: h, payload: { product_id: items[0].id, zone_id: g9 } });
    await app.inject({ method: 'POST', url: `/api/stores/${sid}/locations`, headers: h, payload: { product_id: milk.id, zone_id: g1 } });
    const list = (await app.inject({ method: 'POST', url: '/api/lists', headers: h, payload: { name: 'Route' } })).json();
    for (const pid of [items[0].id, milk.id, items[1].id]) await app.inject({ method: 'POST', url: `/api/lists/${list.id}/items`, headers: h, payload: { product_id: pid } });
    const route = (await app.inject({ url: `/api/stores/${sid}/route?list=${list.id}`, headers: h })).json();
    expect(route.route.map((s: { zone: { label: string } }) => s.zone.label)).toEqual(['Gang 1', 'Gang 9']);
    expect(route.unknown).toHaveLength(1);
    // a dispute by two other users removes a location from the route
    const loc = (await app.inject({ url: `/api/stores/${sid}/locations?products=${milk.id}` })).json()[0];
    for (let i = 0; i < 2; i++) {
      const o = await app.inject({ url: '/api/me' });
      const ho = { cookie: `mandje_session=${o.cookies.find((c) => c.name === 'mandje_session')!.value}` };
      await app.inject({ method: 'POST', url: `/api/locations/${loc.id}/vote`, headers: ho, payload: { vote: -1 } });
    }
    const route2 = (await app.inject({ url: `/api/stores/${sid}/route?list=${list.id}`, headers: h })).json();
    expect(route2.unknown).toHaveLength(2);
  });

  it('assistant works without an AI key (local provider)', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const r = (await app.inject({ method: 'POST', url: '/api/assistant', payload: { lang: 'en', messages: [{ role: 'user', content: 'peanut butter under €2' }] } })).json();
    expect(r.provider).toBe('local');
    expect(r.products.length).toBeGreaterThan(0);
    expect(r.products.every((p: { price_cents: number }) => p.price_cents <= 200)).toBe(true);
  });

  it('local assistant makes a shopping list from a sentence', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const me = await app.inject({ url: '/api/me' });
    const h = { cookie: `mandje_session=${me.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    const r = (await app.inject({ method: 'POST', url: '/api/assistant', headers: h, payload: { lang: 'nl', messages: [{ role: 'user', content: 'Maak een lijst met pindakaas, 2x lactofree melk en zeepbellen' }] } })).json();
    expect(r.list_id).toBeTruthy();
    const list = (await app.inject({ url: `/api/lists/${r.list_id}`, headers: h })).json();
    expect(list.items).toHaveLength(3);
    expect(list.items.find((i: { quantity: number; product_id: number | null }) => i.quantity === 2 && i.product_id)).toBeTruthy();
    expect(list.items.find((i: { free_text: string | null }) => i.free_text === 'zeepbellen')).toBeTruthy();
  });
});

describe('rate limit', () => {
  it('limits login attempts per IP', async () => {
    const app = buildApp(openDb(':memory:'), { serveWeb: false });
    let last = 0;
    for (let i = 0; i < 22; i++) {
      const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'x@example.com', password: 'wrongpass1' } });
      last = r.statusCode;
    }
    expect(last).toBe(429);
    await app.close();
  });
});

describe('recipes', () => {
  it('estimates cost per store and adds ingredients to a new list', async () => {
    const app = buildApp(fixture(), { serveWeb: false });
    const me = await app.inject({ url: '/api/me' });
    const h = { cookie: `mandje_session=${me.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    const created = await app.inject({ method: 'POST', url: '/api/recipes', headers: h, payload: {
      name: 'Ontbijt', servings: 2, items: [{ text: '1 pot pindakaas' }, { text: '1 l lactofree melk', packs: 2 }, { text: 'onbekend ingrediënt xyz' }] } });
    expect(created.statusCode).toBe(200);
    const r = created.json();
    expect(r.items).toHaveLength(3);
    const ah = r.totals.find((t: { retailer_id: string }) => t.retailer_id === 'ah');
    // AH: cheapest pindakaas match + 2 × lactofree milk; the unknown ingredient is missing everywhere
    expect(ah.found).toBe(2);
    expect(ah.missing).toBe(1);
    expect(ah.total_cents).toBeGreaterThanOrEqual(2 * 199 + 199);
    // other users can't read it
    const other = await app.inject({ url: `/api/recipes/${r.id}` });
    expect(other.statusCode).toBe(404);
    const toList = (await app.inject({ method: 'POST', url: `/api/recipes/${r.id}/to-list`, headers: h, payload: {} })).json();
    expect(toList.added).toBe(3);
    const list = (await app.inject({ url: `/api/lists/${toList.list_id}`, headers: h })).json();
    expect(list.items.filter((i: { product_id: number | null }) => i.product_id)).toHaveLength(2);
    expect(list.items.find((i: { free_text: string | null }) => i.free_text === 'onbekend ingrediënt xyz')).toBeTruthy();
    // week menu: two recipes sharing pindakaas → one merged line with quantity 2
    const r2 = (await app.inject({ method: 'POST', url: '/api/recipes', headers: h, payload: { name: 'Lunch', items: [{ text: 'pindakaas' }] } })).json();
    const plan = (await app.inject({ method: 'POST', url: '/api/recipes/plan', headers: h, payload: { recipe_ids: [r.id, r2.id], name: 'Week', retailer: 'ah' } })).json();
    const week = (await app.inject({ url: `/api/lists/${plan.list_id}`, headers: h })).json();
    const pb = week.items.filter((i: { product_name: string | null }) => /pindakaas/i.test(i.product_name ?? ''));
    expect(pb).toHaveLength(1);
    expect(pb[0].quantity).toBe(2);
    await app.close();
  });
});

describe('store branches', () => {
  it('imports third-party branches and sorts them by distance', async () => {
    const { importStores } = await import('../src/ingest/stores.js');
    const db = fixture();
    expect(importStores(db)).toBeGreaterThan(1000);
    const app = buildApp(db, { serveWeb: false });
    const near = (await app.inject({ url: '/api/stores?lat=52.0907&lon=5.1214&limit=3' })).json();
    expect(near).toHaveLength(3);
    expect(near[0].distance_km).toBeLessThan(3);
    expect(near[0].distance_km).toBeLessThanOrEqual(near[2].distance_km);
    expect(near[0].verification).toBe('third_party');
    const chains = (await app.inject({ url: '/api/stores/chains-near?lat=52.0907&lon=5.1214&km=2' })).json();
    expect(chains.length).toBeGreaterThan(3);
    expect(chains.every((c: { distance_km: number }) => c.distance_km <= 2)).toBe(true);
    expect(chains.map((c: { retailer_id: string }) => c.retailer_id)).toContain('ah');
    const pc = (await app.inject({ url: '/api/stores?q=ah&retailer=ah&limit=5' })).json();
    expect(pc.every((s: { retailer_id: string }) => s.retailer_id === 'ah')).toBe(true);
    await app.close();
  });
});

describe('price drops', () => {
  it('reports shelf-price drops from the history, and changes on favourites', async () => {
    const db = fixture();
    db.exec("UPDATE products SET category_id = 'ontbijt'");
    const offer = db.prepare("SELECT id, product_id FROM offers WHERE retailer_id = 'jumbo' AND name = 'Calvé Pindakaas'").get() as { id: number; product_id: number };
    db.prepare("INSERT INTO offer_prices (offer_id, observed_on, price_cents, source_id) VALUES (?, '2026-12-01', 459, 'checkjebon'), (?, '2026-12-12', 359, 'checkjebon')").run(offer.id, offer.id);
    const app = buildApp(db, { serveWeb: false });
    const r = (await app.inject({ url: '/api/price-drops?days=7' })).json();
    expect(r.as_of).toBe('2026-12-12');
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ retailer_id: 'jumbo', before_cents: 459, now_cents: 359, pct: 22, changed_on: '2026-12-12' });
    const me = await app.inject({ url: '/api/me' });
    const h = { cookie: `mandje_session=${me.cookies.find((c) => c.name === 'mandje_session')!.value}` };
    await app.inject({ method: 'PUT', url: `/api/favourites/${offer.product_id}`, headers: h });
    const favs = (await app.inject({ url: '/api/favourites', headers: h })).json();
    expect(favs[0].price_changes).toEqual([{ product_id: offer.product_id, retailer_id: 'jumbo', now_cents: 359, before_cents: 459 }]);
    await app.close();
  });
});

describe('fresh database', () => {
  it('has the matching and category indexes (a missing one made a fresh ingest hang)', () => {
    const db = openDb(':memory:');
    const idx = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as { name: string }[]).map((r) => r.name);
    expect(idx).toContain('off_match_key_name');
    expect(idx).toContain('products_category');
  });
});
