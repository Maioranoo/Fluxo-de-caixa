import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratchRoot = path.join(root, 'outputs', 'd1-local-integration');
fs.mkdirSync(scratchRoot, { recursive: true });
const scratch = fs.mkdtempSync(path.join(scratchRoot, 'disposable-'));
const evidence = path.join(root, 'docs', 'estabilizacao-pre-deploy', 'd1-local-integration.json');
fs.mkdirSync(path.dirname(evidence), { recursive: true });
const cleanEnv = {
  SystemRoot: process.env.SystemRoot || 'C:\\Windows', WINDIR: process.env.WINDIR || 'C:\\Windows',
  PATH: path.dirname(process.execPath) + path.delimiter + path.join(process.env.SystemRoot || 'C:\\Windows', 'System32'),
  TEMP: scratch, TMP: scratch, NODE_ENV: 'test', NO_COLOR: '1',
  D1_LOCAL_SCRATCH: scratch, D1_LOCAL_EVIDENCE: evidence,
};
let result;
try {
  result = spawnSync(process.execPath, ['--experimental-strip-types', '--test', '--test-concurrency=1', 'tests/integration/d1-batch.integration.mjs'], { cwd: root, env: cleanEnv, encoding: 'utf8', timeout: 120000, maxBuffer: 4*1024*1024 });
  fs.writeFileSync(path.join(scratchRoot, 'last-run.log'), (result.stdout || '') + (result.stderr || ''));
  process.stdout.write(result.stdout || ''); process.stderr.write(result.stderr || ''); if (result.error) console.error(result.error.message);
} finally {
  const resolved = fs.realpathSync(scratch);
  if (path.dirname(resolved).toLowerCase() !== fs.realpathSync(scratchRoot).toLowerCase() || !path.basename(resolved).startsWith('disposable-')) throw new Error('Refusing cleanup outside verified disposable directory');
  fs.rmSync(resolved, { recursive: true, force: true });
}
process.exitCode = result?.status === 0 ? 0 : 1;
