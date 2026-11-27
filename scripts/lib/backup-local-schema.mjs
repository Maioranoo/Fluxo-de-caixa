import { readFileSync, readdirSync } from "node:fs";
// Trusted, versioned local migrations only. Never execute SQL from a backup file.
export async function initializeLocalBackupSchema(db, maximumVersion = Infinity) {
  const directory = new URL("../../drizzle/", import.meta.url);
  for (const file of readdirSync(directory).filter(f => /^\d+.*\.sql$/.test(f) && Number(f.split("_")[0]) <= maximumVersion).sort()) {
    const sql = readFileSync(new URL(file, directory), "utf8").replace(/^--.*$/gm, "");
    for (const statement of sql.split(";").map(s => s.trim()).filter(Boolean)) await db.prepare(statement).run();
  }
}
