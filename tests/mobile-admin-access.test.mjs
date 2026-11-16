import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
import { backupResponse } from "../app/lib/server/backup-response.ts";

const require = createRequire(import.meta.url);
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const output = buildSync({ entryPoints: ["app/components/app-shell.tsx"], bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", packages: "external" });
const fixture = { exports: {} };
new Function("require", "module", "exports", output.outputFiles[0].text)(require, fixture, fixture.exports);
const render = isAdmin => renderToStaticMarkup(createElement(fixture.exports.AppSidebar, { items: [], tab: "admin", onNavigate() {}, isAdmin, households: [], selectedHousehold: "1", householdName: "Família sintética", onHouseholdChange() {} }));

test("administrator keeps desktop access and uses More on mobile", () => {
  const html = render(true);
  assert.doesNotMatch(html, /mobile-admin-link/);

  assert.match(html, /Painel administrativo/);
});

test("ordinary member receives neither mobile nor desktop administration action", () => {
  const html = render(false);
  assert.doesNotMatch(html, /mobile-admin-link|Painel administrativo|Administração/);
});

test("direct backup call by a non-admin is denied before opening the export database", async () => {
  let opened = false;
  const response = await backupResponse(new Request("https://app.example/api/admin/backup", { method: "POST" }), async () => ({ isAdmin: false }), () => { opened = true; throw new Error("Must not open database"); });
  assert.equal(response.status, 403);
  assert.equal(opened, false);
});

test("More preserves admin access in both family modes without exposing it to members", () => {
  for (const allowIncome of [false, true]) for (const isAdmin of [false, true]) {
    const html = renderToStaticMarkup(createElement(fixture.exports.MobileMoreOptions, { allowIncome, isAdmin, households: [], selectedHousehold: "1", onNavigate() {}, onHouseholdChange() {} }));
    assert.equal(html.includes("Painel administrativo"), isAdmin);
    assert.equal(html.includes("Entradas"), allowIncome);
  }
});