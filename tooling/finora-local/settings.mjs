import { readFileSync, readdirSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const localRoot = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
export const localDirectory = path.join(localRoot, 'outputs', 'finora-local');
export const statePath = path.join(localDirectory, 'state');
export const configPath = fileURLToPath(new URL('./wrangler.json', import.meta.url));
export const workerConfig = JSON.parse(readFileSync(configPath, 'utf8'));
const expectedDatabase = 'cf684210-5b7a-49d1-a8f4-3eb2124f7601';

export function assertLocalCheckout(branch, directory) {
  if (branch !== 'feature/finora-mobile-ui') throw new Error('Use somente a branch feature/finora-mobile-ui.');
  if (path.resolve(directory).toLowerCase() !== localRoot.toLowerCase() || !readFileSync(path.join(localRoot, '.git'), 'utf8').startsWith('gitdir:')) {
    throw new Error('Use somente esta worktree exclusiva.');
  }
}

export function assertLocalConfig(config, persistence) {
  if (path.resolve(persistence).toLowerCase() !== statePath.toLowerCase()) throw new Error('Caminho de estado local inválido.');
  const allowedKeys = ['name','main','compatibility_date','compatibility_flags','workers_dev','d1_databases','vars'];
  if (Object.keys(config).some(key => !allowedKeys.includes(key)) || JSON.stringify(config) !== JSON.stringify(workerConfig) || config.d1_databases.length !== 1 || config.d1_databases[0].database_id !== expectedDatabase || config.d1_databases[0].remote !== false || config.vars.LOCAL_ADMIN_ENABLED !== 'true') {
    throw new Error('A configuração local não pode ser substituída por recursos remotos.');
  }
}

export function cleanEnvironment(source = process.env) {
  const env = {};
  for (const [key, value] of Object.entries(source)) {
    if (/^(PATH|SystemRoot|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|PROCESSOR_ARCHITECTURE|NUMBER_OF_PROCESSORS)$/i.test(key) && value !== undefined) env[key] = value;
  }
  return { ...env, WRANGLER_SEND_METRICS: 'false', WRANGLER_WRITE_LOGS: 'false', WRANGLER_LOG_PATH: path.join(localDirectory, 'logs'), MINIFLARE_REGISTRY_PATH: path.join(localDirectory, 'registry'), CLOUDFLARE_VITE_FORCE_LOCAL: 'true', NODE_ENV: 'development' };
}

export function guardLocalEnvironment() {
  const branch = execFileSync('git', ['branch', '--show-current'], { cwd: localRoot, encoding: 'utf8', windowsHide: true }).trim();
  assertLocalCheckout(branch, process.cwd());
  assertLocalConfig(workerConfig, statePath);
  if (readdirSync(path.dirname(configPath)).some(name => /^\.env($|\.)|^\.dev\.vars($|\.)/.test(name))) throw new Error('Não coloque arquivos de ambiente/segredos no ambiente sintético.');
}
