// R2-compatible private object storage on the local disk.
// Files live under STORAGE_DIR (outside the web root); the Worker code still
// controls who may download them.
import { mkdir, writeFile, readFile, rm, stat, rename } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import path from 'node:path';
import crypto from 'node:crypto';

async function toBuffer(data) {
  if (data == null) return Buffer.alloc(0);
  if (Buffer.isBuffer(data)) return data;
  if (typeof data === 'string') return Buffer.from(data);
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data.arrayBuffer === 'function') return Buffer.from(await data.arrayBuffer());
  if (typeof data.getReader === 'function') return Buffer.from(await new Response(data).arrayBuffer());
  throw new TypeError('Unsupported object body');
}

export class LocalBucket {
  constructor(root) {
    if (!root) throw new Error('STORAGE_DIR is not set');
    this.root = path.resolve(root);
  }
  file(key) {
    if (typeof key !== 'string' || !key || key.includes('\0')) throw new Error('Invalid object key');
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error('Invalid object key');
    return full;
  }
  async put(key, data, options = {}) {
    const full = this.file(key);
    const bytes = await toBuffer(data);
    await mkdir(path.dirname(full), { recursive: true, mode: 0o750 });
    const tmp = `${full}.${crypto.randomUUID()}.tmp`;
    await writeFile(tmp, bytes, { mode: 0o640 });
    await rename(tmp, full);
    const meta = { httpMetadata: options.httpMetadata || {}, customMetadata: options.customMetadata || {}, size: bytes.length, uploaded: Date.now() };
    await writeFile(full + '.meta.json', JSON.stringify(meta), { mode: 0o640 });
    return { key, size: bytes.length, httpMetadata: meta.httpMetadata };
  }
  async head(key) {
    const full = this.file(key);
    try {
      const info = await stat(full);
      let meta = {};
      try { meta = JSON.parse(await readFile(full + '.meta.json', 'utf8')); } catch {}
      return { key, size: info.size, uploaded: new Date(info.mtimeMs), httpMetadata: meta.httpMetadata || {}, customMetadata: meta.customMetadata || {} };
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }
  async get(key) {
    const info = await this.head(key);
    if (!info) return null;
    const full = this.file(key);
    return {
      ...info,
      get body() { return Readable.toWeb(createReadStream(full)); },
      async arrayBuffer() { const b = await readFile(full); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
      async text() { return readFile(full, 'utf8'); },
      writeHttpMetadata(headers) { if (info.httpMetadata.contentType) headers.set('Content-Type', info.httpMetadata.contentType); },
    };
  }
  async delete(keys) {
    for (const key of Array.isArray(keys) ? keys : [keys]) {
      const full = this.file(key);
      await rm(full, { force: true });
      await rm(full + '.meta.json', { force: true });
    }
  }
}
