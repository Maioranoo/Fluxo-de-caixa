import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';

const require=createRequire(import.meta.url),compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export {FinancialSelect,FinancialCategoryOptionIcon} from "./app/components/financial-fields";export {FilterChoices} from "./app/components/mobile-expenses";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const categories=[{id:11,name:'Mesmo nome',kind:'expense',iconKey:'home',colorKey:'red'},{id:12,name:'Mesmo nome',kind:'expense',iconKey:'food',colorKey:'light-green'},{id:13,name:'Mesmo nome',kind:'income',iconKey:'briefcase',colorKey:'deep-green'},{id:14,name:'Antiga',kind:'expense',iconKey:null,colorKey:null}];
const renderIcon=(value,kind='expense',catalog=categories)=>renderToStaticMarkup(createElement(compiled.exports.FinancialCategoryOptionIcon,{value,categoryOptions:{categories:catalog,kind}}));

test('opções com nomes iguais usam o ícone e a cor do respectivo ID',()=>{
 assert.match(renderIcon('11'),/data-icon-key="home"/);assert.match(renderIcon('11'),/data-color-key="red"/);assert.match(renderIcon('12'),/data-icon-key="food"/);assert.match(renderIcon('12'),/data-color-key="light-green"/);
});
test('tipo e catálogo da família impedem associação por nome ou outro tipo',()=>{
 assert.match(renderIcon('13','income'),/data-icon-key="briefcase"/);for(const html of [renderIcon('13'),renderIcon('11','income'),renderIcon('11','expense',[])]){assert.match(html,/data-icon-key="tag"/);assert.match(html,/data-color-key="neutral"/);assert.doesNotMatch(html,/data-icon-key="home"|data-icon-key="briefcase"/);}
});
test('categorias antigas recebem os padrões e os ícones são decorativos',()=>{
 const html=renderIcon('14');assert.match(html,/data-icon-key="tag"/);assert.match(html,/data-color-key="green"/);assert.match(html,/aria-hidden="true"/);assert.doesNotMatch(html,/tabindex|aria-label/);
});
test('opções especiais e chaves inválidas não inventam categoria',()=>{
 for(const value of ['', 'all','uncategorized','11x','-11','11.1','0','9007199254740993'])assert.equal(renderIcon(value),'');
});
test('desktop: seletores comuns continuam nativos; seletor de categoria usa o catálogo de ícones sobre o select real',()=>{
 const props={label:'Categoria',value:'11',required:true,disabled:true,onChange(){},children:[createElement('option',{key:'',value:''},'Selecione'),createElement('option',{key:'11',value:'11'},'Mesmo nome')]};
 const baseline=renderToStaticMarkup(createElement(compiled.exports.FinancialSelect,props));assert.match(baseline,/^<select required="" disabled=""/);assert.doesNotMatch(baseline,/<svg|data-icon-key|financial-select-trigger/);
 const decorated=renderToStaticMarkup(createElement(compiled.exports.FinancialSelect,{...props,categoryOptions:{categories,kind:'expense'}}));
 // The real select keeps value, validation and form submission; the trigger only presents it with the icon catalog.
 assert.match(decorated,/<select required="" disabled="" class="financial-native-select" tabindex="-1" aria-hidden="true"/);assert.match(decorated,/<option value="11" selected="">Mesmo nome<\/option>/);
 assert.match(decorated,/class="financial-select-trigger"[^>]*disabled=""[^>]*aria-label="Categoria: Mesmo nome"[^>]*aria-haspopup="dialog"/);assert.match(decorated,/data-icon-key="home"/);assert.doesNotMatch(decorated,/categoryOptions|categoryoptions/);
});
test('seletor de filtro preserva rádios e distingue categorias por ID, incluindo tipos diferentes',()=>{
 const html=renderToStaticMarkup(createElement(compiled.exports.FilterChoices,{title:'Categoria',value:'13',onChange(){},options:[{value:'all',label:'Todas'},{value:'11',label:'Mesmo nome · Despesa',category:categories[0]},{value:'13',label:'Mesmo nome · Receita',category:categories[2]},{value:'99',label:'Metadado incompatível',category:categories[0]}]}));
 assert.equal((html.match(/type="radio"/g)||[]).length,4);assert.equal((html.match(/checked=""/g)||[]).length,1);assert.equal((html.match(/data-icon-key/g)||[]).length,2);assert.match(html,/data-icon-key="home"/);assert.match(html,/data-icon-key="briefcase"/);assert.match(html,/Mesmo nome · Receita/);
});
