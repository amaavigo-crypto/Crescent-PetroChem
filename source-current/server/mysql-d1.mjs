// D1-compatible database binding backed by MySQL 8 (mysql2).
// The Worker code was written for Cloudflare D1 (SQLite). This adapter keeps
// the same API (prepare/bind/first/all/run/batch) and translates the few
// SQLite-only constructs the Worker uses into MySQL syntax.
import mysql from 'mysql2';

// SQLite -> MySQL translation. Applied to every statement; results are cached.
const cache = new Map();
export function translate(sql) {
  let out = cache.get(sql);
  if (out !== undefined) return out;
  out = sql
    // INSERT OR IGNORE -> INSERT IGNORE
    .replace(/\bINSERT\s+OR\s+IGNORE\b/gi, 'INSERT IGNORE')
    // UPSERT: ON CONFLICT(col) DO UPDATE SET -> ON DUPLICATE KEY UPDATE
    .replace(/\bON\s+CONFLICT\s*\([^)]*\)\s*DO\s+UPDATE\s+SET\b/gi, 'ON DUPLICATE KEY UPDATE')
    // excluded.col -> VALUES(col)
    .replace(/\bexcluded\.([a-z_]+)/gi, 'VALUES($1)')
    // Columns are already case-insensitive in the MySQL schema
    .replace(/\s+COLLATE\s+NOCASE\b/gi, '')
    // `key` is a reserved word in MySQL (rate-limit tables)
    .replace(/(?<![`.\w])key(?![`\w])/g, '`key`')
    // MySQL requires an alias on derived tables
    .replace(/\)\s+WHERE\s+position\b/g, ') AS ranked WHERE position');
  cache.set(sql, out);
  return out;
}

function mapError(error) {
  // Worker code detects duplicates via SQLite's "UNIQUE constraint failed" text.
  if (error && error.code === 'ER_DUP_ENTRY') {
    const e = new Error('UNIQUE constraint failed: ' + error.message);
    e.code = error.code;
    e.cause = error;
    return e;
  }
  return error;
}

function normaliseArgs(args) {
  return args.map((v) => {
    if (v === undefined) return null;
    if (v instanceof ArrayBuffer) return Buffer.from(v);
    if (ArrayBuffer.isView(v) && !Buffer.isBuffer(v)) return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    return v;
  });
}

async function exec(conn, sql, args) {
  try {
    const [result] = await conn.query(translate(sql), normaliseArgs(args));
    return result;
  } catch (error) {
    throw mapError(error);
  }
}

class Statement {
  constructor(db, sql, args = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Statement(this.db, this.sql, args); }
  async _run(conn) {
    const result = await exec(conn, this.sql, this.args);
    if (Array.isArray(result)) return { results: result, success: true, meta: { changes: 0 } };
    return { results: [], success: true, meta: { changes: result.affectedRows, last_row_id: result.insertId } };
  }
  async first(column) {
    const rows = await exec(this.db.pool, this.sql, this.args);
    const row = Array.isArray(rows) && rows.length ? rows[0] : null;
    if (row && column) return row[column] ?? null;
    return row;
  }
  async all() {
    const rows = await exec(this.db.pool, this.sql, this.args);
    return { results: Array.isArray(rows) ? rows : [], success: true, meta: {} };
  }
  async run() { return this._run(this.db.pool); }
  async raw() { const { results } = await this.all(); return results.map((r) => Object.values(r)); }
}

export class MySQLD1 {
  constructor(options) {
    const base = mysql.createPool({
      waitForConnections: true,
      connectionLimit: 10,
      dateStrings: true,        // DATE columns come back as 'YYYY-MM-DD'
      decimalNumbers: true,     // SUM() etc. return numbers, not strings
      supportBigNumbers: true,
      bigNumberStrings: false,  // ms timestamps are safe integers
      timezone: 'Z',
      ...options,
    });
    base.on('connection', (conn) => {
      conn.query("SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin");
      conn.query("SET SESSION time_zone = '+00:00'");
      // SQLite uses || for string concatenation
      conn.query("SET SESSION sql_mode = CONCAT(@@SESSION.sql_mode, ',PIPES_AS_CONCAT')");
    });
    this.pool = base.promise();
  }
  prepare(sql) { return new Statement(this, sql); }
  // D1 batch = all statements in one transaction
  async batch(statements) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const results = [];
      for (const s of statements) results.push(await s._run(conn));
      await conn.commit();
      return results;
    } catch (error) {
      try { await conn.rollback(); } catch {}
      throw error;
    } finally {
      conn.release();
    }
  }
  async exec(sql) { await exec(this.pool, sql, []); return { count: 1 }; }
  async close() { await this.pool.end(); }
}

export function createDatabase(env = process.env) {
  // Same-server MySQL: use the unix socket (no TCP, no RSA key exchange).
  // Set DB_HOST instead to connect over TCP.
  const target = env.DB_HOST
    ? { host: env.DB_HOST, port: Number(env.DB_PORT || 3306) }
    : { socketPath: env.DB_SOCKET || '/var/run/mysqld/mysqld.sock' };
  return new MySQLD1({
    ...target,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    connectionLimit: Number(env.DB_POOL_SIZE || 10),
  });
}
