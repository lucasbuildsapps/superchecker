// Starts the API on a throwaway copy of the database so e2e runs never touch real user data.
import { copyFileSync, existsSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
const src = 'data/mandje.db', dst = 'data/e2e.db';
if (!existsSync(src)) { console.error('Run `npm run ingest` first'); process.exit(1); }
for (const f of [dst, dst + '-wal', dst + '-shm']) rmSync(f, { force: true });
spawn('node', ['-e', `require('./apps/api/node_modules/better-sqlite3')('${src}').exec('PRAGMA wal_checkpoint(TRUNCATE)')`], { stdio: 'inherit' }).on('exit', () => {
  copyFileSync(src, dst);
  spawn('npx', ['tsx', 'apps/api/src/server.ts'], { stdio: 'inherit', env: { ...process.env, MANDJE_DB: dst, PORT: '8799' } });
});
