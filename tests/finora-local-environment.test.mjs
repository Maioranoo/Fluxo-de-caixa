import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { localRoot, statePath, workerConfig, cleanEnvironment, assertLocalCheckout, assertLocalConfig } from '../tooling/finora-local/settings.mjs';

test('recusa outra branch e checkout original antes de abrir D1', () => {
  assert.throws(() => assertLocalCheckout('main', localRoot), /branch/);
  assert.throws(() => assertLocalCheckout('feature/finora-mobile-ui', path.resolve(localRoot, '../../outside')), /worktree/);
  assert.doesNotThrow(() => assertLocalCheckout('feature/finora-mobile-ui', localRoot));
});

test('não herda credenciais ou variáveis que selecionam recursos remotos', () => {
  const env = cleanEnvironment({ PATH: 'safe-path', SystemRoot: 'C:/Windows', CLOUDFLARE_API_TOKEN: 'secret', NODE_OPTIONS: '--require=bad', CLOUDFLARE_ENV: 'production', VITE_SECRET: 'secret', ADMIN_EMAIL: 'real@example.com' });
  for (const name of ['CLOUDFLARE_API_TOKEN', 'NODE_OPTIONS', 'CLOUDFLARE_ENV', 'VITE_SECRET', 'ADMIN_EMAIL']) assert.equal(env[name], undefined);
  assert.equal(env.PATH, 'safe-path');
  assert.equal(env.WRANGLER_SEND_METRICS, 'false');
});

test('rejeita bindings remotos e alteração de destino persistente', () => {
  assertLocalConfig(workerConfig, statePath);
  assert.throws(() => assertLocalConfig({ ...workerConfig, d1_databases: [{ ...workerConfig.d1_databases[0], remote: true }] }, statePath), /configuração/);
  assert.throws(() => assertLocalConfig(workerConfig, path.join(localRoot, '.wrangler/state')), /estado/);
  assert.throws(() => assertLocalConfig({ ...workerConfig, services: [{ binding: 'REMOTE', service: 'production' }] }, statePath), /configuração/);
});
