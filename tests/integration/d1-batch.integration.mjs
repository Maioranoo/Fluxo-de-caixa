import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { drizzle } from 'drizzle-orm/d1';
import { and, eq } from 'drizzle-orm';
import * as schema from '../../db/schema.ts';
import { importBatchTotalsValues } from '../../app/lib/server/import-batch-totals.ts';

const { expenses, importBatches, households } = schema;
const evidence = { date: '2026-11-14', runtime: {}, localOnly: true, remoteBindings: false, outboundDenied: true, scenarios: [], cleanup: false };
let mf, binding, db;
const version = packageName => JSON.parse(readFileSync(new URL(`../../node_modules/${packageName}/package.json`, import.meta.url), 'utf8')).version;
before(async () => {
  assert.ok(process.env.D1_LOCAL_SCRATCH, 'Use the dedicated runner with a clean environment');
  mf = new Miniflare(convertV4MiniflareOptions({ host: '127.0.0.1', port: 0, cf: false, resourcePersistencePath: process.env.D1_LOCAL_SCRATCH, workers: [{ name: 'd1-integration', modules: true, script: 'export default {fetch(){return new Response("Local integration only",{status:404})}}',
    compatibilityDate: '2026-09-01',
    d1Databases: { TEST_DB: `local-synthetic-${randomUUID()}` },
    outboundService: () => new Response('External network disabled for this fixture', { status: 403 }),
  }] }));
  binding = await mf.getD1Database('TEST_DB', 'd1-integration');
  db = drizzle(binding, { schema });
  evidence.runtime = { miniflare: version('miniflare'), workerd: version('workerd'), drizzle: version('drizzle-orm') };
  // Synthetic fixture schema only: not migrations and not any existing binding/configuration.
  for (const statement of [
    `CREATE TABLE households(id INTEGER PRIMARY KEY,name TEXT NOT NULL,slug TEXT NOT NULL UNIQUE,allow_income INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE household_members(id INTEGER PRIMARY KEY)`,
    `CREATE TABLE categories(id INTEGER PRIMARY KEY)`,
    `CREATE TABLE import_batches(id INTEGER PRIMARY KEY,household_id INTEGER NOT NULL REFERENCES households(id),original_filename TEXT NOT NULL,file_hash TEXT NOT NULL,source_type TEXT NOT NULL,mode TEXT NOT NULL,reference_month TEXT NOT NULL,imported_by_member_id INTEGER REFERENCES household_members(id),imported_by_name TEXT NOT NULL,default_payment_method TEXT,default_person TEXT,item_count INTEGER NOT NULL,total_cents INTEGER NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE expenses(id INTEGER PRIMARY KEY,installment_group_id TEXT,household_id INTEGER REFERENCES households(id),amount_cents INTEGER NOT NULL,description TEXT,category_id INTEGER REFERENCES categories(id),payment_method TEXT,person TEXT,occurred_at TEXT,import_batch_id INTEGER REFERENCES import_batches(id),reference_month TEXT,import_fingerprint TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE INDEX fixture_batch_scope ON expenses(import_batch_id,household_id)`,
  ]) await binding.prepare(statement).run();
});
after(async () => {
  if (mf) await mf.dispose();
  evidence.cleanup = true;
  if (process.env.D1_LOCAL_EVIDENCE) writeFileSync(process.env.D1_LOCAL_EVIDENCE, JSON.stringify(evidence, null, 2));
});
async function reset() {
  await binding.prepare('DROP TRIGGER IF EXISTS fixture_fail_reconcile').run();
  await db.delete(expenses); await db.delete(importBatches); await db.delete(households);
  await db.insert(households).values([{ id: 1, name: 'Família A fictícia', slug: 'fixture-a' }, { id: 2, name: 'Família B fictícia', slug: 'fixture-b' }]);
  const batch = (id, householdId, itemCount, totalCents) => ({ id, householdId, originalFilename: 'sintetico.csv', fileHash: 'a'.repeat(64), sourceType: 'csv', mode: 'full', referenceMonth: '2026-11', importedByName: 'Pessoa fictícia', itemCount, totalCents });
  await db.insert(importBatches).values([batch(101, 1, 3, 600), batch(202, 2, 1, 900)]);
  await db.insert(expenses).values([100, 200, 300].map((amountCents, i) => ({ id: i + 1, householdId: 1, importBatchId: 101, referenceMonth: '2026-11', amountCents, description: 'Despesa fictícia' })).concat([{ id: 4, householdId: 2, importBatchId: 202, referenceMonth: '2026-11', amountCents: 900, description: 'Somente B' }]));
}
const reconcile = (batch, family) => db.update(importBatches).set(importBatchTotalsValues(batch, family)).where(and(eq(importBatches.id, batch), eq(importBatches.householdId, family)));
const edit = (id, amount, family = 1, batch = 101) => db.batch([db.update(expenses).set({ amountCents: amount }).where(and(eq(expenses.id, id), eq(expenses.householdId, family))).returning(), reconcile(batch, family)]);
const remove = (id, family = 1, batch = 101) => db.batch([db.delete(expenses).where(and(eq(expenses.id, id), eq(expenses.householdId, family))).returning({ id: expenses.id }), reconcile(batch, family)]);
async function snapshot() { return { expenses: await db.select().from(expenses).orderBy(expenses.id), batches: await db.select().from(importBatches).orderBy(importBatches.id) }; }
async function consistent(batch = 101, family = 1) {
  const stored = await db.select().from(importBatches).where(and(eq(importBatches.id, batch), eq(importBatches.householdId, family))).get();
  const actual = await binding.prepare('SELECT count(*) AS itemCount,coalesce(sum(amount_cents),0) AS totalCents FROM expenses WHERE import_batch_id=? AND household_id=?').bind(batch, family).first();
  assert.deepEqual({ itemCount: stored.itemCount, totalCents: stored.totalCents }, actual);
  return actual;
}
async function record(name, execute) { const result = await execute(); evidence.scenarios.push({ name, result: 'passed', ...result }); }
async function concurrent(tasks) {
  const events = []; let inFlight = 0, peak = 0;
  const results = await Promise.all(tasks.map(async (task, index) => { events.push(`start:${index}`); peak = Math.max(peak, ++inFlight); try { return await task(); } finally { events.push(`end:${index}`); inFlight--; } }));
  assert.equal(peak, tasks.length);
  return { events, peakClientInFlight: peak, returnedRows: results.map(result => result[0].length) };
}

