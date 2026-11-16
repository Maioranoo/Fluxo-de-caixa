import { readFileSync, readdirSync } from "node:fs";
// Trusted, versioned local migrations only. Never execute SQL from a backup file.
export async function initializeLocalBackupSchema(db, schemaVersion = 8) {
  if (schemaVersion !== 7 && schemaVersion !== 8) throw new Error("Unsupported local schema");
  const directory = new URL("../../drizzle/", import.meta.url);
  for (const file of readdirSync(directory).filter(f => Number(f.match(/^[0-9]+/)?.[0]) <= schemaVersion && /^\d+.*\.sql$/.test(f)).sort()) {
    const sql = readFileSync(new URL(file, directory), "utf8").replace(/^--.*$/gm, "");
    for (const statement of sql.split(";").map(s => s.trim()).filter(Boolean)) await db.prepare(statement).run();
  }
}
