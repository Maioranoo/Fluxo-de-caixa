import test from "node:test";
import assert from "node:assert/strict";
import { BACKUP_TABLES } from "../app/lib/server/backup.ts";
import { backupResponse } from "../app/lib/server/backup-response.ts";

const message = "Schema desconhecido ou backup incompatível.";
const request = () => new Request("https://app.example/api/admin/backup", { method: "POST" });
const database = snapshot => ({ prepare: () => ({ first: async () => ({ payload: JSON.stringify(snapshot) }) }) });
const authorize = async () => ({ isAdmin: true });
const call = (snapshot, flag) => backupResponse(request(), authorize, () => database(snapshot), flag);
const broken = { unknown: ["fixture_unknown_table"], definitions: [["sensitive-ddl-marker"]], sequences: [], rows: { secret: "sensitive-record-marker" } };

test("diagnostics are disabled by default and require the exact enabled value", async () => {
  for (const flag of [undefined, () => "false", () => true]) {
    const response = await call(broken, flag);
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { error: message });
  }
});

test("enabled diagnostics contain only the indicators and unknown table names", async () => {
  for (const snapshot of [null, broken, { unknown: "secret", definitions: {}, sequences: null }, { unknown: [], definitions: [], sequences: {} }]) {
    const response = await call(snapshot, () => "true");
    assert.equal(response.status, 422);
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    const body = await response.json();
    assert.deepEqual(body, { error: message, diagnostics: {
      snapshotPresent: !!snapshot,
      unknownIsArray: Array.isArray(snapshot?.unknown),
      unknownCount: Array.isArray(snapshot?.unknown) ? snapshot.unknown.length : null,
      unknownTableNames: Array.isArray(snapshot?.unknown) ? snapshot.unknown.filter(name => typeof name === "string") : null,
      definitionsIsArray: Array.isArray(snapshot?.definitions),
      sequencesIsArray: Array.isArray(snapshot?.sequences),
    } });
    assert.doesNotMatch(JSON.stringify(body), /sensitive|secret/);
  }
});

test("malformed unknown entries cannot expose nested records or DDL", async () => {
  const response = await call({ ...broken, unknown: ["fixture_unknown_table", { email: "sensitive-record-marker" }, null, 42] }, () => "true");
  assert.equal(response.status, 422);
  const body = await response.json();
  assert.deepEqual(body.diagnostics.unknownTableNames, ["fixture_unknown_table"]);
  assert.equal(body.diagnostics.unknownCount, 4);
  assert.doesNotMatch(JSON.stringify(body), /sensitive|email|secret/);
});

test("non-admin cannot reach diagnostics or database", async () => {
  const unreachable = () => { throw new Error("Must not be reached"); };
  const response = await backupResponse(request(), async () => ({ isAdmin: false }), unreachable, unreachable);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).diagnostics, undefined);
});

test("successful exports and other validation errors remain unchanged", async () => {
  const snapshot = { unknown: [], definitions: [], sequences: [],
    rows: Object.fromEntries(BACKUP_TABLES.map(t => [t.name, []])),
    columnOrder: Object.fromEntries(BACKUP_TABLES.map(t => [t.name, t.columns.map(c => c.name)])),
    info: Object.fromEntries(BACKUP_TABLES.map(t => [t.name, t.columns.map(c => [c.name, c.integer ? "INTEGER" : "TEXT"])])),
  };
  const response = await call(snapshot, () => "true");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.format, "financas-familia-backup");
  assert.equal(body.diagnostics, undefined);
  snapshot.rows = {};
  const invalid = await call(snapshot, () => "true");
  assert.equal(invalid.status, 422);
  assert.deepEqual(await invalid.json(), { error: "Conjunto de tabelas incompleto." });
});
