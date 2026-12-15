/** Full ingestion: retailers → Open Food Facts → Checkjebon prices → product build. */
import { openDb } from '../db/index.js';
import { upsertRetailers } from './retailers.js';
import { importOpenFoodFacts } from './openfoodfacts.js';
import { importCheckjebon } from './checkjebon.js';
import { buildProducts } from './build.js';
import { importStores } from './stores.js';

const args = new Set(process.argv.slice(2));
const db = openDb();
const t0 = Date.now();
upsertRetailers(db);
if (!args.has('--skip-off')) await importOpenFoodFacts(db, undefined, args.has('--refresh-off'));
if (!args.has('--skip-prices')) importCheckjebon(db, { historyDays: Number(process.env.HISTORY_DAYS ?? 21) });
buildProducts(db);
importStores(db);
db.exec('ANALYZE');
console.log(`[ingest] done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
db.close();
