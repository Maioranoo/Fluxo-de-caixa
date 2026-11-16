import test from "node:test";
import assert from "node:assert/strict";
import { backupResponse } from "../app/lib/server/backup-response.ts";

test("schema errors expose only the original message, never snapshot details", async () => {
  for (const snapshot of [null, { unknown: ["private-table-marker"], definitions: [["private-ddl-marker"]], sequences: [] }, { unknown: "private-record-marker" }]) {
    const db = { prepare: () => ({ first: async () => ({ payload: JSON.stringify(snapshot) }) }) };
    const response = await backupResponse(new Request("https://app.example/api/admin/backup", { method: "POST" }), async () => ({ isAdmin: true }), () => db);
    assert.equal(response.status, 422);
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    assert.deepEqual(await response.json(), { error: "Schema desconhecido ou backup incompatível." });
  }
});
