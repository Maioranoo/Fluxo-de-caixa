import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {buildSync} from 'esbuild';
import {CATEGORY_ICONS,CATEGORY_COLORS} from '../app/lib/category-appearance.ts';
const require=createRequire(import.meta.url),compiled={exports:{}};const bundle=buildSync({stdin:{contents:'export * from "./app/components/category-icon";export {CategoryAppearancePicker,CatalogEditor} from "./app/components/mobile-categories";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {CategoryBadge,categoryIconForeground,CategoryAppearancePicker,CatalogEditor}=compiled.exports,{createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const render=(component,props)=>renderToStaticMarkup(createElement(component,props));
test('15 ícones SVG distintos e decorativos, com fallback das categorias antigas',()=>{
 const drawings=CATEGORY_ICONS.map(icon=>render(CategoryBadge,{appearance:{iconKey:icon.key,colorKey:'green'}}));assert.equal(new Set(drawings.map(html=>html.match(/<svg[\s\S]*?<\/svg>/)[0])).size,15);for(const html of drawings){assert.match(html,/<svg/);assert.match(html,/aria-hidden="true"/);}assert.equal(render(CategoryBadge,{}),render(CategoryBadge,{appearance:{iconKey:null,colorKey:null}}));
});
test('as oito cores mantêm contraste mínimo do símbolo de 4,5:1',()=>{
 const luminance=hex=>{const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};for(const color of CATEGORY_COLORS){const foreground=categoryIconForeground(color.value),a=luminance(foreground),b=luminance(color.value);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,color.key);}
});
test('grades acessíveis expõem 15 ícones e 8 cores com uma seleção por grupo',()=>{
 const html=render(CategoryAppearancePicker,{appearance:{iconKey:'home',colorKey:'red'},onChange(){}});assert.equal((html.match(/type="radio"/g)||[]).length,23);assert.equal((html.match(/checked=""/g)||[]).length,2);assert.match(html,/<legend>Cor<\/legend>/);assert.match(html,/<legend>Ícone<\/legend>/);assert.match(html,/Casa/);assert.match(html,/Vermelho/);
});
test('editor preserva nome de 60 caracteres, tipo condicionado e métodos com parcelamento',()=>{
 const props={entry:{type:'category',name:'Categoria antiga',kind:'expense',iconKey:null,colorKey:null,id:1},allowIncome:false,onClose(){},async onWrite(){return null;}};let html=render(CatalogEditor,props);assert.match(html,/Categoria antiga/);assert.match(html,/maxLength="60"/);assert.match(html,/Redefinir ícone e cor/);assert.doesNotMatch(html,/<option value="income"/);assert.doesNotMatch(html,/Arquivar/);
 html=render(CatalogEditor,{...props,allowIncome:true});assert.match(html,/<option value="income"/);
 html=render(CatalogEditor,{...props,entry:{type:'payment',name:'Cartão',isCard:true,id:3}});assert.match(html,/Permite parcelamento/);assert.doesNotMatch(html,/type="radio"/);
});
