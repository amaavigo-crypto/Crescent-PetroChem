// Production HTTP server for a normal Linux host (PM2 + nginx + MySQL).
// Runs the unmodified Worker bundle (dist/server/index.js) with:
//   DB     -> MySQL (server/mysql-d1.mjs)
//   BUCKET -> private files on disk (server/local-bucket.mjs)
// and replaces the ChatGPT Sites identity headers with a per-browser device cookie.
import http from 'node:http';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
if (existsSync('.env')) process.loadEnvFile('.env');

const { createDatabase } = await import('./mysql-d1.mjs');
const { LocalBucket } = await import('./local-bucket.mjs');
const worker = (await import('../dist/server/index.js')).default;

for (const k of ['DB_USER', 'DB_PASSWORD', 'DB_NAME', 'STORAGE_DIR']) {
  if (!process.env[k]) { console.error(`Missing ${k} in .env`); process.exit(1); }
}

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const TRUST_PROXY = process.env.TRUST_PROXY !== '0';
const MAX_BODY = Number(process.env.MAX_BODY_MB || 25) * 1024 * 1024;
const DEVICE_COOKIE = 'crescent_device';

const db = createDatabase();
const env = {
  DB: db,
  BUCKET: new LocalBucket(process.env.STORAGE_DIR),
  INITIAL_ADMIN_EMAIL: process.env.INITIAL_ADMIN_EMAIL || '',
  // Bootstrap / catalogue-import HTTP endpoints stay disabled in production;
  // use `npm run setup` on the server instead.
};

// Extra per-IP brute-force guard for admin login (device cookies can be discarded).
const loginFailures = new Map();
const LOGIN_WINDOW = 15 * 60 * 1000, LOGIN_MAX = 10;
function loginBlocked(ip) {
  const e = loginFailures.get(ip);
  if (!e) return false;
  if (Date.now() - e.start > LOGIN_WINDOW) { loginFailures.delete(ip); return false; }
  return e.count >= LOGIN_MAX;
}
function loginFailed(ip) {
  const e = loginFailures.get(ip);
  if (!e || Date.now() - e.start > LOGIN_WINDOW) loginFailures.set(ip, { start: Date.now(), count: 1 });
  else e.count++;
}
setInterval(() => { const now = Date.now(); for (const [k, e] of loginFailures) if (now - e.start > LOGIN_WINDOW) loginFailures.delete(k); }, 60000).unref();

function clientIp(req) {
  if (TRUST_PROXY) {
    const real = req.headers['x-real-ip'];
    if (typeof real === 'string' && real) return real.trim();
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd) return fwd.split(',').pop().trim();
  }
  return req.socket.remoteAddress || '';
}

function readCookie(header, name) {
  for (const part of (header || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) { const e = new Error('Payload too large'); e.status = 413; throw e; }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function send(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/__health') {
      await db.prepare('SELECT 1 AS ok').first();
      return send(res, 200, 'ok');
    }

    const ip = clientIp(req);
    const isLogin = req.method === 'POST' && req.url.split('?')[0] === '/api/admin/login';
    if (isLogin && loginBlocked(ip)) {
      res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ error: 'Too many attempts. Please try again after 15 minutes.' }));
    }

    const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const proto = TRUST_PROXY && fwdProto === 'https' ? 'https' : (req.socket.encrypted ? 'https' : 'http');
    const host = req.headers.host || `localhost:${PORT}`;

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      const key = k.toLowerCase();
      // Never trust identity/IP headers from the public Internet.
      if (key.startsWith('oai-') || key.startsWith('cf-')) continue;
      if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    }

    // Per-browser device id replaces the ChatGPT Sites user id.
    let device = readCookie(req.headers.cookie, DEVICE_COOKIE);
    let newDevice = null;
    if (!device || !/^[a-f0-9]{32}$/.test(device)) {
      device = crypto.randomBytes(16).toString('hex');
      newDevice = `${DEVICE_COOKIE}=${device}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${proto === 'https' ? '; Secure' : ''}`;
    }
    headers.set('oai-authenticated-user-id', 'device-' + device);
    headers.set('cf-connecting-ip', ip);

    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const body = hasBody ? await readBody(req) : null;
    const request = new Request(`${proto}://${host}${req.url}`, {
      method: req.method,
      headers,
      ...(hasBody && body.length ? { body } : {}),
    });

    const out = await worker.fetch(request, env);
    if (isLogin) { if (out.status === 401) loginFailed(ip); else if (out.ok) loginFailures.delete(ip); }

    const outHeaders = {};
    for (const [k, v] of out.headers) if (k !== 'set-cookie') outHeaders[k] = v;
    const cookies = out.headers.getSetCookie();
    if (newDevice) cookies.push(newDevice);
    if (cookies.length) outHeaders['set-cookie'] = cookies;
    res.writeHead(out.status, outHeaders);

    if (req.method === 'HEAD' || !out.body) return res.end();
    Readable.fromWeb(out.body).on('error', () => res.destroy()).pipe(res);
  } catch (error) {
    if (error.status === 413) return send(res, 413, 'Request too large.');
    console.error(new Date().toISOString(), req.method, req.url, error);
    if (!res.headersSent) send(res, 500, 'Server error.'); else res.destroy();
  }
});

server.requestTimeout = 120000;
server.listen(PORT, HOST, () => console.log(`Crescent PetroChem listening on http://${HOST}:${PORT}`));

async function shutdown() {
  server.close();
  await db.close().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
