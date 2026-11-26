import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { BACKUP_TABLES, backupHash, backupSnapshotSql, createBackup, validateBackup, restoreIntoEmptyLocalDatabase } from "../../app/lib/server/backup.ts";
import { backupResponse } from "../../app/lib/server/backup-response.ts";
import { AccessError } from "../../app/lib/server/http-security.ts";
import { encryptBackup, decryptBackup } from "../../app/lib/backup-crypto.ts";
import { initializeLocalBackupSchema } from "../../scripts/lib/backup-local-schema.mjs";

let mf, source, target;
before(async () => {
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: "backup-local-only", modules: true,
    script: "export default {fetch(){return new Response(null,{status:404})}}",
    compatibilityDate: "2026-09-01",
    d1Databases: { SOURCE: randomUUID(), TARGET: randomUUID() },
    outboundService: () => new Response(null, { status: 403 }),
  }] }));
  source = await mf.getD1Database("SOURCE", "backup-local-only");
  target = await mf.getD1Database("TARGET", "backup-local-only");
  for (const db of [source, target]) await initializeLocalBackupSchema(db);
  // Synthetic platform-named table exists only in the source (Sites production has it); never read its rows.
  await source.prepare("CREATE TABLE __appgarden_migrations(id INTEGER)").run();
  const statements = [
    "INSERT INTO households(id,name,slug,allow_income,created_at) VALUES(1,'Família sintética A','fixture-a',0,'2020-01-01 00:00:00'),(2,'Família sintética B','fixture-b',1,'2021-02-03 04:05:06')",
    "INSERT INTO household_members(id,household_id,user_id,email,display_name,role) VALUES(11,1,'legacy-a','a@example.invalid','Pessoa A','owner'),(22,2,'legacy-b','b@example.invalid','Pessoa B','member')",
    "INSERT INTO categories(id,household_id,name,kind,icon_key,color_key) VALUES(101,1,'Categoria A','expense','home','green'),(201,2,'Categoria B','income','briefcase','deep-green')",
    "INSERT INTO payment_methods(id,household_id,key,name,is_card) VALUES(31,1,'pix','Pix',0),(32,2,'card-synthetic','Cartão fictício',1)",
    "INSERT INTO import_batches(id,household_id,original_filename,file_hash,source_type,mode,reference_month,imported_by_member_id,imported_by_name,item_count,total_cents) VALUES(501,1,'sintetico.csv','synthetic-hash','csv','full','2026-01',11,'Pessoa A',1,99999999999)",
    "INSERT INTO category_rules(id,household_id,category_id,pattern,source) VALUES(601,1,101,'ficticio','learned')",
    "INSERT INTO import_batch_categories(import_batch_id,category_id) VALUES(501,101)",
    "INSERT INTO expenses(id,household_id,amount_cents,description,category_id,payment_method,person,occurred_at,import_batch_id,reference_month,import_fingerprint,created_at) VALUES(1001,1,99999999999,'Acentuação e dados sintéticos',101,'pix','Pessoa A','2026-01-02',501,'2026-01','synthetic-fingerprint','2020-01-02 03:04:05')",
    "INSERT INTO expenses(id,household_id,amount_cents,description,payment_method,person,occurred_at,installment_group_id) VALUES(1002,2,123,'Parcela sintética','card-synthetic','Pessoa B','2026-02-01','synthetic-installments'),(1003,2,124,'Parcela sintética','card-synthetic','Pessoa B','2026-03-01','synthetic-installments')",
    "INSERT INTO incomes(id,household_id,amount_cents,description,person,occurred_at) VALUES(3001,1,500,'Receita histórica desabilitada','Pessoa A','2001-01-01'),(9007199254740993,2,750,'Inteiro exato','Pessoa B','2026-01-01')",
    "INSERT INTO request_rate_limits(bucket_key,hits,expires_at) VALUES('synthetic-hash',2,999999)",
    "UPDATE sqlite_sequence SET seq=9000 WHERE name='expenses'",
    "INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(71,1,'2026-01',101,123456),(72,2,'2026-01',NULL,200000)",
    "INSERT INTO budget_alert_receipts(id,budget_id,threshold) VALUES(81,71,80),(82,71,90)",
    "INSERT INTO commitments(id,household_id,kind,description,amount_cents,due_date,category_id) VALUES(91,1,'payable','Conta sintética',99999999999,'2026-01-10',101),(92,2,'receivable','Recebível sintético',1000,'2026-02-10',201)",
    "INSERT INTO commitment_settlements(id,commitment_id,household_id,kind,idempotency_key,amount_cents,settled_on,income_id) VALUES(95,92,2,'receivable','synthetic-settlement-0001',750,'2026-01-01',9007199254740993)",
    "INSERT INTO settlement_reversals(id,settlement_id,household_id,idempotency_key,reason,reversed_by,reversed_on) VALUES(97,95,2,'synthetic-reversal-00001','Estorno sintético','Pessoa B','2026-01-02')",
  ];
  await source.batch(statements.map(sql => source.prepare(sql)));
});
after(async () => { if (mf) await mf.dispose(); });

