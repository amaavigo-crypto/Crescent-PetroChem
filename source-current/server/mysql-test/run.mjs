// Runs tests/*.test.mjs against MySQL + LocalBucket. Dev/CI only.
// Needs DB_USER/DB_PASSWORD/DB_NAME of an EMPTY test database (all rows are deleted).
import { readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
const files = (await readdir('tests')).filter(f => f.endsWith('.test.mjs') && !f.startsWith('.'));
let failed = 0;
for (const f of files) {
  const lines = (await readFile('tests/' + f, 'utf8')).split('\n');
  lines[0] = lines[0].replace("from 'node:sqlite'", "from '../server/mysql-test/sqlite-shim.mjs'");
  const dbName = lines[3].match(/^const (\w+)=\{prepare/)[1];
  lines[3] = `import {createDatabase as __cd} from '../server/mysql-d1.mjs';import {after as __after} from 'node:test';const ${dbName}=__cd();__after(()=>${dbName}.close());`;
  const out = 'tests/.mysql-' + f;
  await writeFile(out, lines.join('\n'));
  const r = spawnSync(process.execPath, ['--test', out], { stdio: 'inherit', timeout: 120000 });
  await rm(out);
  if (r.status !== 0) failed++;
}
console.log(failed ? `${failed} test file(s) failed on MySQL` : 'All test files passed on MySQL');
process.exit(failed ? 1 : 0);
