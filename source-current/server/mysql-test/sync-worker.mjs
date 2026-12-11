// Worker thread: runs MySQL queries for the synchronous test shim.
import { workerData } from 'node:worker_threads';
import { MySQLD1, translate } from '../mysql-d1.mjs';
const { port, flag } = workerData;
const db = new MySQLD1(workerData.config);
port.on('message', async ({ sql, args, mode }) => {
  let reply;
  try {
    if (mode === 'reset') {
      const [tables] = await db.pool.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema=DATABASE()");
      const conn = await db.pool.getConnection();
      await conn.query('SET FOREIGN_KEY_CHECKS=0');
      for (const { t } of tables) await conn.query('DELETE FROM `' + t + '`');
      await conn.query('SET FOREIGN_KEY_CHECKS=1');
      conn.release();
      reply = { ok: true };
    } else {
      const [res] = await db.pool.query(translate(sql), args.map(a => a === undefined ? null : a));
      reply = { ok: true, rows: Array.isArray(res) ? res : null, changes: Array.isArray(res) ? 0 : res.affectedRows };
    }
  } catch (e) { reply = { ok: false, message: (e.code === 'ER_DUP_ENTRY' ? 'UNIQUE constraint failed: ' : '') + e.message }; }
  port.postMessage(reply);
  Atomics.store(flag, 0, 1); Atomics.notify(flag, 0);
});
