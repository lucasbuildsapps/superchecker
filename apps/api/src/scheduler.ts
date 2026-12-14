import { assignCategories } from './ingest/build.js';
/**
 * In-process data refresh for single-server deployments:
 *  - on boot, if the database has no products, run the full ingest;
 *  - every day at ~08:30 Europe/Amsterdam, refresh prices (Checkjebon publishes ~07:00);
 *  - on the 1st of each month, refresh Open Food Facts too.
 * Runs in a child process so the API stays responsive.
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT, type DB } from './db/index.js';

let running = false;

function runIngest(args: string[], log: (m: string) => void) {
  if (running) return;
  running = true;
  log(`[scheduler] ingest ${args.join(' ')} starting`);
  const child = spawn(process.execPath, ['--import', 'tsx', join(REPO_ROOT, 'apps/api/src/ingest/run.ts'), ...args], { stdio: 'inherit', env: process.env });
  child.on('exit', (code) => { running = false; log(`[scheduler] ingest finished with code ${code}`); });
}

function amsterdamNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit', day: '2-digit', hour12: false }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { hour: get('hour'), minute: get('minute'), day: get('day') };
}

export function startScheduler(db: DB, log: (m: string) => void = console.log) {
  if (process.env.DISABLE_SCHEDULER === '1') return;
  const count = (db.prepare('SELECT COUNT(*) c FROM products').get() as { c: number }).c;
  if (!count) runIngest([], log);
  else if (!(db.prepare('SELECT 1 FROM products WHERE category_id IS NOT NULL LIMIT 1').get())) {
    // database from an older version: fill in categories once (takes a few seconds)
    setTimeout(() => { try { assignCategories(db); log('[scheduler] categories assigned'); } catch (e) { log(`[scheduler] categories failed: ${e}`); } }, 2000).unref();
  }
  let lastRun = '';
  setInterval(() => {
    const now = amsterdamNow();
    const key = new Date().toISOString().slice(0, 10);
    if (now.hour === 8 && now.minute >= 30 && lastRun !== key) {
      lastRun = key;
      runIngest(now.day === 1 ? ['--refresh-off'] : ['--skip-off'], log);
    }
  }, 60_000).unref();
}
