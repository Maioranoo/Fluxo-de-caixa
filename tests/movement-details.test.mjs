import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';

const require=createRequire(import.meta.url),compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export * from "./app/components/mobile-movement-detail";export {MobilePrivacyContext} from "./app/components/mobile-value-privacy";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {MobileMovementDetail,statementMovementForId,installmentLabel,MobilePrivacyContext}=compiled.exports,{createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const expense={id:1,description:'Compra fictícia (2/3)',amountCents:12345,categoryId:11,category:'Moradia',person:'Ana',paymentMethod:'pix',occurredAt:'2026-11-12',referenceMonth:null,importBatchId:null,installmentGroupId:'grupo'},income={id:1,description:'Receita fictícia',amountCents:54321,categoryId:12,category:'Serviços',person:'Bruno',occurredAt:'2026-11-13'};
const categories=[{id:11,name:'Moradia',kind:'expense',iconKey:'home',colorKey:'red'},{id:12,name:'Serviços',kind:'income',iconKey:'briefcase',colorKey:'deep-green'}];
const render=(movement,hidden=false,catalog=categories)=>renderToStaticMarkup(createElement(MobilePrivacyContext.Provider,{value:{hidden,toggle(){}}},createElement(MobileMovementDetail,{movement,categories:catalog,householdId:'1',paymentName:()=> 'Pix de teste',onBack(){},onEdit(){},onDelete(){}})));

test('seleção identifica tipo e ID e usa apenas os registros autorizados já carregados',()=>{
 assert.equal(statementMovementForId([expense],[income],{type:'expense',id:1},true).record,expense);assert.equal(statementMovementForId([expense],[income],{type:'income',id:1},true).record,income);assert.equal(statementMovementForId([expense],[income],{type:'income',id:1},false),null);assert.equal(statementMovementForId([],[],{type:'expense',id:1},true),null);
});
test('consulta de despesa mostra dados existentes e ações, sem campos de edição ou situações novas',()=>{
 const html=render({type:'expense',record:expense});for(const text of ['Compra fictícia','123,45','Despesa','Moradia','Ana','12/11/2026','Pix de teste','Parcela 2 de 3','Editar','Excluir','Voltar ao Extrato'])assert.ok(html.includes(text),text);assert.match(html,/data-icon-key="home"/);assert.doesNotMatch(html,/<input|Planejada|Cancelada|Efetivar|Conta bancária/);
});
test('consulta de receita mantém sinal e categoria por tipo, sem inventar pagamento ou parcelas',()=>{
 const html=render({type:'income',record:income});assert.match(html,/\+ R\$/);assert.match(html,/543,21/);assert.match(html,/data-icon-key="briefcase"/);assert.doesNotMatch(html,/Forma de pagamento|Parcelamento|Lote de importação/);
});
test('consulta e rótulos não revelam o valor quando a privacidade está ativa',()=>{
 for(const movement of [{type:'expense',record:expense},{type:'income',record:income}]){const html=render(movement,true);assert.match(html,/R\$ •••••/);assert.match(html.replace(/<[^>]*>/g,''),/valor oculto/);assert.doesNotMatch(html,/123,45|543,21|12345|54321/);assert.match(html,/>Editar</);}
});
test('importados sem data/pessoa/categoria preservam referência e vínculo do lote',()=>{
 const html=render({type:'expense',record:{...expense,description:null,categoryId:null,category:null,person:null,paymentMethod:null,occurredAt:null,referenceMonth:'2026-11',importBatchId:77,installmentGroupId:null}});for(const text of ['Sem descrição','Sem categoria','Não informado','Origem','Importação','Lote de importação','77','11/2026'])assert.ok(html.includes(text),text);assert.match(html,/data-color-key="neutral"/);
});
test('parcelamento não é estimado e categoria com tipo incompatível usa fallback',()=>{
 assert.equal(installmentLabel(expense),'Parcela 2 de 3');assert.equal(installmentLabel({...expense,description:'Nome editado'}),'Compra parcelada');assert.equal(installmentLabel({...expense,description:'Compra (9/3)'}),'Compra parcelada');assert.equal(installmentLabel({...expense,installmentGroupId:null}),null);const html=render({type:'expense',record:expense},false,[{...categories[0],kind:'income'}]);assert.match(html,/data-color-key="neutral"/);
});
