import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { randomUUID } from "node:crypto";
import { decryptBackup } from "../../app/lib/backup-crypto.ts";
import { restoreIntoEmptyLocalDatabase, validateBackup } from "../../app/lib/server/backup.ts";
import { initializeLocalBackupSchema } from "./backup-local-schema.mjs";

let mf;
try {
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 2 * 1024 * 1024 + 8192) throw new Error();
  }
  const { encrypted, password } = JSON.parse(input); input = "";
  const plaintext = await decryptBackup(encrypted, password);
  const manifest = await validateBackup(plaintext);
  mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    name: "local-backup-verification", modules: true, script: "export default {fetch(){return new Response(null,{status:404})}}",
    compatibilityDate: "2026-09-01", d1Databases: { LOCAL_ONLY: randomUUID() },
    outboundService: () => new Response(null, { status: 403 }),
  }] }));
  const db = await mf.getD1Database("LOCAL_ONLY", "local-backup-verification");
  await initializeLocalBackupSchema(db, manifest.schemaVersion);
  const result = await restoreIntoEmptyLocalDatabase(db, plaintext);
  const check = await db.prepare("PRAGMA quick_check").first();
  if (!check || Object.values(check)[0] !== "ok" || (await db.prepare("PRAGMA foreign_key_check").all()).results.length) throw new Error();
  console.log(JSON.stringify({ localOnly: true, restorationVerified: result.verified, counts: result.counts, databaseRetained: false }));
} catch {
  console.error("Falha na verificação local. Senha, integridade, schema ou restauração incompatível. Nenhum dado foi enviado a um banco remoto.");
  process.exitCode = 1;
} finally { if (mf) await mf.dispose(); }
