import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
const require=createRequire(import.meta.url),mod={exports:{}};
const bundle=buildSync({entryPoints:['app/components/budget-alert-panel.tsx'],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,mod,mod.exports);
const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const alert={receiptId:1,budgetId:2,householdId:1,month:'2026-11',categoryId:null,categoryName:null,threshold:100,consumedCents:12345,limitCents:10000,remainingCents:-2345};
test('avisos têm região acessível, identificação de escopo e dispensa por teclado',()=>{
 const html=renderToStaticMarkup(createElement(mod.exports.BudgetAlertNotice,{alert,hidden:false,onDismiss(){}}));assert.match(html,/role="status"/);assert.match(html,/aria-live="polite"/);assert.match(html,/Limite excedido/);assert.match(html,/123,45/);assert.match(html,/aria-label="Dispensar aviso de Orçamento geral"/);assert.match(html,/type="button"/);
});
test('aviso privado não expõe valores, percentual ou severidade no DOM acessível',()=>{
 const html=renderToStaticMarkup(createElement(mod.exports.BudgetAlertNotice,{alert,hidden:true,onDismiss(){}}));assert.doesNotMatch(html,/123[.,]45|100%|23[.,]45|excedido|level-100/);assert.match(html,/budget-alert-private/);assert.match(html,/ocultos/);
});
