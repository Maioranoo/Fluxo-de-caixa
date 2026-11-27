import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
const require=createRequire(import.meta.url),compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export {summaryCategoryRows} from "./app/components/summary-category-appearance";export {MobileRecentMovements,SummaryBars} from "./app/components/mobile-finance-summary";export {Bars} from "./app/components/finance-summary";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {summaryCategoryRows,MobileRecentMovements,SummaryBars,Bars}=compiled.exports,{createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
const categories=[{id:10,name:'Mesmo nome',kind:'expense',iconKey:'home',colorKey:'red'},{id:20,name:'Mesmo nome',kind:'income',iconKey:'briefcase',colorKey:'light-green'},{id:30,name:'Antiga',kind:'expense',iconKey:null,colorKey:null}];
const expense={id:1,categoryId:10,category:'Mesmo nome',description:'Despesa',amountCents:10000,paymentMethod:'pix',person:'Ana',occurredAt:'2026-11-22',importBatchId:null,referenceMonth:null};

test('Resumo preserva aparência personalizada da versão 71',()=>{
 const legacy=categories.map(c=>c.id===10?{...c,iconKey:'dining',colorKey:'blue'}:c);
 const html=render(MobileRecentMovements,{type:'expense',rows:[expense],categoryCatalog:legacy,paymentName:()=> 'Pix',onEdit(){},onViewAll(){}});
 assert.match(html,/data-icon-key="dining" data-color-key="blue"/);assert.match(html,/#3e587a/);
});
test('distribuição mantém agrupamentos, totais e ordem; personalização somente por ID e tipo',()=>{
 const totals=[{name:'Mesmo nome',total:10000},{name:'Antiga',total:5000}];
 const result=summaryCategoryRows(totals,[expense,{...expense,id:2,categoryId:30,category:'Antiga',amountCents:5000}],categories);
 assert.deepEqual(result.map(({name,total})=>({name,total})),totals);assert.equal(result[0].category,categories[0]);assert.equal(result[1].category,categories[2]);assert.deepEqual(totals,[{name:'Mesmo nome',total:10000},{name:'Antiga',total:5000}]);
 for(const categoryId of [20,999,null])assert.equal(summaryCategoryRows(totals,[{...expense,categoryId}],categories)[0].category,null);
 assert.equal(summaryCategoryRows(totals,[expense,{...expense,id:2,categoryId:999}],categories)[0].category,null);
 assert.equal(summaryCategoryRows(totals,[expense],[])[0].category,null);
 const changed={...categories[0],name:'Nome atualizado',iconKey:'car',colorKey:'deep-green'};
 assert.equal(summaryCategoryRows(totals,[expense],[changed])[0].category,changed);
 assert.deepEqual(totals,[{name:'Mesmo nome',total:10000},{name:'Antiga',total:5000}]);
});
test('recentes recebem ícones por ID/tipo e conservam sinais financeiros e metadados',()=>{
 const props={type:'expense',rows:[expense],categoryCatalog:categories,paymentName:()=> 'Pix',onEdit(){},onViewAll(){}};
 const html=render(MobileRecentMovements,props);assert.match(html,/data-icon-key="home" data-color-key="red"/);for(const text of ['− R$','Ana','Pix','22/11/2026'])assert.ok(html.includes(text));
 const income=render(MobileRecentMovements,{...props,type:'income',rows:[{...expense,categoryId:20}]});assert.match(income,/data-icon-key="briefcase"/);assert.ok(income.includes('+ R$'));
 const changed=render(MobileRecentMovements,{...props,categoryCatalog:[{...categories[0],iconKey:'car',colorKey:'deep-green'}]});assert.match(changed,/data-icon-key="car" data-color-key="deep-green"/);assert.doesNotMatch(changed,/data-icon-key="home"/);
 assert.match(render(MobileRecentMovements,{...props,categoryCatalog:[]}),/data-icon-key="tag" data-color-key="neutral"/);
});
test('barras mobile/desktop usam cores controladas sem alterar largura, valor ou barras de pagamento',()=>{
 const totals=[{name:'Mesmo nome',total:10000},{name:'Antiga',total:5000},{name:'Sem categoria',total:2500}],rows=summaryCategoryRows(totals,[expense,{...expense,categoryId:30,category:'Antiga'},{...expense,categoryId:null,category:null}],categories);
 for(const component of [SummaryBars,Bars]){const plain=render(component,{rows:totals}),custom=render(component,{rows});assert.equal((plain.match(/width:[^;"\s]+/g)||[]).join(),(custom.match(/width:[^;"\s]+/g)||[]).filter(x=>x.includes('%')).join());assert.match(custom,/data-icon-key="home" data-color-key="red"/);assert.match(custom,/data-icon-key="tag" data-color-key="green"/);assert.match(custom,/data-icon-key="tag" data-color-key="neutral"/);assert.doesNotMatch(plain,/summary-category-label|data-icon-key/);assert.ok(custom.includes('100,00'));}
});
