import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import {parseMoneyInput} from '../app/lib/validation.ts';
const require=createRequire(import.meta.url);
const {createElement}=require('react');const {renderToStaticMarkup}=require('react-dom/server');
const compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export * from "./app/components/financial-fields";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {maskFinancialMoney,stepFinancialDate,FinancialMoneyInput,FinancialSelect,FinancialDateInput}=compiled.exports;

test('máscara por centavos mantém o valor exato e não trunca acima do limite',()=>{
 for(const [input,expected,cents] of [['1','0,01',1],['12345','123,45',12345],['0001','0,01',1],['99999999999','999.999.999,99',99999999999]]){
  assert.equal(maskFinancialMoney(input),expected);assert.equal(parseMoneyInput(expected),cents);
 }
 assert.equal(maskFinancialMoney(''),'');
 assert.equal(parseMoneyInput(maskFinancialMoney('100000000000')),null);
 for(const invalid of ['-100','1e3','abc'])assert.equal(maskFinancialMoney(invalid),invalid);
});
test('atalhos de data respeitam ano bissexto, virada de mês e limites existentes',()=>{
 assert.equal(stepFinancialDate('2028-02-28',1),'2028-02-29');
 assert.equal(stepFinancialDate('2028-02-29',1),'2028-03-01');
 assert.equal(stepFinancialDate('2026-12-31',1),'2027-01-01');
 assert.equal(stepFinancialDate('',1),null);
 assert.equal(stepFinancialDate('2200-12-31',1),null);
 assert.equal(stepFinancialDate('2000-01-01',-1),null);
 assert.equal(stepFinancialDate('2026-02-30',1),null);
});
test('renderização desktop/SSR conserva inputs e selects nativos originais',()=>{
 const onChange=()=>{};
 assert.equal(renderToStaticMarkup(createElement(FinancialMoneyInput,{value:'12,50',onChange,inputMode:'decimal',required:true})),renderToStaticMarkup(createElement('input',{value:'12,50',onChange,inputMode:'decimal',required:true})));
 assert.equal(renderToStaticMarkup(createElement(FinancialDateInput,{type:'date',value:'2026-11-21',onChange,min:'2000-01-01',max:'2200-12-31'})),renderToStaticMarkup(createElement('input',{type:'date',value:'2026-11-21',onChange,min:'2000-01-01',max:'2200-12-31'})));
 const options=[createElement('option',{key:'0',value:''},'Sem categoria'),createElement('option',{key:'1',value:'1'},'Moradia')];
 assert.equal(renderToStaticMarkup(createElement(FinancialSelect,{label:'Categoria',value:'',onChange},options)),renderToStaticMarkup(createElement('select',{value:'',onChange},options)));
});
