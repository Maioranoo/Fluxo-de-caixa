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
const { recentMovements, MobileFinanceSummary, MobileSummaryLoading, MobileRecentMovements, summaryDomIds } = compiled.exports;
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

test('hidratação: ids ARIA do Resumo não dependem da posição na árvore e as relações apontam para elementos existentes', () => {
  const scoped = {...props, allowIncome:true, idScope:'1-2026-11'};
  const plain = renderToStaticMarkup(createElement(MobileFinanceSummary, scoped));
  // Same component under a different root composition (extra siblings/fork), as the framework may do on the client.
  const nested = renderToStaticMarkup(createElement('div', null, createElement('span', null, 'a'), createElement('span', null, 'b'), createElement('section', null, [createElement('i', {key:'x'}), createElement(MobileFinanceSummary, {...scoped, key:'s'})])));
  const ids = html => [...html.matchAll(/(?:\sid|aria-controls|aria-labelledby)="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids(nested), ids(plain), 'mesma árvore de ids em qualquer posição');
  const {recent, categories} = summaryDomIds('1-2026-11');
  assert.equal((plain.match(new RegExp(`aria-controls="${recent}"`, 'g')) ?? []).length, 2, 'os dois botões controlam a lista de recentes');
  assert.match(plain, new RegExp(`<div id="${recent}" hidden=""`));
  assert.match(plain, new RegExp(`aria-labelledby="${categories}"`));
  assert.match(plain, new RegExp(`<h2 id="${categories}">Onde você gastou</h2>`));
  assert.doesNotMatch(plain, /_R_|«/, 'sem ids gerados por useId');
});

test('ids do Resumo são únicos por família e mês e sempre seguros para HTML', () => {
  const a = summaryDomIds('1-2026-11'), b = summaryDomIds('2-2026-11'), c = summaryDomIds('1-2026-12');
  assert.notEqual(a.recent, b.recent); assert.notEqual(a.recent, c.recent); assert.notEqual(a.recent, a.categories);
  assert.match(summaryDomIds('1 "><x>').recent, /^finora-summary-1-x-recentes$/);
  assert.equal(summaryDomIds('').recent, 'finora-summary-resumo-recentes');
  assert.equal(summaryDomIds().categories, 'finora-summary-resumo-categorias');
});
