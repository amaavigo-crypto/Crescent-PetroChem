// Synchronous DatabaseSync look-alike over MySQL, for running the existing
// test files (which poke the database directly) against MySQL.
import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';
const flag = new Int32Array(new SharedArrayBuffer(4));
const { port1, port2 } = new MessageChannel();
const config = { ...(process.env.DB_HOST ? { host: process.env.DB_HOST } : { socketPath: process.env.DB_SOCKET || '/var/run/mysqld/mysqld.sock' }), user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME };
const worker = new Worker(new URL('./sync-worker.mjs', import.meta.url), { workerData: { port: port2, flag, config }, transferList: [port2] });
worker.unref(); port1.unref();
function call(msg) {
  Atomics.store(flag, 0, 0);
  port1.postMessage(msg);
  while (Atomics.wait(flag, 0, 0, 30000) === 'timed-out') throw new Error('MySQL shim timeout');
  const { message } = receiveMessageOnPort(port1);
  if (!message.ok) throw new Error(message.message);
  return message;
}
let resetDone = false;
export class DatabaseSync {
  constructor() { if (!resetDone) { call({ mode: 'reset' }); resetDone = true; } }
  exec() { /* schema is loaded from mysql/01-schema.sql; drizzle SQL ignored */ }
  prepare(sql) {
    return {
      get: (...args) => call({ sql, args, mode: 'q' }).rows?.[0],
      all: (...args) => call({ sql, args, mode: 'q' }).rows || [],
      run: (...args) => ({ changes: call({ sql, args, mode: 'q' }).changes }),
    };
  }
}
