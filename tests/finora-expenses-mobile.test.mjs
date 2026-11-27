import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const require = createRequire(import.meta.url);
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const compiled = {exports:{}};
const bundle = buildSync({stdin:{contents:'export * from "./app/components/mobile-expenses";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const { selectMobileExpenses, MobileExpenseCard, MobileExpenses, MobileExpensesLoading } = compiled.exports;
const rows = [
  {id:1,amountCents:1000,description:'Mercado',categoryId:1,category:'Alimentação',paymentMethod:'pix',person:'Ana Exemplo',occurredAt:'2026-11-05',importBatchId:null},
  {id:2,amountCents:2000,description:'Compra (2/3)',categoryId:2,category:'Lazer',paymentMethod:'card',person:'Bruno Exemplo',occurredAt:'2026-11-12',importBatchId:null,installmentGroupId:'series'},
  {id:3,amountCents:3500,description:'Importado',categoryId:null,category:null,paymentMethod:null,person:null,occurredAt:null,referenceMonth:'2026-11',importBatchId:2},
  {id:4,amountCents:1500,description:'Cinema',categoryId:2,category:'Lazer',paymentMethod:'pix',person:'Ana Exemplo',occurredAt:'2026-11-12',importBatchId:null},
];

test('busca ignora acentos e combina categoria/pagamento sem mutar a lista',()=>{
  const before=structuredClone(rows);
  assert.deepEqual(selectMobileExpenses(rows,{query:'alimentacao',category:'1',payment:'pix'}).map(row=>row.id),[1]);
  assert.deepEqual(selectMobileExpenses(rows,{query:'compra',category:'2',payment:'pix'}),[]);
  assert.deepEqual(rows,before);
});

test('ordena primeiro os gastos mais recentes, desempata por ID e preserva importados sem data',()=>{
  assert.deepEqual(selectMobileExpenses(rows,{query:'',category:'all',payment:'all'}).map(row=>row.id),[4,2,1,3]);
  assert.equal(selectMobileExpenses(rows,{query:'importado',category:'all',payment:'all'})[0].referenceMonth,'2026-11');
});

test('card mantém parcela, valor, integrante e ações separadas de editar e excluir',()=>{
  const html=renderToStaticMarkup(createElement(MobileExpenseCard,{expense:rows[1],paymentName:()=> 'Cartão de teste',onEdit(){},onDelete(){}}));
  for(const text of ['Compra (2/3)','Parcelado','Bruno Exemplo','12/11/2026','20,00','Cartão de teste']) assert.ok(html.includes(text));
  assert.match(html,/aria-label="Editar gasto:/);
  assert.match(html,/aria-label="Excluir gasto:/);
  assert.equal((html.match(/<button/g)||[]).length,2);
});

test('card importado sem campos opcionais não inventa data, pessoa ou categoria',()=>{
  const html=renderToStaticMarkup(createElement(MobileExpenseCard,{expense:rows[2],paymentName:()=> 'Não informado',onEdit(){},onDelete(){}}));
  for(const text of ['Sem categoria','Data não informada','Integrante não informado','Importado']) assert.ok(html.includes(text));
  assert.doesNotMatch(html,/undefined|NaN/);
});

test('valores extensos recebem uma linha própria sem perder centavos',()=>{
  const html=renderToStaticMarkup(createElement(MobileExpenseCard,{expense:{...rows[0],amountCents:99999999999},paymentName:()=> 'Pix',onEdit(){},onDelete(){}}));
  assert.match(html,/data-wide-value="true"/);
  assert.match(html,/999\.999\.999,99/);
});

test('estado vazio mantém acesso ao novo gasto e à importação sem misturar receitas',()=>{
  const html=renderToStaticMarkup(createElement(MobileExpenses,{expenses:[],monthLabel:'Novembro de 2026',categories:[],payments:[],category:'all',payment:'all',paymentName:()=>'',onCategoryChange(){},onPaymentChange(){},onOpenMonth(){},onImport(){},onNewExpense(){},onEdit(){},onDelete(){}}));
  assert.match(html,/Nenhum gasto neste período/);
  assert.match(html,/Importar arquivo/);
  assert.match(html,/Adicionar gasto/);
  assert.doesNotMatch(html,/Receitas|Planejada|Atrasada|Ocultar valores/);
  const loading=renderToStaticMarkup(createElement(MobileExpensesLoading));
  assert.match(loading,/Carregando gastos/);
  assert.doesNotMatch(loading,/R\$/);
});
