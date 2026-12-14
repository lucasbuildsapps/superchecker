import { openDb } from './db/index.js';
import { buildApp } from './app.js';

const db = openDb();
const count = (db.prepare('SELECT COUNT(*) c FROM products').get() as { c: number }).c;
if (!count) console.warn('[mandje] database is empty — run `npm run ingest` first');
const app = buildApp(db, { logger: true });
const port = Number(process.env.PORT ?? 8787);
await app.listen({ port, host: process.env.HOST ?? '0.0.0.0' });
