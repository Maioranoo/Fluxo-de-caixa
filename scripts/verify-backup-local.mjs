import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [file, ...extra] = process.argv.slice(2);
if (!file || extra.length || !process.stdin.isTTY) throw new Error("Use: node scripts/verify-backup-local.mjs <arquivo.ffbackup> em terminal interativo. Nunca informe senha nos argumentos.");
if (fs.statSync(file).size > 2 * 1024 * 1024) throw new Error("Arquivo excede o limite seguro.");
const encrypted = fs.readFileSync(file, "utf8");
process.stdout.write("Senha do backup (entrada oculta): ");
process.stdin.setRawMode(true); process.stdin.setEncoding("utf8");
let password = "";
process.stdin.on("data", function receive(chunk) {
  for (const char of chunk) {
    if (char === "\u0003") { process.stdin.setRawMode(false); process.exit(130); }
    if (char === "\r" || char === "\n") {
      process.stdin.removeListener("data", receive); process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write("\n");
      void verify(); return;
    }
    if (char === "\u007f" || char === "\b") password = password.slice(0, -1);
    else if (password.length < 256) password += char;
  }
});
async function verify() {
  // Workerd creates nested temporary paths; deep worktree paths exceed Windows limits (same as test-backup-local.mjs).
  const scratchRoot = path.join(tmpdir(), "ffbk-verify");
  fs.mkdirSync(scratchRoot, { recursive: true });
  const scratch = fs.mkdtempSync(path.join(scratchRoot, "disposable-"));
  const env = {
    SystemRoot: process.env.SystemRoot || "C:\\Windows", WINDIR: process.env.WINDIR || "C:\\Windows",
    PATH: path.dirname(process.execPath) + path.delimiter + path.join(process.env.SystemRoot || "C:\\Windows", "System32"),
    TEMP: scratch, TMP: scratch, NODE_ENV: "test", NO_COLOR: "1",
  };
  const child = spawn(process.execPath, ["--experimental-strip-types", "scripts/lib/verify-backup-child.mjs"], { cwd: root, env, stdio: ["pipe", "inherit", "inherit"], windowsHide: true });
  const timer = setTimeout(() => child.kill(), 120_000);
  child.stdin.on("error", () => {});
  child.stdin.end(JSON.stringify({ encrypted, password })); password = "";
  child.once("error", () => { process.exitCode = 1; });
  child.once("close", code => {
    clearTimeout(timer);
    const resolved = fs.realpathSync(scratch);
    if (path.dirname(resolved).toLowerCase() !== fs.realpathSync(scratchRoot).toLowerCase() || !path.basename(resolved).startsWith("disposable-")) throw new Error("Invalid disposable path");
    fs.rmSync(resolved, { recursive: true }); process.exitCode = code === 0 ? 0 : 1;
  });
}
