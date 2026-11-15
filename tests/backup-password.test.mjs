import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { encryptBackup, decryptBackup } from "../app/lib/backup-crypto.ts";

test("new backups reject passwords outside 8–50 characters", async () => {
  for (const length of [7, 51]) {
    await assert.rejects(encryptBackup("synthetic", "x".repeat(length)), /8.*50/);
  }
});

test("both password boundaries encrypt and decrypt without changing the format", async () => {
  for (const length of [8, 50]) {
    const password = "x".repeat(length);
    const encrypted = await encryptBackup("synthetic", password);
    assert.equal(await decryptBackup(encrypted, password), "synthetic");
    const envelope = JSON.parse(encrypted);
    assert.equal(envelope.version, 1);
    assert.equal(envelope.cipher, "AES-256-GCM");
    assert.equal(envelope.kdf, "PBKDF2-SHA256");
    assert.equal(envelope.iterations, 310_000);
  }
});

test("existing backups retain support for legacy passwords longer than 50", async () => {
  const source = execFileSync("git", ["show", "35dd1743e42492d4e2915ecb5dd845fa35f9615f:app/lib/backup-crypto.ts"], { encoding: "utf8" });
  const legacy = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source)).toString("base64")}`);
  const password = "x".repeat(256);
  const encrypted = await legacy.encryptBackup("synthetic legacy", password);
  assert.equal(await decryptBackup(encrypted, password), "synthetic legacy");
  const current = await encryptBackup("synthetic current", "12345678");
  assert.equal(await legacy.decryptBackup(current, "12345678"), "synthetic current");
});
