import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
import { mobileNavigationItems, mobileLaunchTarget, mobileActiveDestination } from "../app/lib/mobile-navigation.ts";

const require = createRequire(import.meta.url);
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const compiled = buildSync({
  stdin: { contents: 'export { StatusNotice } from "./app/components/ui"; export { FinancialSummary } from "./app/components/finance-summary"; export { MobileNavigation } from "./app/components/app-shell";', resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "cjs", jsx: "automatic", packages: "external",
});
const compiledModule = { exports: {} };
new Function("require", "module", "exports", compiled.outputFiles[0].text)(require, compiledModule, compiledModule.exports);
const { FinancialSummary, MobileNavigation, StatusNotice } = compiledModule.exports;

test("mobile keeps five destinations and launches expenses directly without income", () => {
  assert.deepEqual(mobileNavigationItems.map(item => item.id), ["resumo", "gastos", "lancar", "relatorio", "categorias"]);
  assert.equal(mobileActiveDestination("relatorio"), "relatorio");
  assert.equal(mobileNavigationItems[3].label, "Relatórios");
  assert.equal(mobileLaunchTarget(false), "novo");
  assert.equal(mobileLaunchTarget(true), "launch");
  assert.equal(mobileActiveDestination("categorias"), "categorias");
  assert.equal(mobileActiveDestination("entradas"), "lancar");
  assert.equal(mobileActiveDestination("admin"), "admin");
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

test("mobile footer is identical for administrators and members in both family modes", () => {
  for (const allowIncome of [false, true]) for (const isAdmin of [false, true]) {
    const html = renderToStaticMarkup(createElement(MobileNavigation, { items: mobileNavigationItems, tab: "categorias", onNavigate() {}, allowIncome, isAdmin }));
    assert.equal((html.match(/<button/g) ?? []).length, 5);
    assert.match(html, /aria-current="page"[^>]*>[\s\S]*?Categorias/);
    assert.doesNotMatch(html, />Mais<|administrativo|Selecionar carteira/);
    assert.equal(mobileNavigationItems[2].id, "lancar");
  }
});

test("launch is an action rather than a current page in the mobile navigation", () => {
  const html = renderToStaticMarkup(createElement(MobileNavigation, { items: mobileNavigationItems, tab: "lancar", onNavigate() {} }));
  assert.equal((html.match(/<button/g) ?? []).length, 5);
  assert.doesNotMatch(html, /aria-current="page"/);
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


test("summary expands the latest three rows inline without navigation or hidden income", () => {
  const expenses = [1,4,2,3].map(id=>({id, occurredAt:"2026-11-"+String(id).padStart(2,"0"), description:"Compra "+id, amountCents:id*100}));
  for (const allowIncome of [false,true]) {
    const html=renderToStaticMarkup(createElement(FinancialSummary,{allowIncome,monthLabel:"Novembro",expensesTotal:1000,incomeTotal:0,balance:0,expenseCount:4,incomeCount:0,expenses}));
    assert.match(html, /<details class="summary-recent"><summary>Mostrar últimos gastos/);
    assert.doesNotMatch(html, /Compra 1|Mostrar todos|<a /);
    assert.ok(html.indexOf("Compra 4") < html.indexOf("Compra 3"));
    assert.ok(html.indexOf("Compra 3") < html.indexOf("Compra 2"));
    assert.equal(html.includes("Mostrar últimas entradas"),allowIncome);
    assert.equal((html.match(/<li>/g)??[]).length,3);
  }
});