test('D1 adapter: repeated edits/deletions and empty batch totals', async () => record('sequential-retries-and-empty', async () => {
  await reset(); const mapping = await edit(1, 250); assert.equal(mapping[0][0].amountCents, 250); assert.equal(mapping[0][0].householdId, 1);
  await edit(1, 250); assert.deepEqual(await consistent(), { itemCount: 3, totalCents: 750 });
  const first = await remove(2), repeated = await remove(2); assert.deepEqual(first[0], [{ id: 2 }]); assert.deepEqual(repeated[0], []);
  assert.deepEqual(await consistent(), { itemCount: 2, totalCents: 550 });
  await remove(1); await remove(3); await remove(3); const final = await consistent(); assert.deepEqual(final, { itemCount: 0, totalCents: 0 });
  assert.deepEqual(await consistent(202, 2), { itemCount: 1, totalCents: 900 }); return { final };
}));
test('D1 adapter: concurrent edits after both readers saw the same old value', async () => record('concurrent-same-expense-edit', async () => {
  await reset(); const stale = await Promise.all([db.select().from(expenses).where(eq(expenses.id, 1)).get(), db.select().from(expenses).where(eq(expenses.id, 1)).get()]); assert.deepEqual(stale.map(r => r.amountCents), [100,100]);
  const concurrentResult = await concurrent([() => edit(1, 150), () => edit(1, 350)]);
  const winner = await db.select().from(expenses).where(eq(expenses.id, 1)).get(); assert.ok([150,350].includes(winner.amountCents));
  const final = await consistent(); assert.equal(final.totalCents, winner.amountCents + 500); return { ...concurrentResult, staleAmounts: [100,100], winner: winner.amountCents, final };
}));
test('D1 adapter: concurrent edits to different imported items', async () => record('concurrent-different-expense-edit', async () => {
  await reset(); const concurrentResult = await concurrent([() => edit(1, 150), () => edit(2, 250)]); const final = await consistent(); assert.deepEqual(final, { itemCount: 3, totalCents: 700 }); return { ...concurrentResult, final };
}));
test('D1 adapter: concurrent repeated deletion of the same item', async () => record('concurrent-same-expense-delete', async () => {
  await reset(); const concurrentResult = await concurrent([() => remove(1), () => remove(1)]); assert.deepEqual([...concurrentResult.returnedRows].sort(), [0,1]);
  const final = await consistent(); assert.deepEqual(final, { itemCount: 2, totalCents: 500 }); return { ...concurrentResult, final };
}));
test('D1 adapter: concurrent deletions of different items', async () => record('concurrent-different-expense-delete', async () => {
  await reset(); const concurrentResult = await concurrent([() => remove(1), () => remove(2)]); const final = await consistent(); assert.deepEqual(final, { itemCount: 1, totalCents: 300 }); return { ...concurrentResult, final };
}));
test('D1 adapter: edit and delete the same imported item concurrently', async () => record('concurrent-edit-delete', async () => {
  await reset(); const concurrentResult = await concurrent([() => edit(1, 350), () => remove(1)]); assert.equal((await db.select().from(expenses).where(eq(expenses.id, 1))).length, 0);
  const final = await consistent(); assert.deepEqual(final, { itemCount: 2, totalCents: 500 }); return { ...concurrentResult, final };
}));
test('D1 adapter: forged family/item/batch combinations cannot alter another family', async () => record('family-isolation', async () => {
  await reset(); const before = await snapshot();
  assert.deepEqual((await edit(4, 9999, 1, 202))[0], []); assert.deepEqual((await remove(4, 1, 202))[0], []); assert.deepEqual(await snapshot(), before);
  await edit(4, 1000, 2, 202); assert.deepEqual(await consistent(), { itemCount: 3, totalCents: 600 }); assert.deepEqual(await consistent(202, 2), { itemCount: 1, totalCents: 1000 });
  return { familyA: await consistent(), familyB: await consistent(202, 2) };
}));
for (const operation of ['edit', 'delete']) test(`D1 adapter: rollback when reconciliation fails after ${operation}`, async () => record(`rollback-second-statement-${operation}`, async () => {
  await reset(); const before = await snapshot();
  await binding.prepare("CREATE TRIGGER fixture_fail_reconcile BEFORE UPDATE ON import_batches WHEN NEW.id=101 BEGIN SELECT RAISE(ABORT,'fixture injected reconciliation failure'); END").run();
  let failure; try { await (operation === 'edit' ? edit(1, 777) : remove(1)); } catch (error) { failure = error; }
  assert.ok(failure, 'batch must reject'); const chain = []; for (let error = failure; error; error = error.cause) chain.push(error.message); assert.match(chain.join(' '), /fixture injected reconciliation failure/);
  assert.deepEqual(await snapshot(), before); return { failureChain: chain, snapshotUnchanged: true };
}));
test('D1 adapter: later constraint failure rolls back expense AND reconciled metadata', async () => record('rollback-third-statement', async () => {
  await reset(); const before = await snapshot(); let failure;
  try { await db.batch([db.update(expenses).set({ amountCents: 888 }).where(and(eq(expenses.id, 1),eq(expenses.householdId, 1))).returning(), reconcile(101, 1), db.insert(households).values({ id: 1, name: 'Duplicada fictícia', slug: 'fixture-a' })]); } catch (error) { failure = error; }
  assert.ok(failure); const chain = []; for(let error=failure;error;error=error.cause)chain.push(error.message); assert.match(chain.join(' '), /UNIQUE constraint failed/);
  assert.deepEqual(await snapshot(), before); return { failureChain: chain, snapshotUnchanged: true };
}));
