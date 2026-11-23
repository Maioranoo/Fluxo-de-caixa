import test from 'node:test';import assert from 'node:assert/strict';import {MobileHistoryStore} from '../app/lib/mobile-history.ts';
test('consulta assíncrona preserva posição de origem durante navegação e carregamento',async()=>{
 const route=tab=>({tab,family:'1',month:'2026-11',type:'all',menu:null,importing:false,monthPicker:false,edit:null,deletion:null,report:null});
 let listener,index=0,states=[{}],top=948,restored;
 const browser={get state(){return states[index];},replace(value){states[index]=value;},push(value){states.push(value);index++;},go(delta){index+=delta;listener(states[index]);},listen(fn){listener=fn;return()=>{};},capture:()=>({top,focus:'report-category-expense:101'}),restore:position=>{restored=position;}};
 const store=new MobileHistoryStore(browser,{restore:target=>{store.setReady(false);store.observe(target);},confirm:async()=>true});store.start(route('relatorio'));
 await store.navigate(()=>{top=0;store.capture();store.observe(route('gastos'));});
 browser.go(-1);top=0;store.capture();store.setReady(true,route('relatorio'));assert.equal(restored.top,948);assert.equal(restored.focus,'report-category-expense:101');
});
