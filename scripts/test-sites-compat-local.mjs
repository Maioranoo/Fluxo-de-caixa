// Focused regression suite. All D1 databases are ephemeral Miniflare instances; no production credentials.
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const scratchRoot=path.join(tmpdir(),'ff-v71-compat');fs.mkdirSync(scratchRoot,{recursive:true});
const scratch=fs.mkdtempSync(path.join(scratchRoot,'disposable-'));
const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,PATH:path.dirname(process.execPath)+path.delimiter+path.join(process.env.SystemRoot,'System32'),TEMP:scratch,TMP:scratch,NODE_ENV:'test',NO_COLOR:'1'};
try {
 const result=spawnSync(process.execPath,['--experimental-strip-types','--test','--test-concurrency=1',
  'tests/integration/sites-v71-compat.integration.mjs','tests/integration/backup.integration.mjs','tests/integration/category-backup-compat.integration.mjs',
  'tests/category-appearance.test.mjs','tests/category-selectors.test.mjs','tests/statement-category-icons.test.mjs','tests/summary-category-icons.test.mjs','tests/finora-reports.test.mjs','tests/reports-api.test.mjs',
 ],{cwd:root,env,stdio:'inherit',timeout:300000});process.exitCode=result.status===0?0:1;
} finally {
 const resolved=fs.realpathSync(scratch);
 if(path.dirname(resolved).toLowerCase()!==fs.realpathSync(scratchRoot).toLowerCase()||!path.basename(resolved).startsWith('disposable-'))throw Error('Invalid disposable path');
 fs.rmSync(resolved,{recursive:true});
}
