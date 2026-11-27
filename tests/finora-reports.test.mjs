import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {buildSync} from 'esbuild';
const require=createRequire(import.meta.url),compiled={exports:{}};const bundle=buildSync({stdin:{contents:'export * from "./app/components/report-chart-data";export * from "./app/components/mobile-finance-report";export {ExpenseTable,IncomeTable} from "./app/components/transactions";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {reportCategorySlices,donutSegments,MobileFinanceReport,ExpenseTable,IncomeTable}=compiled.exports,{createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server'),render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const categories=[{id:10,name:'Igual',kind:'expense',iconKey:'home',colorKey:'red'},{id:11,name:'Igual',kind:'expense',iconKey:'car',colorKey:'light-green'},{id:20,name:'Igual',kind:'income',iconKey:'briefcase',colorKey:'green'},{id:30,name:'Antiga',kind:'expense',iconKey:null,colorKey:null}];
const expense={id:1,categoryId:10,category:'Igual',description:'Despesa local',amountCents:101,paymentMethod:'pix',person:'Ana',occurredAt:'2026-11-22',referenceMonth:null,importBatchId:null},income={...expense,id:2,categoryId:20,description:'Receita local',amountCents:777};

test('relatórios preservam o ícone e a cor personalizados na versão 71',()=>{
 const legacy=categories.map(c=>c.id===10?{...c,iconKey:'dining',colorKey:'plum'}:c);
 const slices=reportCategorySlices([expense],legacy);assert.equal(slices[0].color,'#715178');
 const html=render(MobileFinanceReport,{allowIncome:false,monthLabel:'Novembro',expenses:[expense],incomes:[],categories:legacy,expensesTotal:101,incomeTotal:0,paymentName:()=> 'Pix',onPrint(){}});
 assert.match(html,/data-icon-key="dining"/);assert.match(html,/data-color-key="plum"/);
});
test('fatias por ID/tipo preservam centavos, nomes duplicados, legadas e ausentes sem misturar receitas',()=>{
 const rows=[expense,{...expense,id:2,categoryId:11,amountCents:202},{...expense,id:3,categoryId:10,amountCents:303},{...expense,id:4,categoryId:30,category:'Antiga',amountCents:404},{...expense,id:5,categoryId:null,category:null,amountCents:505}];const before=structuredClone(rows),slices=reportCategorySlices(rows,categories);
 assert.equal(slices.reduce((s,r)=>s+r.total,0),1515);assert.equal(slices.length,4);assert.equal(slices.find(s=>s.categoryId===10).total,404);assert.equal(slices.find(s=>s.categoryId===11).category.iconKey,'car');assert.equal(slices.find(s=>s.categoryId===null).category,null);assert.deepEqual(rows,before);assert.ok(Math.abs(slices.reduce((s,r)=>s+r.ratio,0)-1)<1e-12);
 assert.equal(reportCategorySlices([{...expense,categoryId:20}],categories)[0].category,null);assert.equal(reportCategorySlices([expense],[])[0].category,null);
});
test('geometria da rosca usa proporções exatas sem mínimo artificial para fatias pequenas',()=>{
 const slices=reportCategorySlices([expense,{...expense,id:2,categoryId:11,amountCents:999899}],categories),segments=donutSegments(slices);assert.ok(Math.abs(segments.reduce((s,r)=>s+r.sweep,0)-360)<1e-10);assert.ok(segments.find(s=>s.categoryId===10).sweep<1);assert.deepEqual(donutSegments([]),[]);const single=donutSegments(reportCategorySlices([expense],categories));assert.equal(single[0].sweep,360);assert.equal(single[0].start,0);
});
test('relatório mobile usa somente mês carregado, totais reais, categorias controladas e impressão',()=>{
 const props={allowIncome:true,monthLabel:'Novembro de 2026',expenses:[expense],incomes:[income],categories,expensesTotal:101,incomeTotal:777,paymentName:()=> 'Pix',onPrint(){}};const html=render(MobileFinanceReport,props);
 for(const text of ['Receitas x despesas','Distribuição por categoria','1,01','7,77','100%','data-icon-key="home"','Imprimir / salvar PDF'])assert.ok(html.includes(text),text);assert.match(html,/aria-pressed="false"/);assert.doesNotMatch(html,/3 meses|Planejado|Comparado a|NaN|Infinity/);
 const only=render(MobileFinanceReport,{...props,allowIncome:false});assert.doesNotMatch(only,/Receita local|7,77|Receitas x despesas|Saldo do mês/);assert.match(only,/Despesas do mês/);
 const empty=render(MobileFinanceReport,{...props,expenses:[],incomes:[],expensesTotal:0,incomeTotal:0});assert.match(empty,/Nenhuma movimentação neste período/);assert.doesNotMatch(empty,/NaN|Infinity/);
});
test('ícones readonly exigem opção explícita; demais consumidores e ações mantêm comportamento anterior',()=>{
 const ep={expenses:[expense],paymentName:()=> 'Pix',onDelete(){},readonly:true,categories},ip={incomes:[income],onDelete(){},readonly:true,categories};
 assert.doesNotMatch(render(ExpenseTable,ep),/data-icon-key/);assert.match(render(ExpenseTable,{...ep,showCategoryAppearance:true}),/data-icon-key="home"/);assert.doesNotMatch(render(IncomeTable,ip),/data-icon-key/);assert.match(render(IncomeTable,{...ip,showCategoryAppearance:true}),/data-icon-key="briefcase"/);
 assert.doesNotMatch(render(ExpenseTable,{...ep,showCategoryAppearance:true}),/row-actions/);assert.match(render(IncomeTable,{...ip,showCategoryAppearance:true}),/transaction-amount income-amount/);
});
