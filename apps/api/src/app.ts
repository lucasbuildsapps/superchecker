import { CATEGORIES } from './lib/categories.js';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { DB } from './db/index.js';
import { REPO_ROOT } from './db/index.js';
import { search, suggest } from './services/search.js';
import { getAlternatives, getByBarcode, getProduct } from './services/products.js';
import { AuthError, createAnonymousUser, createSession, deleteSession, login, register, updateUser, userFromToken, type User } from './services/users.js';
import * as lists from './services/lists.js';
import * as recipes from './services/recipes.js';
import * as prices from './services/prices.js';
import * as stores from './services/stores.js';
import { getProvider, type AssistantMessage } from './services/assistant.js';

const COOKIE = 'mandje_session';

export function buildApp(db: DB, opts: { logger?: boolean; serveWeb?: boolean } = {}) {
  const app = Fastify({
    // Logs keep the path but never the query string (search terms, positions).
    logger: opts.logger ? { serializers: { req: (r) => ({ method: r.method, url: r.url.split('?')[0] }) } } : false,
    // Only trust X-Forwarded-For behind a real proxy (e.g. Fly.io); otherwise clients could spoof their IP.
    trustProxy: process.env.TRUST_PROXY === '1',
    bodyLimit: 256 * 1024,
  });
  app.register(cookie);

  // Security headers. Product images come from Open Food Facts.
  app.addHook('onSend', async (_req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    reply.header('x-frame-options', 'DENY');
    reply.header('permissions-policy', 'camera=(self), geolocation=(self), microphone=()');
    reply.header('content-security-policy', "default-src 'self'; img-src 'self' data: https://images.openfoodfacts.org https://static.openfoodfacts.org; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  });

  // Simple per-IP rate limit (fixed one-minute window, in memory: fine for one server).
  const windows = new Map<string, { start: number; n: number }>();
  const LIMITS: [RegExp, number][] = [[/^\/api\/auth\//, 20], [/^\/api\/assistant/, 30], [/^\/api\//, 600]];
  app.addHook('onRequest', async (req, reply) => {
    if (process.env.DISABLE_RATE_LIMIT === '1') return;
    const rule = LIMITS.find(([re]) => re.test(req.url));
    if (!rule) return;
    const key = `${req.ip}|${rule[0].source}`;
    const now = Date.now();
    const w = windows.get(key);
    if (!w || now - w.start > 60_000) { windows.set(key, { start: now, n: 1 }); }
    else if (++w.n > rule[1]) {
      reply.header('retry-after', Math.ceil((w.start + 60_000 - now) / 1000));
      return reply.code(429).send({ error: 'rate_limited' });
    }
    if (windows.size > 50_000) for (const [k, v] of windows) if (now - v.start > 60_000) windows.delete(k);
  });

  // Secure cookies whenever the request came over HTTPS (behind a trusted proxy too); plain HTTP on a home
  // network (the laptop/home-server setup) would otherwise lose the session.
  const setSession = (reply: FastifyReply, token: string) =>
    reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: reply.request.protocol === 'https', maxAge: 180 * 86400 });

  const currentUser = (req: FastifyRequest) => userFromToken(db, req.cookies[COOKIE]);
  /** Returns the user, creating an anonymous device user on first use. */
  const ensureUser = (req: FastifyRequest, reply: FastifyReply): User => {
    const u = currentUser(req);
    if (u) return u;
    const lang = String(req.headers['accept-language'] ?? '').toLowerCase().startsWith('nl') ? 'nl' : 'en';
    const nu = createAnonymousUser(db, lang);
    setSession(reply, createSession(db, nu.id));
    return nu;
  };

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof z.ZodError) return reply.status(400).send({ error: 'invalid_input', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    if (err instanceof AuthError) return reply.status(err.status).send({ error: err.code });
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) app.log.error(err);
    return reply.status(status).send({ error: status >= 500 ? 'internal_error' : (err as Error).message });
  });

  // ---------- meta ----------
  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/meta', async () => ({
    retailers: db.prepare('SELECT r.*, (SELECT COUNT(*) FROM offers o WHERE o.retailer_id = r.id AND o.active = 1) AS offer_count FROM retailers r ORDER BY sort_order').all(),
    sources: db.prepare('SELECT * FROM data_sources').all(),
    assistant: process.env.ANTHROPIC_API_KEY ? 'claude' : 'local',
  }));

  // ---------- search & products ----------
  app.get('/api/search', async (req) => {
    const q = z.object({
      q: z.string().max(200).default(''),
      retailers: z.string().optional(),
      sort: z.enum(['relevance', 'price', 'unit_price']).optional(),
      limit: z.coerce.number().int().min(1).max(60).optional(),
      offset: z.coerce.number().int().min(0).max(5000).optional(),
      category: z.string().max(30).optional(),
    }).parse(req.query);
    return search(db, { ...q, retailers: q.retailers ? q.retailers.split(',').filter(Boolean) : [] });
  });
  app.get('/api/categories', async () => {
    const counts = new Map((db.prepare('SELECT category_id id, COUNT(*) n FROM products WHERE retailer_count > 0 AND category_id IS NOT NULL GROUP BY 1').all() as { id: string; n: number }[]).map((r) => [r.id, r.n]));
    return { categories: CATEGORIES.map((c) => ({ id: c.id, nl: c.nl, en: c.en, count: counts.get(c.id) ?? 0 })).filter((c) => c.count > 0) };
  });
  app.get('/api/price-drops', async (req) => {
    const q = z.object({ days: z.coerce.number().int().min(1).max(21).optional(), limit: z.coerce.number().int().min(1).max(60).optional(),
      retailers: z.string().max(200).optional(), category: z.string().max(30).optional() }).parse(req.query);
    return prices.priceDrops(db, { ...q, retailers: q.retailers?.split(',').filter((r) => /^[a-z]+$/.test(r)) });
  });
  app.get('/api/suggest', async (req) => {
    const { q } = z.object({ q: z.string().max(100) }).parse(req.query);
    return suggest(db, q);
  });
  app.get('/api/products/:id', async (req, reply) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const p = getProduct(db, id);
    if (!p) return reply.status(404).send({ error: 'not_found' });
    return p;
  });
  app.get('/api/products/:id/alternatives', async (req, reply) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const a = getAlternatives(db, id);
    if (!a) return reply.status(404).send({ error: 'not_found' });
    return a;
  });
  app.get('/api/compare', async (req) => {
    const { ids } = z.object({ ids: z.string().regex(/^\d+(,\d+){0,3}$/) }).parse(req.query);
    return ids.split(',').map(Number).map((id) => getProduct(db, id)).filter(Boolean);
  });
  app.get('/api/barcode/:code', async (req, reply) => {
    const { code } = z.object({ code: z.string().regex(/^\d{6,14}$/) }).parse(req.params);
    const r = getByBarcode(db, code) ?? (code.length === 12 ? getByBarcode(db, '0' + code) : null);
    if (!r) return reply.status(404).send({ error: 'not_found' });
    return r;
  });

  // ---------- auth ----------
  app.get('/api/me', async (req, reply) => {
    const u = ensureUser(req, reply);
    return { user: u, favourites: db.prepare('SELECT product_id FROM favourites WHERE user_id = ?').all(u.id).map((r) => (r as { product_id: number }).product_id) };
  });
  app.patch('/api/me', async (req, reply) => {
    const u = ensureUser(req, reply);
    const body = z.object({
      lang: z.enum(['nl', 'en']).optional(),
      display_name: z.string().max(60).optional(),
      prefs: z.object({
        retailers: z.array(z.string().max(20)).max(20).optional(),
        diet: z.array(z.string().max(30)).max(10).optional(),
        store_id: z.string().max(60).nullable().optional(),
        extra_trip_cents: z.number().int().min(0).max(5000).optional(),
      }).optional(),
    }).parse(req.body);
    return { user: updateUser(db, u.id, body) };
  });
  const cred = z.object({ email: z.string().email().max(200), password: z.string().min(8).max(200), display_name: z.string().max(60).optional() });
  app.post('/api/auth/register', async (req, reply) => {
    const body = cred.parse(req.body);
    const u = register(db, currentUser(req), body.email, body.password, body.display_name);
    const old = req.cookies[COOKIE]; if (old) deleteSession(db, old);
    setSession(reply, createSession(db, u.id));
    return { user: u };
  });
  app.post('/api/auth/login', async (req, reply) => {
    const body = cred.parse(req.body);
    const u = login(db, currentUser(req), body.email, body.password);
    const old = req.cookies[COOKIE]; if (old) deleteSession(db, old);
    setSession(reply, createSession(db, u.id));
    return { user: u };
  });
  app.post('/api/auth/logout', async (req, reply) => {
    const t = req.cookies[COOKIE];
    if (t) deleteSession(db, t);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  // ---------- favourites ----------
  app.put('/api/favourites/:productId', async (req, reply) => {
    const u = ensureUser(req, reply);
    const { productId } = z.object({ productId: z.coerce.number().int().positive() }).parse(req.params);
    if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(productId)) return reply.status(404).send({ error: 'not_found' });
    db.prepare('INSERT OR IGNORE INTO favourites (user_id, product_id, created_at) VALUES (?, ?, ?)').run(u.id, productId, new Date().toISOString());
    return { ok: true };
  });
  app.delete('/api/favourites/:productId', async (req, reply) => {
    const u = ensureUser(req, reply);
    const { productId } = z.object({ productId: z.coerce.number().int().positive() }).parse(req.params);
    db.prepare('DELETE FROM favourites WHERE user_id = ? AND product_id = ?').run(u.id, productId);
    return { ok: true };
  });
  app.get('/api/favourites', async (req, reply) => {
    const u = ensureUser(req, reply);
    const favs = db.prepare(`SELECT p.id, p.name, p.size_text, p.min_price_cents AS price_cents, p.retailer_count, op.image_small_url AS image_url
      FROM favourites f JOIN products p ON p.id = f.product_id LEFT JOIN off_products op ON op.code = p.off_code WHERE f.user_id = ? ORDER BY f.created_at DESC`).all(u.id) as { id: number }[];
    const changes = prices.priceChanges(db, favs.map((f) => f.id), 7);
    return favs.map((f) => ({ ...f, price_changes: changes[f.id] ?? [] }));
  });

  // ---------- recipes ----------
  const recipeBody = z.object({
    name: z.string().trim().min(1).max(120),
    servings: z.coerce.number().int().min(1).max(50).optional(),
    instructions: z.string().max(8000).nullish(),
    items: z.array(z.object({ text: z.string().max(160), product_id: z.number().int().positive().nullish(), packs: z.number().int().min(1).max(20).optional() })).max(60),
  });
  const ownRecipe = (req: FastifyRequest, reply: FastifyReply) => {
    const u = ensureUser(req, reply);
    const { id } = listParam.parse(req.params);
    if (!recipes.ownsRecipe(db, u.id, id)) { reply.status(404).send({ error: 'not_found' }); return null; }
    return { u, id };
  };
  app.get('/api/recipes', async (req, reply) => recipes.listRecipes(db, ensureUser(req, reply).id));
  app.post('/api/recipes', async (req, reply) => {
    const u = ensureUser(req, reply);
    const id = recipes.saveRecipe(db, u.id, recipeBody.parse(req.body));
    return recipes.getRecipe(db, id);
  });
  app.get('/api/recipes/:id', async (req, reply) => { const o = ownRecipe(req, reply); return o && recipes.getRecipe(db, o.id); });
  app.put('/api/recipes/:id', async (req, reply) => {
    const o = ownRecipe(req, reply); if (!o) return;
    recipes.saveRecipe(db, o.u.id, recipeBody.parse(req.body), o.id);
    return recipes.getRecipe(db, o.id);
  });
  app.delete('/api/recipes/:id', async (req, reply) => { const o = ownRecipe(req, reply); if (!o) return; recipes.deleteRecipe(db, o.id); return { ok: true }; });
  // several recipes at once (a week menu) on one list; the same product is merged into one line
  app.post('/api/recipes/plan', async (req, reply) => {
    const u = ensureUser(req, reply);
    const body = z.object({ recipe_ids: z.array(z.string().uuid()).min(1).max(14), name: z.string().max(80).optional(), retailer: z.string().max(20).optional() }).parse(req.body);
    if (!body.recipe_ids.every((id) => recipes.ownsRecipe(db, u.id, id))) return reply.status(404).send({ error: 'not_found' });
    const listId = (lists.createList(db, u.id, body.name?.trim() || 'Weekmenu') as unknown as { id: string }).id;
    let added = 0;
    for (const id of body.recipe_ids) added += recipes.recipeToList(db, id, listId, body.retailer);
    return { list_id: listId, added };
  });
  app.post('/api/recipes/:id/to-list', async (req, reply) => {
    const o = ownRecipe(req, reply); if (!o) return;
    const body = z.object({ list_id: z.string().uuid().optional(), retailer: z.string().max(20).optional() }).parse(req.body ?? {});
    let listId = body.list_id;
    if (listId && !lists.ownsList(db, o.u.id, listId)) return reply.status(404).send({ error: 'list_not_found' });
    if (!listId) {
      const name = (db.prepare('SELECT name FROM recipes WHERE id = ?').get(o.id) as { name: string }).name;
      listId = (lists.createList(db, o.u.id, name) as unknown as { id: string }).id;
    }
    const added = recipes.recipeToList(db, o.id, listId, body.retailer);
    return { list_id: listId, added };
  });

  // ---------- lists ----------
  const listParam = z.object({ id: z.string().uuid() });
  const mustOwn = (req: FastifyRequest, reply: FastifyReply) => {
    const u = ensureUser(req, reply);
    const { id } = listParam.parse(req.params);
    if (!lists.ownsList(db, u.id, id)) { reply.status(404).send({ error: 'not_found' }); return null; }
    return { u, id };
  };
  app.get('/api/lists', async (req, reply) => lists.listLists(db, ensureUser(req, reply).id));
  app.post('/api/lists', async (req, reply) => {
    const u = ensureUser(req, reply);
    const { name } = z.object({ name: z.string().min(1).max(80) }).parse(req.body);
    return lists.createList(db, u.id, name);
  });
  app.get('/api/lists/:id', async (req, reply) => {
    const o = mustOwn(req, reply); if (!o) return reply;
    return lists.getList(db, o.u.id, o.id);
  });
  app.patch('/api/lists/:id', async (req, reply) => {
    const o = mustOwn(req, reply); if (!o) return reply;
    const { name } = z.object({ name: z.string().min(1).max(80) }).parse(req.body);
    lists.renameList(db, o.id, name);
    return lists.getList(db, o.u.id, o.id);
  });
  app.delete('/api/lists/:id', async (req, reply) => {
    const o = mustOwn(req, reply); if (!o) return reply;
    lists.deleteList(db, o.id);
    return { ok: true };
  });
  app.post('/api/lists/:id/items', async (req, reply) => {
    const o = mustOwn(req, reply); if (!o) return reply;
    const body = z.object({ product_id: z.number().int().positive().optional(), free_text: z.string().min(1).max(120).optional(), quantity: z.number().int().min(1).max(99).optional() })
      .refine((b) => b.product_id || b.free_text, 'product_id or free_text required').parse(req.body);
    try { lists.addItem(db, o.id, body); } catch (e) { return reply.status(404).send({ error: (e as Error).message }); }
    return lists.getList(db, o.u.id, o.id);
  });
  app.patch('/api/lists/:id/items/:itemId', async (req, reply) => {
    const o = mustOwn(req, reply); if (!o) return reply;
    const { itemId } = z.object({ itemId: z.string().uuid() }).parse({ itemId: (req.params as { itemId: string }).itemId });
    const body = z.object({ quantity: z.number().int().min(1).max(99).optional(), checked: z.boolean().optional(), product_id: z.number().int().positive().nullable().optional() }).parse(req.body);
    lists.updateItem(db, o.id, itemId, body);
    return lists.getList(db, o.u.id, o.id);
  });
  app.delete('/api/lists/:id/items/:itemId', async (req, reply) => {
    const o = mustOwn(req, reply); if (!o) return reply;
    const { itemId } = z.object({ itemId: z.string().uuid() }).parse({ itemId: (req.params as { itemId: string }).itemId });
    lists.deleteItem(db, o.id, itemId);
    return lists.getList(db, o.u.id, o.id);
  });
  app.get('/api/lists/:id/optimize', async (req, reply) => {
    const o = mustOwn(req, reply); if (!o) return reply;
    const q = z.object({ retailers: z.string().optional(), extra_trip_cents: z.coerce.number().int().min(0).max(5000).optional(), equivalents: z.enum(['0', '1']).optional() }).parse(req.query);
    return lists.optimizeList(db, o.u.id, o.id, { retailers: q.retailers?.split(',').filter(Boolean), extraTripCents: q.extra_trip_cents, equivalents: q.equivalents !== '0' });
  });

  // ---------- stores & navigation ----------
  app.get('/api/stores', async (req) => {
    const q = z.object({ retailer: z.string().max(20).optional(), q: z.string().max(60).optional(),
      lat: z.coerce.number().min(-90).max(90).optional(), lon: z.coerce.number().min(-180).max(180).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional() }).parse(req.query);
    return stores.listStores(db, q);
  });
  app.post('/api/stores', async (req, reply) => {
    const u = ensureUser(req, reply);
    const body = z.object({ retailer_id: z.string().max(20), name: z.string().min(2).max(100), street: z.string().max(120).optional(), city: z.string().min(2).max(80), postcode: z.string().max(10).optional() }).parse(req.body);
    try { return stores.createStore(db, u.id, body); } catch (e) { return reply.status(400).send({ error: (e as Error).message }); }
  });
  app.get('/api/stores/chains-near', async (req) => {
    const q = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180), km: z.coerce.number().min(0.5).max(25).optional() }).parse(req.query);
    return stores.chainsNear(db, q.lat, q.lon, q.km);
  });
  const storeParam = z.object({ id: z.string().uuid() });
  app.get('/api/stores/:id', async (req, reply) => {
    const { id } = storeParam.parse(req.params);
    const s = stores.getStore(db, id);
    if (!s) return reply.status(404).send({ error: 'not_found' });
    return s;
  });
  app.post('/api/stores/:id/zones', async (req, reply) => {
    const u = ensureUser(req, reply);
    const { id } = storeParam.parse(req.params);
    if (!stores.getStore(db, id)) return reply.status(404).send({ error: 'not_found' });
    const body = z.object({ label: z.string().min(1).max(40), kind: z.enum(['aisle', 'department', 'entrance', 'checkout']), x: z.number(), y: z.number(), w: z.number(), h: z.number() }).parse(req.body);
    stores.addZone(db, u.id, id, body);
    return stores.getStore(db, id);
  });
  app.delete('/api/stores/:id/zones/:zoneId', async (req, reply) => {
    ensureUser(req, reply);
    const { id, zoneId } = z.object({ id: z.string().uuid(), zoneId: z.string().uuid() }).parse(req.params);
    stores.deleteZone(db, id, zoneId);
    return stores.getStore(db, id);
  });
  app.get('/api/stores/:id/locations', async (req) => {
    const { id } = storeParam.parse(req.params);
    const { products } = z.object({ products: z.string().regex(/^\d+(,\d+)*$/) }).parse(req.query);
    return stores.productLocations(db, id, products.split(',').map(Number).slice(0, 200));
  });
  app.post('/api/stores/:id/locations', async (req, reply) => {
    const u = ensureUser(req, reply);
    const { id } = storeParam.parse(req.params);
    if (!stores.getStore(db, id)) return reply.status(404).send({ error: 'not_found' });
    const body = z.object({ product_id: z.number().int().positive(), zone_id: z.string().uuid().nullable().optional(), aisle: z.string().max(20).optional(), shelf: z.string().max(40).optional(), note: z.string().max(200).optional() })
      .refine((b) => b.zone_id || b.aisle, 'zone_id or aisle required').parse(req.body);
    try { return { id: stores.addLocation(db, u.id, id, body) }; } catch (e) { return reply.status(400).send({ error: (e as Error).message }); }
  });
  app.post('/api/locations/:id/vote', async (req, reply) => {
    const u = ensureUser(req, reply);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { vote } = z.object({ vote: z.union([z.literal(1), z.literal(-1)]) }).parse(req.body);
    if (!db.prepare('SELECT 1 FROM product_locations WHERE id = ?').get(id)) return reply.status(404).send({ error: 'not_found' });
    stores.vote(db, u.id, id, vote);
    return { ok: true };
  });
  app.get('/api/stores/:id/route', async (req, reply) => {
    const u = ensureUser(req, reply);
    const { id } = storeParam.parse(req.params);
    const { list } = z.object({ list: z.string().uuid() }).parse(req.query);
    const l = lists.getList(db, u.id, list) as { items: { id: string; product_id: number | null; product_name: string | null; checked: number }[] } | null;
    if (!l) return reply.status(404).send({ error: 'list_not_found' });
    const r = stores.planRoute(db, id, l.items.filter((i) => i.product_id && !i.checked).map((i) => ({ item_id: i.id, product_id: i.product_id!, name: i.product_name })));
    if (!r) return reply.status(404).send({ error: 'not_found' });
    return r;
  });

  // ---------- assistant ----------
  const usage = new Map<string, { n: number; day: string }>();
  const DAILY_LIMIT = Number(process.env.ASSISTANT_DAILY_LIMIT ?? 40);
  app.post('/api/assistant', async (req, reply) => {
    const u = ensureUser(req, reply);
    const body = z.object({
      messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(2000) })).min(1).max(20),
      lang: z.enum(['nl', 'en']).optional(),
    }).parse(req.body);
    const provider = getProvider();
    if (provider.name !== 'local') {
      const day = new Date().toISOString().slice(0, 10);
      const cur = usage.get(u.id);
      const n = cur && cur.day === day ? cur.n : 0;
      if (n >= DAILY_LIMIT) return reply.status(429).send({ error: 'daily_limit' });
      usage.set(u.id, { n: n + 1, day });
    }
    return provider.reply({ db, userId: u.id, lang: body.lang ?? (u.lang as 'nl' | 'en') }, body.messages as AssistantMessage[]);
  });

  // ---------- web app ----------
  const webDist = join(REPO_ROOT, 'apps', 'web', 'dist');
  if (opts.serveWeb !== false && existsSync(webDist)) {
    app.register(fastifyStatic, { root: webDist, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) return reply.status(404).send({ error: 'not_found' });
      return reply.sendFile('index.html');
    });
  }
  return app;
}
