import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "../db/schema.ts";
import { resolveTrustedIdentity } from "../app/lib/server/trusted-identity.ts";
import { AccessError } from "../app/lib/server/http-security.ts";
import * as validation from "../app/lib/validation.ts";

// Execute the actual server modules with synthetic runtime bindings only.
// No Worker, environment files, network, or existing database is loaded.
const require = createRequire(import.meta.url);
const logger = { debug() {}, warn() {}, error() {} };
function load(path, bindings) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const fixtureModule = { exports: {} };
  const fixtureRequire = name => {
    if (Object.hasOwn(bindings, name)) return bindings[name];
    if (name === "drizzle-orm") return require(name);
    throw new Error(`Unmocked dependency: ${name}`);
  };
  new Function("require", "module", "exports", output)(fixtureRequire, fixtureModule, fixtureModule.exports);
  return fixtureModule.exports;
}

async function fixture(run, config = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE households(id INTEGER PRIMARY KEY, name TEXT, slug TEXT UNIQUE, allow_income INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE household_members(id INTEGER PRIMARY KEY, household_id INTEGER, user_id TEXT UNIQUE, email TEXT UNIQUE, display_name TEXT, role TEXT DEFAULT 'member', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE categories(id INTEGER PRIMARY KEY, household_id INTEGER, name TEXT, kind TEXT);
    CREATE TABLE expenses(id INTEGER PRIMARY KEY, household_id INTEGER, payment_method TEXT);
    CREATE TABLE payment_methods(id INTEGER PRIMARY KEY, household_id INTEGER, key TEXT, name TEXT, is_card INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO households(id,name,slug) VALUES(10,'Synthetic A','a'),(20,'Synthetic B','b');
    INSERT INTO household_members(id,household_id,user_id,email,display_name) VALUES
      (101,10,'legacy-a','member@example.test','Member A'),
      (202,20,'legacy-b','other@example.test','Member B');
  `);
  const db = drizzle(async (sql, params, method) => {
    const stmt = sqlite.prepare(sql);
    if (method === "run") { stmt.run(...params); return { rows: [] }; }
    stmt.setReturnArrays(true);
    return { rows: method === "get" ? stmt.get(...params) : stmt.all(...params) };
  }, { schema });
  const tenancy = load("../db/tenancy.ts", {
    "server-only": {}, "cloudflare:workers": { env: { NODE_ENV: "production", ADMIN_EMAIL: "admin@example.test", ...config } },
    ".": { getDb: () => db }, "./schema": schema,
    "../app/lib/validation": validation,
    "../app/lib/server/http-security.ts": { AccessError },
    "../app/lib/server/trusted-identity.ts": { resolveTrustedIdentity },
    "../app/lib/server/observability/config.ts": { getObservabilityConfig: () => ({ slowAuthMs: Infinity }) },
    "../app/lib/server/observability/logger.ts": { createLogger: () => logger },
    "../app/lib/server/observability/request-context.ts": { createRequestContext: () => ({}) },
  });
  try { await run({ sqlite, db, tenancy }); } finally { sqlite.close(); }
}

const request = (email, extra = {}) => new Request("https://painel-financas.maioranoo.chatgpt.site/api/finance", { headers: { ...(email ? { "oai-authenticated-user-email": email } : {}), ...extra } });

test("only the two explicitly authorized emails can administer and switch wallets, regardless of name, family or owner role", async () => {
  await fixture(async ({tenancy,sqlite}) => {
    sqlite.exec("INSERT INTO household_members(id,household_id,email,display_name,role) VALUES(303,10,'authorized-a@example.test','João','member'),(404,20,'authorized-b@example.test','Dena','member'),(505,10,'impostor@example.test','João','owner'),(606,20,'old-admin@example.test','Administrator','owner')");
    for(const email of ['authorized-a@example.test','authorized-b@example.test']) {
      assert.equal((await tenancy.requireHousehold(request(email))).isAdmin,true);
      assert.equal((await tenancy.requireHousehold(request(email,{'x-household-id':'10'}))).householdId,10);
      assert.equal((await tenancy.requireHousehold(request(email,{'x-household-id':'20'}))).householdId,20);
    }
    for(const email of ['member@example.test','impostor@example.test','old-admin@example.test']) {
      const own=await tenancy.requireHousehold(request(email));
      assert.equal(own.isAdmin,false);
      await assert.rejects(tenancy.requireHousehold(request(email,{'x-household-id':String(own.householdId===10?20:10)})),{status:403});
    }
  },{ADMIN_EMAIL:'old-admin@example.test',HOUSEHOLD_ADMIN_EMAILS:' Authorized-A@example.test, authorized-b@example.test '});
});

test("missing cross-wallet allowlist denies the legacy administrator access to other wallets", async () => {
  await fixture(async ({tenancy}) => {
    assert.equal((await tenancy.requireHousehold(request('member@example.test'))).isAdmin,false);
    await assert.rejects(tenancy.requireHousehold(request('member@example.test',{'x-household-id':'20'})),{status:403});
  },{ADMIN_EMAIL:'member@example.test'});
});

test("email identifies the existing member and never reads or updates legacy userId", async () => {
  await fixture(async ({ tenancy, sqlite }) => {
    const before = sqlite.prepare("SELECT * FROM household_members ORDER BY id").all();
    for (const id of [undefined, "legacy-b", "new-external-id"]) {
      const context = await tenancy.requireHousehold(request(" MEMBER@EXAMPLE.TEST ", id ? { "oai-authenticated-user-id": id } : {}));
      assert.equal(context.memberId, 101);
      assert.equal(context.householdId, 10);
      assert.equal(context.isAdmin, false);
      assert.equal(Object.hasOwn(context, "userId"), false);
    }
    assert.deepEqual(sqlite.prepare("SELECT * FROM household_members ORDER BY id").all(), before);
  });
});

test("absent identity and bypass return 401; unknown email cannot use another member's ID", async () => {
  await fixture(async ({ tenancy, sqlite }) => {
    for (const req of [request(), request(undefined, { "OAI-Sites-Authorization": "Bearer synthetic" })]) {
      await assert.rejects(tenancy.requireHousehold(req), { status: 401 });
    }
    await assert.rejects(tenancy.requireHousehold(request("unknown@example.test", { "oai-authenticated-user-id": "legacy-a" })), { status: 403 });
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM household_members").get().n, 2);
  });
});

test("ordinary member cannot switch family or call administrative endpoints", async () => {
  await fixture(async ({ tenancy, db }) => {
    await assert.rejects(tenancy.requireHousehold(request("member@example.test", { "x-household-id": "20" })), { status: 403 });
    const admin = load("../app/api/admin/households/route.ts", {
      "../../../../db": { getDb: () => db }, "../../../../db/tenancy": tenancy,
      "../../../../db/schema": schema, "../../../lib/validation": validation,
      "../../security": {}, "../../../lib/server/observability/measure.ts": {},
      "../../../lib/server/observability/runtime.ts": { observabilityForRequest: () => ({ logger }) },
    });
    assert.equal((await admin.GET(request("member@example.test"))).status, 403);
  });
});

test("ordinary member cannot create, edit or remove administrative data", async () => {
  await fixture(async ({ tenancy, db, sqlite }) => {
    const before = sqlite.prepare("SELECT * FROM household_members ORDER BY id").all();
    const admin = load("../app/api/admin/households/route.ts", {
      "../../../../db": { getDb: () => db }, "../../../../db/tenancy": tenancy,
      "../../../../db/schema": schema, "../../../lib/validation": validation,
      "../../security": { assertSameSite() {}, readJsonObject() { throw new Error("Unauthorized body must not be processed"); } },
      "../../../lib/server/observability/measure.ts": {},
      "../../../lib/server/observability/runtime.ts": { observabilityForRequest: () => ({ logger }) },
    });
    for (const method of ["POST", "PATCH", "DELETE"]) {
      const response = await admin[method](request("member@example.test"));
      assert.equal(response.status, 403, method);
    }
    assert.deepEqual(sqlite.prepare("SELECT * FROM household_members ORDER BY id").all(), before);
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM households").get().n, 2);
  });
});

test("bootstrap only provisions explicitly configured founders; existing IDs remain intact", async () => {
  await fixture(async ({ tenancy, sqlite }) => {
    await assert.rejects(tenancy.requireHousehold(request("outsider@example.test")), { status: 403 });
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM households").get().n, 2);
    const founder = await tenancy.requireHousehold(request(" FOUNDER@EXAMPLE.TEST "));
    assert.equal(founder.isAdmin, true);
    const members = sqlite.prepare("SELECT email FROM household_members WHERE household_id=? ORDER BY email").all(founder.householdId);
    assert.deepEqual(members.map(row => row.email), ["father@example.test", "founder@example.test"]);
    const father = await tenancy.requireHousehold(request("father@example.test"));
    assert.equal(father.householdId, founder.householdId);
    assert.equal(father.isAdmin, false);
    assert.equal((await tenancy.requireHousehold(request("founder@example.test", { "x-household-id": "20" }))).householdId, 20);
    assert.equal(sqlite.prepare("SELECT user_id FROM household_members WHERE id=101").get().user_id, "legacy-a");
    assert.equal(sqlite.prepare("SELECT count(*) AS n FROM household_members WHERE household_id=?").get(founder.householdId).n, 2);
  }, { ADMIN_EMAIL: "founder@example.test", HOUSEHOLD_ADMIN_EMAILS: "founder@example.test", INITIAL_HOUSEHOLD_MEMBERS: "Founder|founder@example.test,Father|father@example.test" });
});
