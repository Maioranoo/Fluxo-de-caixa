import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {buildSync} from 'esbuild';
const require=createRequire(import.meta.url),compiled={exports:{}};const bundle=buildSync({stdin:{contents:'export * from "./app/lib/report-statement-navigation";export {ReportDonut} from "./app/components/mobile-finance-report";export {MobileStatement,selectMobileStatement} from "./app/components/mobile-statement";export {reportCategorySlices} from "./app/components/report-chart-data";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);const {statementFiltersForReportCategory,ReportDonut,MobileStatement,selectMobileStatement,reportCategorySlices}=compiled.exports,{createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server'),render=(component,props)=>renderToStaticMarkup(createElement(component,props));
test('destino usa ID e tipo, limpa filtros incompatíveis e respeita allowIncome',()=>{
 assert.deepEqual(statementFiltersForReportCategory({categoryId:10,kind:'expense'},true),{type:'expense',category:'10',query:'',payment:'all'});
 assert.equal(statementFiltersForReportCategory({categoryId:20,kind:'income'},false),null);
 assert.equal(statementFiltersForReportCategory({categoryId:-1,kind:'expense'},true),null);
 assert.equal(statementFiltersForReportCategory({categoryId:null,kind:'expense'},false).category,'uncategorized');
 assert.equal(statementFiltersForReportCategory({categoryId:20,kind:'income'},true).type,'income');
});
const expense={id:1,categoryId:10,category:'Mesmo nome',description:'Primeira',amountCents:100,person:'Ana',occurredAt:'2026-11-22',paymentMethod:'pix',referenceMonth:null,importBatchId:null},categories=[{id:10,name:'Mesmo nome',kind:'expense'},{id:11,name:'Mesmo nome',kind:'expense'},{id:20,name:'Mesmo nome',kind:'income'}];
test('categorias homônimas filtram somente o ID e tipo exatos',()=>{
 const expenses=[expense,{...expense,id:2,categoryId:11}],incomes=[{...expense,id:3,categoryId:20}];
 for(const [categoryId,kind,id]of [[10,'expense',1],[11,'expense',2],[20,'income',3]])assert.deepEqual(selectMobileStatement(expenses,incomes,true,statementFiltersForReportCategory({categoryId,kind},true)).map(r=>r.record.id),[id]);
});
test('Extrato inicia com filtro visível/removível e caminho de volta, sem busca ou pagamento anterior',()=>{
 const props={expenses:[expense,{...expense,id:2,categoryId:11}],incomes:[],categories,allowIncome:true,type:'expense',initialCategory:'10',onReturnToReport(){},monthLabel:'Novembro de 2026',payments:[],paymentName:()=> 'Pix',onTypeChange(){},onOpenMonth(){},onImport(){},onNewExpense(){},onEditExpense(){},onDeleteExpense(){},onEditIncome(){},onDeleteIncome(){}};
 const html=render(MobileStatement,props);assert.match(html,/Voltar ao Relatório/);assert.match(html,/Remover filtro de categoria/);assert.match(html,/1 movimentação encontrada/);assert.doesNotMatch(html,/Remover filtro de pagamento/);assert.match(html,/value=""/);
});
test('fatias são alvos reais, acessíveis por teclado, com identidade própria e geometria preservada',()=>{
 const slices=reportCategorySlices([expense,{...expense,id:2,categoryId:11}],categories);const html=render(ReportDonut,{slices,total:200,selected:null,onOpenCategory(){}});
 assert.equal((html.match(/role="button"/g)||[]).length,2);assert.equal((html.match(/tabindex="0"/g)||[]).length,2);assert.match(html,/<path[^>]+data-category-key="expense:10"/);assert.match(html,/<path[^>]+data-category-key="expense:11"/);assert.match(html,/Abrir Extrato/);
});
