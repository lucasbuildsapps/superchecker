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
  return db;
}

export const nowIso = () => new Date().toISOString();
