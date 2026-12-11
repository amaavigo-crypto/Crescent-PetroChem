// One-time / maintenance CLI. Run on the server from source-current/:
//   npm run setup                       -> create first admin (vishal.shah) + set its password
//   npm run setup -- --import-catalog   -> also import the original catalogue (4 products, 50 grades)
//   npm run setup -- --reset-password <username>   -> set a new password for an admin
// Password is read from a hidden prompt (or ADMIN_PASSWORD env var for automation).
import { existsSync } from 'node:fs';
import readline from 'node:readline';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
if (existsSync('.env')) process.loadEnvFile('.env');

const { createDatabase } = await import('./mysql-d1.mjs');
const { LocalBucket } = await import('./local-bucket.mjs');
const mod = await import('../dist/server/index.js');
const worker = mod.default, passwordHash = mod.passwordHash;

const args = process.argv.slice(2);
const db = createDatabase();
const token = crypto.randomBytes(32).toString('hex');
const env = {
  DB: db,
  BUCKET: new LocalBucket(process.env.STORAGE_DIR || path.join(root, 'storage')),
  INITIAL_ADMIN_EMAIL: process.env.INITIAL_ADMIN_EMAIL || '',
  ADMIN_BOOTSTRAP_TOKEN: token,
  CATALOG_IMPORT_TOKEN: token,
};

function ask(question, hidden) {
  if (process.env.ADMIN_PASSWORD) return Promise.resolve(process.env.ADMIN_PASSWORD);
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a); });
  });
}

async function askPassword() {
  for (;;) {
    const p1 = await ask('New password (12-128 chars): ', true);
    if (p1.length < 12 || p1.length > 128) { console.log('Password must be 12-128 characters.'); if (process.env.ADMIN_PASSWORD) process.exit(1); continue; }
    if (process.env.ADMIN_PASSWORD) return p1;
    const p2 = await ask('Repeat password: ', true);
    if (p1 === p2) return p1;
    console.log('Passwords do not match.');
  }
}

async function call(pathname, header) {
  const res = await worker.fetch(new Request('http://localhost/api/admin' + pathname, { method: 'POST', headers: { [header]: token } }), env);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${pathname}: ${res.status} ${JSON.stringify(data)}`);
  return data;
}

try {
  const resetIdx = args.indexOf('--reset-password');
  if (resetIdx >= 0) {
    const username = String(args[resetIdx + 1] || '').toLowerCase();
    const user = await db.prepare('SELECT id FROM admin_users WHERE username=?').bind(username).first();
    if (!user) throw new Error(`No admin user "${username}"`);
    const hash = await passwordHash(await askPassword());
    await db.batch([
      db.prepare('UPDATE admin_users SET password_hash=?,must_change=0,active=1,updated_at=? WHERE id=?').bind(hash, Date.now(), user.id),
      db.prepare('DELETE FROM admin_sessions WHERE user_id=?').bind(user.id),
      db.prepare('INSERT INTO admin_audit(id,actor_id,actor_name,action,target,created_at) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(), null, 'server-cli', 'password_reset_cli', username, Date.now()),
    ]);
    console.log(`Password updated for ${username}. Existing sessions signed out.`);
  } else {
    const boot = await call('/bootstrap', 'X-Bootstrap-Token');
    if (boot.created) console.log('Created first admin account: vishal.shah (super_admin)');
    else console.log('Admin accounts already exist — bootstrap skipped.');

    const pending = await db.prepare("SELECT id,username FROM admin_users WHERE role='super_admin' AND password_hash IS NULL LIMIT 1").first();
    if (pending) {
      console.log(`Set the password for ${pending.username}:`);
      const hash = await passwordHash(await askPassword());
      await db.prepare('UPDATE admin_users SET password_hash=?,must_change=0,updated_at=? WHERE id=? AND password_hash IS NULL').bind(hash, Date.now(), pending.id).run();
      console.log(`Password set. Log in at https://<your-domain>/admin as ${pending.username}`);
    }

    if (args.includes('--import-catalog')) {
      const r = await call('/catalog/import-initial', 'X-Catalog-Import-Token');
      console.log('Catalogue import:', JSON.stringify(r));
    }
  }
} catch (e) {
  console.error('Setup failed:', e.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
