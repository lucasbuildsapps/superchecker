/**
 * Price ingestion from the Checkjebon open dataset (MIT licence,
 * https://github.com/supermarkt/checkjebon). The dataset is a daily snapshot of
 * shelf prices published on Dutch supermarket websites.
 *
 * We read the dataset's git history so that every price carries the date the
 * source observed it, and so that we get real price history.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { DB } from '../db/index.js';
import { nowIso, REPO_ROOT } from '../db/index.js';
import { parseSizeFromNameOrField, unitPrice } from '../lib/units.js';

const REPO_URL = 'https://github.com/supermarkt/checkjebon';
const FILE = 'data/supermarkets.json';
export const SOURCE_ID = 'checkjebon';

interface RawRetailer { n: string; c: string; u: string; d: { n: string; l: string; p: number; s?: string }[] }

function git(dir: string, args: string[], maxBuffer = 64 * 1024 * 1024) {
  return execFileSync('git', ['-C', dir, ...args], { maxBuffer, encoding: 'utf8' });
}

export function syncRepo(cacheDir = join(REPO_ROOT, 'data', 'raw', 'checkjebon')): string {
  if (!existsSync(join(cacheDir, '.git'))) {
    mkdirSync(cacheDir, { recursive: true });
    execFileSync('git', ['clone', '--quiet', '--filter=blob:none', '--no-checkout', '--depth', '60', REPO_URL, cacheDir], { stdio: 'inherit' });
  } else {
    git(cacheDir, ['fetch', '--quiet', '--depth', '60', 'origin']);
    git(cacheDir, ['reset', '--quiet', '--soft', 'FETCH_HEAD']);
  }
  return cacheDir;
}

/** Snapshots of the price file, newest first: [{hash, date}] */
export function listSnapshots(dir: string, limit: number) {
  const out = git(dir, ['log', `-n${limit}`, '--format=%H %cI', 'HEAD', '--', FILE]).trim();
  return out.split('\n').filter(Boolean).map((l) => {
    const [hash, date] = l.split(' ');
    return { hash, date };
  });
}

function readSnapshot(dir: string, hash: string): RawRetailer[] {
  return JSON.parse(git(dir, ['show', `${hash}:${FILE}`], 256 * 1024 * 1024));
}

/**
 * Import: the newest snapshot defines current offers; older snapshots add history.
 * Only price *changes* are stored in offer_prices, plus the first point.
 */
