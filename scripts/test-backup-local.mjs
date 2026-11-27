import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Workerd creates nested temporary paths; deep worktree paths exceed Windows limits.
const scratchRoot = path.join(tmpdir(), "ffbk-local");
fs.mkdirSync(scratchRoot, { recursive: true });
const scratch = fs.mkdtempSync(path.join(scratchRoot, "disposable-"));
const runtimeEnv = {
  SystemRoot: process.env.SystemRoot || "C:\\Windows", WINDIR: process.env.WINDIR || "C:\\Windows",
  PATH: path.dirname(process.execPath) + path.delimiter + path.join(process.env.SystemRoot || "C:\\Windows", "System32"),
  TEMP: scratch, TMP: scratch, NODE_ENV: "test", NO_COLOR: "1",
};
try {
  const result = spawnSync(process.execPath, ["--experimental-strip-types", "--test", "--test-concurrency=1", "tests/integration/backup.integration.mjs", "tests/integration/category-backup-compat.integration.mjs", "tests/integration/commitment-settlements.integration.mjs", "tests/integration/settlement-reversals.integration.mjs", "tests/integration/request-idempotency.integration.mjs"], { cwd: root, env: runtimeEnv, encoding: "utf8", timeout: 300_000, maxBuffer: 1024 * 1024 });
  process.stdout.write(result.stdout || ""); process.stderr.write(result.stderr || "");
  process.exitCode = result.status === 0 ? 0 : 1;
} finally {
  const resolved = fs.realpathSync(scratch);
  if (path.dirname(resolved).toLowerCase() !== fs.realpathSync(scratchRoot).toLowerCase() || !path.basename(resolved).startsWith("disposable-")) throw new Error("Invalid disposable path");
  fs.rmSync(resolved, { recursive: true });
}
