import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import type { DB } from '../db/index.js';
import { nowIso } from '../db/index.js';

const SESSION_DAYS = 180;

export interface User { id: string; email: string | null; display_name: string | null; lang: string; prefs: Record<string, unknown>; created_at: string }

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(pw, Buffer.from(saltB64, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

const sha = (t: string) => createHash('sha256').update(t).digest('hex');

function rowToUser(r: Record<string, unknown> | undefined): User | null {
  if (!r) return null;
  return { id: r.id as string, email: (r.email as string) ?? null, display_name: (r.display_name as string) ?? null, lang: (r.lang as string) ?? 'nl',
    prefs: JSON.parse((r.prefs as string) || '{}'), created_at: r.created_at as string };
}

export function userFromToken(db: DB, token: string | undefined): User | null {
  if (!token) return null;
  const r = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(token), nowIso());
  return rowToUser(r as Record<string, unknown> | undefined);
}

export function createSession(db: DB, userId: string): string {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha(token), userId, nowIso(), expires);
  return token;
}

export function deleteSession(db: DB, token: string) {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
}

export function createAnonymousUser(db: DB, lang = 'nl'): User {
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, lang, created_at) VALUES (?, ?, ?)').run(id, lang, nowIso());
  return getUser(db, id)!;
}

export function getUser(db: DB, id: string): User | null {
  return rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined);
}

export class AuthError extends Error { constructor(public code: string, public status = 400) { super(code); } }

/** Register: upgrades the current anonymous user (keeping lists/favourites) or creates a new user. */
export function register(db: DB, current: User | null, email: string, password: string, displayName?: string): User {
  const e = email.trim().toLowerCase();
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(e)) throw new AuthError('email_taken', 409);
  const hash = hashPassword(password);
  if (current && !current.email) {
    db.prepare('UPDATE users SET email = ?, password_hash = ?, display_name = ? WHERE id = ?').run(e, hash, displayName ?? null, current.id);
    return getUser(db, current.id)!;
  }
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, email, password_hash, display_name, lang, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, e, hash, displayName ?? null, current?.lang ?? 'nl', nowIso());
  return getUser(db, id)!;
}

/** Login: if the device had an anonymous user with data, merge it into the account. */
export function login(db: DB, current: User | null, email: string, password: string): User {
  const r = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as Record<string, unknown> | undefined;
  if (!r || !r.password_hash || !verifyPassword(password, r.password_hash as string)) throw new AuthError('invalid_credentials', 401);
  if (current && !current.email && current.id !== r.id) {
    db.transaction(() => {
      db.prepare('UPDATE lists SET user_id = ? WHERE user_id = ?').run(r.id, current.id);
      db.prepare('INSERT OR IGNORE INTO favourites (user_id, product_id, created_at) SELECT ?, product_id, created_at FROM favourites WHERE user_id = ?').run(r.id, current.id);
      db.prepare('DELETE FROM users WHERE id = ?').run(current.id);
    })();
  }
  return rowToUser(r)!;
}

export function updateUser(db: DB, id: string, patch: { lang?: string; display_name?: string; prefs?: Record<string, unknown> }) {
  if (patch.lang) db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(patch.lang, id);
  if (patch.display_name !== undefined) db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(patch.display_name, id);
  if (patch.prefs) {
    const cur = getUser(db, id)!.prefs;
    db.prepare('UPDATE users SET prefs = ? WHERE id = ?').run(JSON.stringify({ ...cur, ...patch.prefs }), id);
  }
  return getUser(db, id)!;
}
