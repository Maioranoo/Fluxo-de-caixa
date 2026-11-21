import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const bundle = buildSync({ stdin: { contents: 'export * from "./app/components/mobile-finance-summary";', resolveDir: process.cwd() }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', packages: 'external' });
const compiled = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, compiled, compiled.exports);
const { recentMovements, MobileFinanceSummary, MobileSummaryLoading, MobileRecentMovements } = compiled.exports;
const expenses = [{ id: 1, amountCents: 20000, description: 'Mercado', occurredAt: null, category: null, person: null, paymentMethod: null }, { id: 2, amountCents: 5000, description: 'Ônibus', occurredAt: '2026-11-15', category: 'Transporte', person: 'Ana', paymentMethod: 'pix' }];
const props = { allowIncome: false, monthLabel: 'Novembro de 2026', expenses, incomes: [{ id: 3, description: 'Receita que não pode aparecer', amountCents: 9876500, occurredAt: '2026-11-05', person: 'Ana', category: 'Salário' }], expensesTotal: 25000, incomeTotal: 9876500, categories: [{name: 'Transporte',total: 25000}], paymentTotals: [], cardTotals: [], cardsTotal: 0, paymentName: () => 'Não informado', onNavigate() {}, onEditExpense() {}, onEditIncome() {} };

test('recentes são os três mais novos, com desempate por ID, sem alterar os dados', () => {
  const rows = [{id:1,occurredAt:'2026-10-01'},{id:3,occurredAt:'2026-11-02'},{id:4,occurredAt:'2026-11-02'},{id:5,occurredAt:null},{id:2,occurredAt:'2026-11-01'}];
  const before = structuredClone(rows);
  assert.deepEqual(recentMovements(rows).map(row => row.id), [4,3,2]);
  assert.deepEqual(rows, before);
});

test('modo somente despesas nunca expõe receita ou saldo residual', () => {
  const html = renderToStaticMarkup(createElement(MobileFinanceSummary, props));
  assert.match(html, /GASTOS DO MÊS/);
  assert.match(html, /250,00/);
  assert.doesNotMatch(html, /98\.765|Receita que|SALDO MENSAL|RECEITAS/);
  assert.match(html, /aria-expanded="false"/);
});

test('família com entradas mostra o saldo mensal exato e os indicadores', () => {
  const html = renderToStaticMarkup(createElement(MobileFinanceSummary, {...props, allowIncome:true, incomeTotal:40000}));
  assert.match(html, /SALDO MENSAL/);
  for (const amount of [/150,00/,/400,00/,/250,00/]) assert.match(html, amount);
  assert.match(html, /RECEITAS/);
});

test('recentes importados sem campos opcionais têm apresentação válida', () => {
  const html = renderToStaticMarkup(createElement(MobileRecentMovements, {type:'expense', rows: expenses, paymentName: props.paymentName, onEdit() {}, onViewAll() {}}));
  assert.match(html, /Sem categoria/);
  assert.match(html, /Data não informada/);
  assert.match(html, /Mercado/);
  assert.doesNotMatch(html, /undefined|NaN/);
});

test('vazio e carregamento não inventam movimentos ou valores', () => {
  const empty = renderToStaticMarkup(createElement(MobileFinanceSummary, {...props, expenses:[],expensesTotal:0,categories:[]}));
  assert.match(empty, /Sem gastos neste mês/);
  assert.doesNotMatch(empty, /NaN|undefined/);
  const loading = renderToStaticMarkup(createElement(MobileSummaryLoading));
  assert.match(loading, /role="status"/);
  assert.match(loading, /Carregando resumo/);
  assert.doesNotMatch(loading, /R\$/);
});