test("D1: snapshot includes every application table, both families, hidden incomes and exact values", async () => {
  const backup = await createBackup(source);
  assert.equal(backup.schemaVersion, 12);
  assert.equal(Object.keys(backup.counts).length, 16);
  assert.deepEqual(backup.snapshot.unknown, []);
  assert.equal(backup.snapshot.definitions.some(row => row[2] === "__appgarden_migrations"), false);
  assert.equal(backup.counts.households, 2);
  assert.equal(backup.counts.incomes, 2);
  assert.equal(backup.counts.expenses, 3);
  assert.equal(backup.counts.monthly_budgets,2);
  assert.equal(backup.counts.budget_alert_receipts,2);
  assert.equal(backup.counts.commitments,2);
  assert.equal(backup.counts.commitment_settlements,1);
  assert.equal(backup.counts.settlement_reversals,1);
  const text = JSON.stringify(backup);
  assert.match(text, /9007199254740993/);
  assert.match(text, /99999999999/);
  assert.match(text, /2020-01-02 03:04:05/);
  assert.match(text, /legacy-a/);
  assert.match(text, /synthetic-installments/);
  assert.match(text, /icon_key/); assert.match(text, /briefcase/); assert.match(text, /deep-green/);
  assert.equal((await validateBackup(text)).integrity, backup.integrity);
  assert.match(backupSnapshotSql(), /^WITH volume/);
});

test("D1: encrypted round-trip restores original rows, IDs, relationships and sequences atomically", async () => {
  const original = await createBackup(source);
  const encrypted = await encryptBackup(JSON.stringify(original), "synthetic-password-for-local-test");
  assert.equal(encrypted.includes("legacy-a"), false);
  const text = await decryptBackup(encrypted, "synthetic-password-for-local-test");
  const result = await restoreIntoEmptyLocalDatabase(target, text);
  assert.equal(result.verified, true);
  assert.deepEqual((await createBackup(target)).snapshot, original.snapshot);
  await assert.rejects(restoreIntoEmptyLocalDatabase(target, text), /vazio/);
});

test("password, ciphertext, manifest hash and unsupported versions fail closed", async () => {
  const backup = await createBackup(source);
  const encrypted = await encryptBackup(JSON.stringify(backup), "synthetic-password-for-local-test");
  await assert.rejects(decryptBackup(encrypted, "another-synthetic-password"));
  const envelope = JSON.parse(encrypted); envelope.ciphertext = (envelope.ciphertext[0] === "A" ? "B" : "A") + envelope.ciphertext.slice(1);
  await assert.rejects(decryptBackup(JSON.stringify(envelope), "synthetic-password-for-local-test"));
  backup.counts.expenses = 1;
  await assert.rejects(validateBackup(JSON.stringify(backup)), /Integridade/);
  backup.version = 2;
  await assert.rejects(validateBackup(JSON.stringify(backup)), /Versão/);
});

test("local recovery command verifies the encrypted file without exposing content", async () => {
  const encrypted = await encryptBackup(JSON.stringify(await createBackup(source)), "synthetic-password-for-local-test");
  const result = spawnSync(process.execPath, ["--experimental-strip-types", "scripts/lib/verify-backup-child.mjs"], {
    input: JSON.stringify({ encrypted, password: "synthetic-password-for-local-test" }),
    encoding: "utf8", timeout: 30_000, maxBuffer: 64 * 1024,
  });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout.trim());
  assert.equal(report.restorationVerified, true);
  assert.equal(report.localOnly, true);
  assert.equal(result.stdout.includes("legacy-a"), false);
  assert.equal(result.stdout.includes("synthetic-password"), false);
});

test("valid checksums cannot authorize an invalid cross-family relationship", async () => {
  const backup = await createBackup(source);
  const columns = BACKUP_TABLES.find(t => t.name === "expenses").columns;
  const household = columns.findIndex(c => c.name === "household_id"), category = columns.findIndex(c => c.name === "category_id");
  const row = backup.snapshot.rows.expenses.find(r => r[household] === "1"); row[category] = "201";
  backup.tableHashes.expenses = await backupHash(backup.snapshot.rows.expenses);
  const body = { ...backup }; delete body.integrity; backup.integrity = await backupHash(body);
  await assert.rejects(validateBackup(JSON.stringify(backup)), /famílias/);
});

