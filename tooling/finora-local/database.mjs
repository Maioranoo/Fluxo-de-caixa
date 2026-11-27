import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { initializeLocalBackupSchema } from '../../scripts/lib/backup-local-schema.mjs';
import { guardLocalEnvironment, localDirectory, localRoot, statePath, workerConfig } from './settings.mjs';

guardLocalEnvironment();
const action = process.argv[2];
if (!['prepare', 'verify', 'ready'].includes(action)) throw new Error('Operação local inválida.');
const markerPath = path.join(localDirectory, 'synthetic-database.json');
if (action === 'prepare') {
  if (existsSync(statePath) || existsSync(markerPath)) throw new Error('Estado já existente: preparação recusada, sem sobrescrever. Use verify ou dev.');
  mkdirSync(localDirectory, { recursive: true });
  mkdirSync(statePath);
} else {
  if (!existsSync(markerPath) || !existsSync(statePath)) throw new Error('Execute prepare antes de verify/dev.');
  const marker = JSON.parse(readFileSync(markerPath, 'utf8'));
  assert.equal(marker.worktree, localRoot);
  assert.equal(marker.databaseId, workerConfig.d1_databases[0].database_id);
  assert.equal(marker.syntheticOnly, true);
}

// Miniflare 5 uses resourcePersistencePath (not the removed d1Persist option).
// Same D1 ID and persistence root used by Cloudflare Vite/Wrangler.
// No remote adapter, credentials or outbound network access in this process.
const mf = new Miniflare(convertV4MiniflareOptions({
  resourcePersistencePath: path.join(statePath, 'v3'),
  workers: [{ name: workerConfig.name, modules: true,
    script: 'export default { fetch() { return new Response(null, {status: 404}) } }',
    compatibilityDate: '2026-09-01',
    d1Databases: { DB: workerConfig.d1_databases[0].database_id },
    outboundService: () => new Response('External network disabled', { status: 403 }),
  }],
}));

try {
  const db = await mf.getD1Database('DB', workerConfig.name);
  if (action === 'prepare') {
    const before = await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all();
    assert.equal(before.results.length, 0, 'Destino deve estar vazio.');
    await initializeLocalBackupSchema(db);
    await seed(db);
  }
  const report = await verify(db, action !== 'ready');
  if (action === 'prepare') writeFileSync(markerPath, JSON.stringify({ worktree: localRoot, databaseId: workerConfig.d1_databases[0].database_id, syntheticOnly: true, createdAt: new Date().toISOString(), seedMonth: monthAt(0) }, null, 2));
  const evidence = { action, localOnly: true, syntheticOnly: true, outboundDenied: true, statePath, ...report };
  writeFileSync(path.join(localDirectory, 'verification.json'), JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence, null, 2));
} finally { await mf.dispose(); }

function monthAt(offset) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const year = Number(parts.find(p => p.type === 'year').value), month = Number(parts.find(p => p.type === 'month').value);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
}

async function seed(db) {
  const statements = [];
  const add = (sql, ...values) => statements.push(db.prepare(sql).bind(...values));
  add('INSERT INTO households (id,name,slug,allow_income) VALUES (1,?,?,1),(2,?,?,0)', 'TESTE — Família Aurora', 'finora-teste-aurora', 'TESTE — Família Ipê', 'finora-teste-ipe');
  const members = [[1,1,'Administrador','admin-local@localhost','owner'],[2,1,'Ana Exemplo','ana@aurora.example.test','member'],[3,1,'Bruno Exemplo','bruno@aurora.example.test','member'],[4,2,'Carla Exemplo','carla@ipe.example.test','owner'],[5,2,'Diego Exemplo','diego@ipe.example.test','member']];
  for (const m of members) add('INSERT INTO household_members (id,household_id,display_name,email,role) VALUES (?,?,?,?,?)', ...m);
  for (const household of [1,2]) {
    const base = household * 100;
    for (const [i,name] of ['Moradia','Alimentação','Transporte','Saúde','Lazer'].entries()) add('INSERT INTO categories (id,household_id,name,kind) VALUES (?,?,?,?)', base+i+1, household, name, 'expense');
    for (const [key,name,card] of [['pix','Pix de teste',0],['cartao_teste','Cartão fictício',1],['boleto','Boleto de teste',0]]) add('INSERT INTO payment_methods (household_id,key,name,is_card) VALUES (?,?,?,?)', household,key,name,card);
    const people = household === 1 ? ['Ana Exemplo','Bruno Exemplo'] : ['Carla Exemplo','Diego Exemplo'];
    for (const offset of [-2,-1,0]) {
      for (const [i,name] of ['Aluguel fictício','Mercado fictício','Transporte fictício','Cinema fictício'].entries()) {
        add('INSERT INTO expenses (household_id,amount_cents,description,category_id,payment_method,person,occurred_at) VALUES (?,?,?,?,?,?,?)', household, [145000,38790,12850,8500][i]+(offset+2)*1000, name, base+[1,2,3,5][i], i===3?'cartao_teste':'pix', people[i%2], `${monthAt(offset)}-${String(4+i*4).padStart(2,'0')}`);
      }
    }
  }
  add("INSERT INTO categories (id,household_id,name,kind) VALUES (110,1,'Salário fictício','income'),(111,1,'Serviços fictícios','income')");
  for (const offset of [-2,-1,0]) {
    add('INSERT INTO incomes (household_id,amount_cents,description,category_id,person,occurred_at) VALUES (1,?,?,?,?,?)', 520000, 'Salário de demonstração',110,'Ana Exemplo',`${monthAt(offset)}-05`);
    add('INSERT INTO incomes (household_id,amount_cents,description,category_id,person,occurred_at) VALUES (1,?,?,?,?,?)', 175000, 'Serviço de demonstração',111,'Bruno Exemplo',`${monthAt(offset)}-10`);
  }
  for (const [i,offset] of [-1,0,1].entries()) add('INSERT INTO expenses (household_id,amount_cents,description,category_id,payment_method,person,occurred_at,installment_group_id) VALUES (1,?,?,?,?,?,?,?)', 9990, `Compra fictícia (${i+1}/3)`,105,'cartao_teste','Bruno Exemplo',`${monthAt(offset)}-12`,'finora-synthetic-installment');
  await db.batch(statements);
}

async function verify(db, requireFixtures) {
  const households = (await db.prepare('SELECT h.id,h.name,h.allow_income,(SELECT count(*) FROM household_members m WHERE m.household_id=h.id) members,(SELECT count(*) FROM expenses e WHERE e.household_id=h.id) expenses,(SELECT count(*) FROM incomes i WHERE i.household_id=h.id) incomes FROM households h ORDER BY h.id').all()).results;
  if (requireFixtures) {
    assert.equal(households.length, 2);
    assert.deepEqual(households.map(h => h.allow_income), [1,0]);
    for (const h of households) { assert.match(h.name, /^TESTE — /); assert.ok(h.members >= 2); assert.ok(h.expenses >= 12); }
    assert.ok(households[0].incomes >= 6); assert.equal(households[1].incomes, 0);
    const emails = (await db.prepare('SELECT email FROM household_members').all()).results;
    assert.ok(emails.every(m => m.email === 'admin-local@localhost' || m.email.endsWith('.example.test')));
  }
  const quick = await db.prepare('PRAGMA quick_check').first();
  assert.equal(Object.values(quick)[0], 'ok');
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length, 0);
  const tables = (await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").all()).results.map(t => t.name);
  assert.ok(tables.includes('request_rate_limits'));
  return { integrity: 'ok', foreignKeys: 'ok', households, tables };
}
