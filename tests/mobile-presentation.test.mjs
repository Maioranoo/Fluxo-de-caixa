import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
import { mobileNavigationItems, mobileLaunchTarget, mobileActiveDestination } from "../app/lib/mobile-navigation.ts";

const require = createRequire(import.meta.url);
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const compiled = buildSync({
  stdin: { contents: 'export { StatusNotice } from "./app/components/ui"; export { FinancialSummary } from "./app/components/finance-summary"; export { MobileMoreOptions, MobileNavigation } from "./app/components/app-shell"; export { MobileMoreMenu } from "./app/components/mobile-more-menu";', resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", packages: "external",
});
const compiledModule = { exports: {} };
new Function("require", "module", "exports", compiled.outputFiles[0].text)(require, compiledModule, compiledModule.exports);
const { FinancialSummary, MobileMoreOptions, MobileMoreMenu, MobileNavigation, StatusNotice } = compiledModule.exports;

test("mobile has five destinations (Metas included) and launches expenses directly without income", () => {
  assert.deepEqual(mobileNavigationItems.map(item => item.id), ["resumo", "gastos", "lancar", "metas", "mais"]);
  assert.equal(mobileActiveDestination("metas"), "metas");
  assert.equal(mobileLaunchTarget(false), "novo");
  assert.equal(mobileLaunchTarget(true), "launch");
  for (const tab of ["categorias", "relatorio", "admin"]) assert.equal(mobileActiveDestination(tab), "mais");
  assert.equal(mobileActiveDestination("entradas"), "gastos");
  assert.equal(mobileNavigationItems[1].label, "Extrato");
  assert.equal(mobileActiveDestination("novo"), "lancar");
});

test("expense-only summary never renders stale income or a computed balance", () => {
  const html = renderToStaticMarkup(createElement(FinancialSummary, { allowIncome: false, monthLabel: "Novembro de 2026", expensesTotal: 360000, incomeTotal: 785000, balance: 425000, expenseCount: 6, incomeCount: 2 }));
  assert.match(html, /3\.600,00/);
  assert.doesNotMatch(html, /7\.850|4\.250|Saldo|Entradas|receita/i);
  assert.match(html, /6 lançamentos/);
  const empty = renderToStaticMarkup(createElement(FinancialSummary, { allowIncome: false, monthLabel: "Novembro", expensesTotal: 0, incomeTotal: 0, balance: 0, expenseCount: 0, incomeCount: 0 }));
  assert.match(empty, /0,00/);
  assert.doesNotMatch(empty, /NaN|undefined|Saldo|Entradas/);
});

test("income-enabled summary preserves income, expense and monthly balance", () => {
  const html = renderToStaticMarkup(createElement(FinancialSummary, { allowIncome: true, monthLabel: "Novembro", expensesTotal: 360000, incomeTotal: 785000, balance: 425000, expenseCount: 6, incomeCount: 2 }));
  for (const amount of [/3\.600,00/, /7\.850,00/, /4\.250,00/]) assert.match(html, amount);
});

test("mobile menu exposes existing destinations according to income/admin permissions", () => {
  const props = { allowIncome: false, isAdmin: false, households: [{ id: 1, name: "Família sintética", allowIncome: false }, { id: 2, name: "Outra família", allowIncome: true }], selectedHousehold: "1", householdName: "Família sintética", currentMember: "Ana Exemplo", onNavigate() {}, onHouseholdChange() {}, onImport() {} };
  const html = renderToStaticMarkup(createElement(MobileMoreOptions, props));
  assert.match(html, /Categorias/); assert.match(html, /Relatório/);
  assert.match(html, /Família sintética/); assert.match(html, /Ana Exemplo/);
  assert.match(html, /Importações/);
  assert.match(html, /Navegar/); assert.match(html, /Organizar/);
  assert.doesNotMatch(html, /Entradas|administrativo|Selecionar carteira/);
  const income = renderToStaticMarkup(createElement(MobileMoreOptions, { ...props, allowIncome: true }));
  assert.match(income, /Entradas/);
  const unifiedMenu = renderToStaticMarkup(createElement(MobileMoreMenu, { ...props, allowIncome: true }));
  assert.doesNotMatch(unifiedMenu, /Entradas/);
  assert.match(unifiedMenu, /Importações/);
  assert.doesNotMatch(unifiedMenu, /Contas a Pagar e Receber/);
  const admin = renderToStaticMarkup(createElement(MobileMoreOptions, { ...props, isAdmin: true, households: [{ id: 1, name: "Família sintética", allowIncome: false }] }));
  assert.match(admin, /administrativo/); assert.match(admin, /Selecionar carteira/);
  assert.doesNotMatch(admin, /Entradas/);
});

test("mobile navigation identifies the transaction form as its active destination", () => {
  const html = renderToStaticMarkup(createElement(MobileNavigation, { items: mobileNavigationItems, tab: "lancar", onNavigate() {} }));
  assert.equal((html.match(/<button/g) ?? []).length, 5);
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  assert.match(html, /aria-current="page"[^>]*><svg[^>]*aria-hidden="true"/);
  assert.doesNotMatch(html, /main-action/);
});


test("notice severity is explicit regardless of the wording", () => {
  const render = (message, tone) => renderToStaticMarkup(createElement(StatusNotice, { message, tone, onClose() {} }));
  for (const message of ["Informe um valor válido.", "Falha de conexão.", "Mensagem sem palavra-chave."]) {
    const html = render(message, "error");
    assert.match(html, /class="notice error" role="alert"/);
    assert.doesNotMatch(html, /class="notice success"/);
  }
  assert.match(render("Servidor confirmou a operação.", "success"), /class="notice success" role="status"/);
  assert.match(render("Salvando…", "info"), /class="notice info" role="status"/);
});
