import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { cleanEnvironment, guardLocalEnvironment, localRoot } from './settings.mjs';

guardLocalEnvironment();
const action = process.argv[2];
if (!['prepare', 'verify', 'dev'].includes(action) || process.argv.length !== 3) throw new Error('Use prepare, verify ou dev; outros comandos não são aceitos.');
if (action === 'dev') {
  const check = spawnSync(process.execPath, [path.join(localRoot, 'tooling/finora-local/database.mjs'), 'ready'], { cwd: localRoot, env: cleanEnvironment(), stdio: 'inherit', windowsHide: true, timeout: 60000 });
  if (check.status !== 0) throw new Error('Verificação do banco local falhou; servidor não iniciado.');
}
const args = action === 'dev'
  ? [path.join(localRoot, 'node_modules/vite/bin/vite.js'), '--config', 'vite.finora-local.config.ts']
  : [path.join(localRoot, 'tooling/finora-local/database.mjs'), action];
const child = spawn(process.execPath, args, { cwd: localRoot, env: cleanEnvironment(), stdio: 'inherit', windowsHide: true });
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 1; });
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
