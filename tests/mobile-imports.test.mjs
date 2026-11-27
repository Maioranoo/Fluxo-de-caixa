import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';

const require=createRequire(import.meta.url),compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export {PreviewCards} from "./app/components/imports/preview-cards";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const row={clientId:'a',selected:true,amountCents:12345,description:'Compra fictícia',occurredAt:'2026-11-12',categoryId:101,paymentMethod:'pix',person:'Pessoa fictícia',warnings:[],fingerprint:null};
const render=(categories,rows=[row],minimal=false)=>renderToStaticMarkup(createElement(compiled.exports.PreviewCards,{rows,minimal,categories,categoryName:()=> 'Categoria repetida',paymentName:()=> 'Pix',warningLabels:()=>['Possível duplicidade'],onToggle(){},onEdit(){}}));

test('prévia usa a personalização pelo ID e tipo, sem confundir nomes iguais',()=>{
 const categories=[{id:101,name:'Categoria repetida',kind:'expense',iconKey:'home',colorKey:'red'},{id:102,name:'Categoria repetida',kind:'expense',iconKey:'car',colorKey:'green'}];
 const html=render(categories);assert.match(html,/data-icon-key="home"/);assert.match(html,/data-color-key="red"/);assert.doesNotMatch(html,/data-icon-key="car"/);assert.match(html,/123,45/);assert.match(html,/Pessoa fictícia/);assert.match(html,/Possível duplicidade/);assert.match(html,/>Editar</);
});
test('prévia não associa categoria de receita ou de outra família e mantém fallback',()=>{
 for(const categories of [[],[{id:101,name:'Categoria repetida',kind:'income',iconKey:'gift',colorKey:'red'}]]){const html=render(categories);assert.match(html,/data-icon-key="tag"/);assert.match(html,/data-color-key="neutral"/);assert.doesNotMatch(html,/data-icon-key="gift"/);}
});
test('modo mínimo mantém seleção e edição, sem inventar classificação',()=>{
 const html=render([], [{...row,selected:false,amountCents:null}],true);assert.match(html,/disabled=""/);assert.match(html,/Valor inválido/);assert.doesNotMatch(html,/<dl>/);assert.match(html,/>Editar</);
});