export function importCheckjebon(db: DB, opts: { historyDays?: number; dir?: string } = {}) {
  const dir = opts.dir ?? syncRepo();
  const snaps = listSnapshots(dir, (opts.historyDays ?? 21) + 1);
  if (!snaps.length) throw new Error('No Checkjebon snapshots found');
  const newest = snaps[0];
  const now = nowIso();
  console.log(`[checkjebon] newest snapshot ${newest.date} (${newest.hash.slice(0, 8)}), ${snaps.length} snapshots`);

  db.prepare(`INSERT INTO data_sources (id, name, url, license, collection_method, description)
    VALUES (?, 'Checkjebon open price data', ?, 'MIT', 'open_dataset',
     'Daily snapshot of shelf prices published on Dutch supermarket websites, collected by the Checkjebon.nl project.')
    ON CONFLICT(id) DO NOTHING`).run(SOURCE_ID, REPO_URL);

  const retailerIds = new Set((db.prepare('SELECT id FROM retailers').all() as { id: string }[]).map((r) => r.id));

  const upsertOffer = db.prepare(`INSERT INTO offers
    (retailer_id, retailer_ref, url, name, size_text, size_value, size_unit, size_approx, price_cents, unit_price_cents, unit_basis,
     source_id, verification, observed_at, first_seen_at, last_seen_at, active)
    VALUES (@retailer_id, @ref, @url, @name, @size_text, @size_value, @size_unit, @approx, @price, @unit_price, @unit_basis,
     '${SOURCE_ID}', 'third_party', @observed, @observed, @observed, 1)
    ON CONFLICT(retailer_id, retailer_ref) DO UPDATE SET
      url=excluded.url, name=excluded.name, size_text=excluded.size_text, size_value=excluded.size_value, size_unit=excluded.size_unit,
      size_approx=excluded.size_approx, price_cents=excluded.price_cents, unit_price_cents=excluded.unit_price_cents,
      unit_basis=excluded.unit_basis, observed_at=excluded.observed_at, last_seen_at=excluded.last_seen_at, active=1
    RETURNING id`);
  const findOffer = db.prepare('SELECT id FROM offers WHERE retailer_id = ? AND retailer_ref = ?');
  const lastPrice = db.prepare('SELECT price_cents FROM offer_prices WHERE offer_id = ? AND observed_on < ? ORDER BY observed_on DESC LIMIT 1');
  const insPrice = db.prepare('INSERT OR IGNORE INTO offer_prices (offer_id, observed_on, price_cents, source_id) VALUES (?, ?, ?, ?)');

  // 1) Current offers from the newest snapshot.
  const current = readSnapshot(dir, newest.hash);
  const counts: Record<string, number> = {};
  db.transaction(() => {
    db.prepare('UPDATE offers SET active = 0 WHERE source_id = ?').run(SOURCE_ID);
    for (const r of current) {
      if (!retailerIds.has(r.n)) continue;
      counts[r.n] = 0;
      for (const p of r.d) {
        if (!p.n || typeof p.p !== 'number' || !(p.p > 0) || !p.l) continue;
        const size = parseSizeFromNameOrField(p.s, p.n);
        const priceCents = Math.round(p.p * 100);
        const up = unitPrice(priceCents, size);
        upsertOffer.get({
          retailer_id: r.n, ref: p.l, url: r.u ? r.u + p.l : null, name: p.n.trim(), size_text: p.s || null,
          size_value: size?.value ?? null, size_unit: size?.unit ?? null, approx: size?.approximate ? 1 : 0,
          price: priceCents, unit_price: up?.cents ?? null, unit_basis: up?.basis ?? null, observed: newest.date,
        });
        counts[r.n]++;
      }
    }
  })();
  console.log('[checkjebon] current offers per retailer', counts);

  // 2) History, oldest first so "only store changes" works.
  for (const snap of [...snaps].reverse()) {
    const day = snap.date.slice(0, 10);
    const data = snap.hash === newest.hash ? current : readSnapshot(dir, snap.hash);
    let n = 0;
    db.transaction(() => {
      for (const r of data) {
        if (!retailerIds.has(r.n)) continue;
        for (const p of r.d) {
          if (!p.l || typeof p.p !== 'number' || !(p.p > 0)) continue;
          const o = findOffer.get(r.n, p.l) as { id: number } | undefined;
          if (!o) continue;
          const cents = Math.round(p.p * 100);
          const prev = lastPrice.get(o.id, day) as { price_cents: number } | undefined;
          if (!prev || prev.price_cents !== cents) { insPrice.run(o.id, day, cents, SOURCE_ID); n++; }
        }
      }
    })();
    console.log(`[checkjebon] history ${day}: ${n} price points`);
  }

  // Retailer coverage
  const setCov = db.prepare(`UPDATE retailers SET coverage_status = CASE WHEN ? > 0 THEN 'prices' ELSE 'no_data' END,
    price_source_id = CASE WHEN ? > 0 THEN '${SOURCE_ID}' ELSE NULL END WHERE id = ?`);
  for (const id of retailerIds) {
    const c = (db.prepare('SELECT COUNT(*) c FROM offers WHERE retailer_id = ? AND active = 1').get(id) as { c: number }).c;
    setCov.run(c, c, id);
  }
  const total = (db.prepare('SELECT COUNT(*) c FROM offers WHERE active = 1').get() as { c: number }).c;
  db.prepare('UPDATE data_sources SET last_import_at = ?, data_as_of = ?, record_count = ? WHERE id = ?').run(now, newest.date, total, SOURCE_ID);
  return { snapshot: newest, total };
}
