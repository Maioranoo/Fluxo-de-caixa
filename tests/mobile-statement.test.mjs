import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
const require=createRequire(import.meta.url), compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export * from "./app/components/mobile-statement";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {selectMobileStatement,MobileStatement}=compiled.exports;
const expenses=[{id:1,amountCents:1000,description:'Compra (2/3)',categoryId:1,category:'Alimentação',paymentMethod:'pix',person:'Ana',occurredAt:'2026-11-12',referenceMonth:null,installmentGroupId:'group',importBatchId:null},{id:2,amountCents:2000,description:null,categoryId:null,category:null,paymentMethod:null,person:null,occurredAt:null,referenceMonth:'2026-11',importBatchId:4}];
const incomes=[{id:1,amountCents:3000,description:'Salário',categoryId:3,category:'Trabalho',person:'Bruno',occurredAt:'2026-11-18'}];
const filters={type:'all',query:'',category:'all',payment:'all'};
test('extrato mistura tipos sem colisão de IDs, ordena datas e mantém os registros originais',()=>{
 const original=structuredClone({expenses,incomes});const rows=selectMobileStatement(expenses,incomes,true,filters);
 assert.deepEqual(rows.map(r=>[r.type,r.record.id]),[['income',1],['expense',1],['expense',2]]);
 assert.equal(rows[0].record,incomes[0]);assert.deepEqual({expenses,incomes},original);
});
test('família somente despesas ignora receitas residuais mesmo com filtro de receitas',()=>{
 for(const type of ['all','income','expense'])assert.deepEqual(selectMobileStatement(expenses,incomes,false,{...filters,type}).map(r=>r.type),['expense','expense']);
});
test('busca, categoria, pagamentos e tipos respeitam os campos existentes',()=>{
 assert.equal(selectMobileStatement(expenses,incomes,true,{...filters,query:'salario'})[0].type,'income');
 assert.equal(selectMobileStatement(expenses,incomes,true,{...filters,payment:'pix'}).length,1);
 assert.equal(selectMobileStatement(expenses,incomes,true,{...filters,type:'income',payment:'pix'}).length,0);
 assert.equal(selectMobileStatement(expenses,incomes,true,{...filters,category:'3'})[0].type,'income');
 assert.equal(selectMobileStatement(expenses,incomes,true,{...filters,category:'uncategorized'})[0].record.id,2);
});
test('cartões distinguem sinais, ações, parcelas/importação e famílias sem receitas',()=>{
 const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const props={expenses,incomes,allowIncome:true,type:'all',monthLabel:'Novembro de 2026',categories:[],payments:[],paymentName:()=> 'Pix',onTypeChange(){},onOpenMonth(){},onImport(){},onNewExpense(){},onEditExpense(){},onDeleteExpense(){},onEditIncome(){},onDeleteIncome(){}};
 const html=renderToStaticMarkup(createElement(MobileStatement,props));
 for(const text of ['Todas','Despesas','Receitas','Ver detalhes da entrada: Salário','Excluir entrada: Salário','Ver detalhes do gasto: Compra','Parcelado','Importado','+ R$','− R$'])assert.ok(html.includes(text),text);
 const only=renderToStaticMarkup(createElement(MobileStatement,{...props,allowIncome:false,type:'income'}));
 assert.doesNotMatch(only,/Receitas|Salário|Editar entrada|Excluir entrada/);
});
