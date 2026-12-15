import Database from 'better-sqlite3';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = join(here, '..', '..', '..', '..');
export const DATA_DIR = process.env.MANDJE_DATA_DIR ?? join(REPO_ROOT, 'data');
export const DEFAULT_DB_PATH = process.env.MANDJE_DB ?? join(DATA_DIR, 'mandje.db');

export type DB = Database.Database;

export function openDb(path = DEFAULT_DB_PATH): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 15000'); // ingestion may run while the API serves requests
  db.exec(readFileSync(join(here, 'schema.sql'), 'utf8'));
  migrate(db);
  return db;
}

export const nowIso = () => new Date().toISOString();

/** Additive migrations for databases created by older versions. */
function migrate(db: Database.Database) {
  const cols = (t: string) => new Set((db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name));
  if (!cols('off_products').has('match_key_name')) db.exec('ALTER TABLE off_products ADD COLUMN match_key_name TEXT');
  if (!cols('products').has('category_id')) db.exec('ALTER TABLE products ADD COLUMN category_id TEXT');
  // indexes on columns that older databases got through ALTER TABLE: always ensure them (fresh databases too)
  db.exec('CREATE INDEX IF NOT EXISTS off_match_key_name ON off_products(match_key_name); CREATE INDEX IF NOT EXISTS products_category ON products(category_id);');
}