test("backend rejects non-admin, missing identity and cross-site requests before opening snapshot DB", async () => {
  const req = headers => new Request("https://app.example/api/admin/backup", { method: "POST", headers });
  let calls = 0;
  const database = () => { calls++; return source; };
  assert.equal((await backupResponse(req(), async () => ({ isAdmin: false }), database)).status, 403);
  assert.equal((await backupResponse(req(), async () => { throw new AccessError("Identidade ausente.", 401); }, database)).status, 401);
  assert.equal((await backupResponse(req({ Origin: "https://other.example" }), async () => ({ isAdmin: true }), database)).status, 403);
  assert.equal(calls, 0);
  const response = await backupResponse(req({ "x-household-id": "1" }), async () => ({ isAdmin: true }), database);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).counts.households, 2);
  assert.match(response.headers.get("Cache-Control"), /no-store/);
});

test("driver errors never leak their SQL/data and no partial response is returned", async () => {
  const db = { prepare() { throw new Error("synthetic-sensitive-sql"); } };
  const response = await backupResponse(new Request("https://app.example/api/admin/backup", { method: "POST" }), async () => ({ isAdmin: true }), () => db);
  assert.equal(response.status, 503);
  assert.equal((await response.text()).includes("synthetic-sensitive"), false);
});

test("D1: failed restoration rolls back ALL previous insert statements", async () => {
  await target.batch([...BACKUP_TABLES].reverse().map(t => target.prepare(`DELETE FROM "${t.name}"`)));
  const before = (await createBackup(target)).snapshot;
  await target.prepare("CREATE TRIGGER fixture_backup_fail BEFORE INSERT ON incomes BEGIN SELECT RAISE(ABORT,'synthetic restore failure'); END").run();
  // Trigger is part of schema fingerprint: include it in source too for this test.
  await source.prepare("CREATE TRIGGER fixture_backup_fail BEFORE INSERT ON incomes BEGIN SELECT RAISE(ABORT,'synthetic restore failure'); END").run();
  try {
    await assert.rejects(restoreIntoEmptyLocalDatabase(target, JSON.stringify(await createBackup(source))));
    const rolledBack = (await createBackup(target)).snapshot;
    assert.deepEqual(rolledBack.rows, before.rows);
    assert.deepEqual(rolledBack.sequences, before.sequences);
  } finally {
    await target.prepare("DROP TRIGGER fixture_backup_fail").run();
    await source.prepare("DROP TRIGGER fixture_backup_fail").run();
  }
});

test("D1: mismatched schema and unknown application tables prevent incomplete backups/restores", async () => {
  await target.prepare("CREATE INDEX fixture_extra_schema ON incomes(description)").run();
  await assert.rejects(restoreIntoEmptyLocalDatabase(target, JSON.stringify(await createBackup(source))), /incompatível/);
  await target.prepare("DROP INDEX fixture_extra_schema").run();
  for (const name of ["fixture_unknown", "__appgarden_other", "__appgarden_migrations_extra"]) {
    await source.prepare(`CREATE TABLE ${name}(id INTEGER)`).run();
    try { await assert.rejects(createBackup(source), /Schema/); }
    finally { await source.prepare(`DROP TABLE ${name}`).run(); }
  }
});

test("D1: row limit refuses an oversized snapshot instead of truncating", async () => {
  await source.prepare("WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<20001) INSERT INTO request_rate_limits(bucket_key,hits,expires_at) SELECT 'limit-'||x,1,0 FROM n").run();
  await assert.rejects(createBackup(source), { status: 413 });
  await source.prepare("DELETE FROM request_rate_limits WHERE bucket_key LIKE 'limit-%'").run();
});

test("D1: large text is refused before snapshot JSON aggregation", async () => {
  await source.prepare("UPDATE expenses SET description=? WHERE id=1001").bind("x".repeat(200_000)).run();
  await assert.rejects(createBackup(source), { status: 413 });
  await source.prepare("UPDATE expenses SET description='Synthetic reset' WHERE id=1001").run();
});

test("D1: concurrent atomic writers never produce a torn cross-table export", async () => {
  const columns = BACKUP_TABLES.find(t => t.name === "expenses").columns;
  const id = columns.findIndex(c => c.name === "id"), amount = columns.findIndex(c => c.name === "amount_cents");
  const batchColumns = BACKUP_TABLES.find(t => t.name === "import_batches").columns;
  const total = batchColumns.findIndex(c => c.name === "total_cents");
  const writer = (async () => {
    for (let n = 1; n <= 12; n++) await source.batch([
      source.prepare("UPDATE expenses SET amount_cents=? WHERE id=1001").bind(n),
      source.prepare("UPDATE import_batches SET total_cents=? WHERE id=501").bind(n),
    ]);
  })();
  for (let n = 0; n < 8; n++) {
    const backup = await createBackup(source);
    assert.equal(backup.snapshot.rows.expenses.find(r => r[id] === "1001")[amount], backup.snapshot.rows.import_batches[0][total]);
  }
  await writer;
});
