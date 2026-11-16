import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { initializeLocalBackupSchema } from "../../scripts/lib/backup-local-schema.mjs";
import { createBackup, validateBackup, restoreIntoEmptyLocalDatabase, backupHash } from "../../app/lib/server/backup.ts";
import { encryptBackup, decryptBackup } from "../../app/lib/backup-crypto.ts";

test("local D1: existing schema migration, persistence, family isolation and old/new encrypted recovery", { timeout: 45000 }, async () => {
  // Build a trusted empty fixture with the versioned migrations in SQLite.
  // The D1 fixture receives only that generated empty DDL, never DDL from a backup.
  const sqlite = new DatabaseSync(":memory:");
  await initializeLocalBackupSchema({ prepare: sql => ({ run: async () => sqlite.prepare(sql).run() }) }, 7);
  const definitions = sqlite.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC,name").all();
  sqlite.close();
  const mf = new Miniflare(convertV4MiniflareOptions({ host: "127.0.0.1", port: 0, cf: false, workers: [{ name: "category-fixture", modules: true, script: "export default {fetch(){return new Response(null,{status:404})}}", compatibilityDate: "2026-09-01", d1Databases: { SOURCE: randomUUID(), TARGET: randomUUID(), MODERN: randomUUID() }, outboundService: () => new Response(null, { status: 403 }) }] }));
  try {
    const source = await mf.getD1Database("SOURCE", "category-fixture");
    const target = await mf.getD1Database("TARGET", "category-fixture");
    const modernTarget = await mf.getD1Database("MODERN", "category-fixture");
    for (const db of [source, target, modernTarget]) for (const { sql } of definitions) await db.prepare(sql).run();
    await source.batch([
      source.prepare("INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Fixture A','fixture-a',0),(2,'Fixture B','fixture-b',1)"),
      source.prepare("INSERT INTO categories(id,household_id,name,kind) VALUES(9,1,'Mercado','expense'),(10,2,'Salário','income')"),
      source.prepare("INSERT INTO expenses(id,household_id,amount_cents,description,category_id) VALUES(31,1,12345,'Synthetic',9)"),
    ]);
    const old = await createBackup(source, 7);
    assert.equal(old.schemaVersion, 7);
    const oldEncrypted = await encryptBackup(JSON.stringify(old), "synthetic-legacy-password");
    const oldText = await decryptBackup(oldEncrypted, "synthetic-legacy-password");
    assert.equal((await validateBackup(oldText)).schemaVersion, 7);
    assert.equal((await restoreIntoEmptyLocalDatabase(target, oldText)).verified, true);
    assert.deepEqual((await createBackup(target, 7)).snapshot, old.snapshot);
    const migration = readFileSync(new URL("../../drizzle/0008_category_appearance.sql", import.meta.url), "utf8").replace(/^--.*$/gm, "");
    for (const db of [source, target, modernTarget]) for (const sql of migration.split(";").map(s => s.trim()).filter(Boolean)) await db.prepare(sql).run();
    assert.deepEqual((await target.prepare("SELECT id,household_id,amount_cents,category_id FROM expenses").all()).results, [{ id: 31, household_id: 1, amount_cents: 12345, category_id: 9 }]);
    assert.deepEqual(await target.prepare("SELECT icon,color FROM categories WHERE id=9").first(), { icon: null, color: null });
    await source.prepare("UPDATE categories SET name=?,icon=?,color=? WHERE id=? AND household_id=?").bind("Mercado revisado", "home", "plum", 9, 1).run();
    await source.prepare("UPDATE categories SET icon='car' WHERE id=10 AND household_id=1").run();
    assert.equal((await source.prepare("SELECT icon FROM categories WHERE id=10").first()).icon, null);
    const modern = await createBackup(source);
    assert.equal(modern.schemaVersion, 8);
    assert.deepEqual(modern.snapshot.rows.categories.find(row => row[0] === "9").slice(-2), ["home", "plum"]);
    const encrypted = await encryptBackup(JSON.stringify(modern), "synthetic-modern-password");
    const text = await decryptBackup(encrypted, "synthetic-modern-password");
    assert.equal((await restoreIntoEmptyLocalDatabase(modernTarget, text)).verified, true);
    assert.deepEqual((await createBackup(modernTarget)).snapshot, modern.snapshot);
    await assert.rejects(restoreIntoEmptyLocalDatabase(target, text), /vazio/);
    const forged = structuredClone(modern); forged.schemaVersion = 7;
    const body = { ...forged }; delete body.integrity; forged.integrity = await backupHash(body);
    await assert.rejects(validateBackup(JSON.stringify(forged)), /colunas|Colunas/);
    const { build } = await import("esbuild");
    const { createRequire } = await import("node:module");
    const { drizzle } = await import("drizzle-orm/d1");
    const require = createRequire(import.meta.url);
    globalThis.__categoryFixtureDb = drizzle(source);
    globalThis.__categoryFixtureHousehold = 1;
    const compiled = await build({ entryPoints: ["app/api/finance/route.ts"], bundle: true, write: false, platform: "node", format: "cjs", packages: "external", plugins: [{ name: "local-category-adapters", setup(b) {
      b.onResolve({filter: /.*/}, args => {
        if (args.path === "../../../db") return {path:"db",namespace:"fixture"};
        if (args.path === "../../../db/tenancy") return {path:"tenancy",namespace:"fixture"};
        if (args.path.endsWith("/finance-data.ts")) return {path:"loader",namespace:"fixture"};
        if (args.path.endsWith("/observability/runtime.ts")) return {path:"logger",namespace:"fixture"};
      });
      b.onLoad({filter:/.*/,namespace:"fixture"}, args => ({loader:"js",contents:({
        db:'export function getDb(){return globalThis.__categoryFixtureDb}',
        tenancy:'export class AccessError extends Error{};export async function requireHousehold(){return {householdId:globalThis.__categoryFixtureHousehold,isAdmin:false}}',
        loader:'export class InvalidFinanceMonthsError extends Error{};export async function loadFinanceData(){throw new Error("Unused in mutation fixture")}',
        logger:'export function observabilityForRequest(){return {logger:{info(){},error(){}},config:{}}}',
      })[args.path]}));
    }}] });
    const fixture={exports:{}};
    new Function("require","module","exports",compiled.outputFiles[0].text)(require,fixture,fixture.exports);
    const call = (method, body, suffix="") => fixture.exports[method](new Request("https://fixture.invalid/api/finance"+suffix,{method,headers:{"Content-Type":"application/json"},...(body ? {body:JSON.stringify(body)} : {})}));
    let response=await call("PATCH",{type:"category",id:9,name:"Categoria persistida",kind:"expense",icon:"book",color:"gold"});
    assert.equal(response.status,200);
    assert.equal((await response.json()).category.icon,"book");
    assert.deepEqual(await source.prepare("SELECT name,icon,color FROM categories WHERE id=9").first(),{name:"Categoria persistida",icon:"book",color:"gold"});
    assert.equal((await call("PATCH",{type:"category",id:9,name:"Inválida",kind:"expense",icon:"arbitrary-script",color:"gold"})).status,400);
    assert.equal((await call("PATCH",{type:"category",id:10,name:"Outra família",kind:"income",icon:"home",color:"sage"})).status,403);
    assert.equal((await call("DELETE",null,"?type=category&id=9")).status,409);
    assert.equal((await source.prepare("SELECT amount_cents FROM expenses WHERE id=31").first()).amount_cents,12345);
    assert.equal((await call("POST",{type:"category",name:"Entrada bloqueada",kind:"income",icon:"income",color:"sage"})).status,403);
    globalThis.__categoryFixtureHousehold=2;
    response=await call("POST",{type:"category",name:"Receita sintética",kind:"income",icon:"income",color:"blue"});
    assert.equal(response.status,201);
    const created=(await response.json()).category;
    assert.equal((await call("DELETE",null,"?type=category&id="+created.id)).status,200);
    assert.equal((await call("PATCH",{type:"category",id:9,name:"Outra família",kind:"expense",icon:"home",color:"sage"})).status,404);
  } finally { delete globalThis.__categoryFixtureDb; delete globalThis.__categoryFixtureHousehold; await mf.dispose(); }
});
