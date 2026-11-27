import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {buildSync} from 'esbuild';import {CATEGORY_ICONS,CATEGORY_COLORS} from '../app/lib/category-appearance.ts';
const require=createRequire(import.meta.url),compiledModule={exports:{}};const bundle=buildSync({stdin:{contents:'export {CategoryIcon,categoryForMovement} from "./app/components/category-icon";export {MobileStatement} from "./app/components/mobile-statement";export {ExpenseTable,IncomeTable} from "./app/components/transactions";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiledModule,compiledModule.exports);const {CategoryIcon,categoryForMovement,MobileStatement,ExpenseTable,IncomeTable}=compiledModule.exports,{createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const expense={id:5,categoryId:10,category:'Nome repetido',description:'Despesa local',amountCents:12345,paymentMethod:'pix',person:'Ana',occurredAt:'2026-11-22',referenceMonth:null,importBatchId:null,installmentGroupId:'parcelas'};
const income={id:5,categoryId:20,category:'Nome repetido',description:'Receita local',amountCents:54321,person:'Ana',occurredAt:'2026-11-21'};
const categories=[{id:10,name:'Nome repetido',kind:'expense',iconKey:'home',colorKey:'red'},{id:20,name:'Nome repetido',kind:'income',iconKey:'briefcase',colorKey:'light-green'}];

test('Extrato preserva aparência personalizada da versão 71',()=>{
 const legacy={...categories[0],iconKey:'book',colorKey:'gold'};
 const html=render(ExpenseTable,{expenses:[expense],categories:[legacy],paymentName:()=> 'Pix',onDelete(){}});
 assert.match(html,/data-icon-key="book" data-color-key="gold"/);assert.match(html,/#795e29/);
});
test('consulta usa somente ID e tipo, sem procurar por nome ou manter cache entre famílias',()=>{
 const lookup=new Map(categories.map(c=>[c.id,c]));assert.equal(categoryForMovement(lookup,10,'expense'),categories[0]);assert.equal(categoryForMovement(lookup,20,'income'),categories[1]);assert.equal(categoryForMovement(lookup,10,'income'),undefined);assert.equal(categoryForMovement(lookup,999,'expense'),undefined);assert.equal(categoryForMovement(lookup,null,'expense'),undefined);assert.equal(categoryForMovement(new Map(),10,'expense'),undefined);
});
test('ícone compartilhado suporta o catálogo completo e padrões para registros antigos/sem categoria',()=>{
 for(const icon of CATEGORY_ICONS)for(const color of CATEGORY_COLORS){const html=render(CategoryIcon,{category:{id:1,name:'Teste',kind:'expense',iconKey:icon.key,colorKey:color.key}});assert.ok(html.includes(`data-icon-key="${icon.key}"`));assert.ok(html.includes(`data-color-key="${color.key}"`));}
 assert.match(render(CategoryIcon,{category:{id:1,name:'Antiga',kind:'expense'}}),/data-icon-key="tag" data-color-key="green"/);assert.match(render(CategoryIcon,{}),/data-icon-key="tag" data-color-key="neutral"/);
});
test('Extrato mobile exibe personalização por ID, preservando sinais, metadados e isolamento allowIncome',()=>{
 const props={expenses:[expense],incomes:[income],categories,allowIncome:true,type:'all',monthLabel:'Novembro',payments:[],paymentName:()=> 'Pix',onTypeChange(){},onOpenMonth(){},onImport(){},onNewExpense(){},onEditExpense(){},onDeleteExpense(){},onEditIncome(){},onDeleteIncome(){}};
 const html=render(MobileStatement,props);assert.match(html,/data-icon-key="home" data-color-key="red"/);assert.match(html,/data-icon-key="briefcase" data-color-key="light-green"/);for(const value of ['− R$','+ R$','Parcelado','Ana','Pix'])assert.ok(html.includes(value));
 const only=render(MobileStatement,{...props,allowIncome:false});assert.doesNotMatch(only,/data-icon-key="briefcase"|Receita local/);
 const noCategory=render(MobileStatement,{...props,categories:[]});assert.doesNotMatch(noCategory,/data-icon-key="home"|data-icon-key="briefcase"/);
});
test('listas desktop adotam ícones só quando solicitados e mantêm o HTML readonly sem alterações',()=>{
 const ep={expenses:[expense],paymentName:()=> 'Pix',onDelete(){}},ip={incomes:[income],onDelete(){}};
 assert.match(render(ExpenseTable,{...ep,categories}),/data-icon-key="home"/);assert.match(render(IncomeTable,{...ip,categories}),/data-icon-key="briefcase"/);
 for(const [component,props]of [[ExpenseTable,ep],[IncomeTable,ip]]){assert.equal(render(component,{...props,readonly:true,categories}),render(component,{...props,readonly:true}));assert.doesNotMatch(render(component,{...props,readonly:true}),/category-badge/);}
 assert.match(render(ExpenseTable,{...ep,categories}),/transaction-amount expense-amount/);assert.match(render(IncomeTable,{...ip,categories}),/transaction-amount income-amount/);
});
