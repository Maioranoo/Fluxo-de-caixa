import test from 'node:test';import assert from 'node:assert/strict';
import {MobileHistoryStore} from '../app/lib/mobile-history.ts';
const route=(tab='resumo',family='1')=>({tab,family,month:'2026-11',type:'all',menu:null,importing:false,monthPicker:false,edit:null,deletion:null,report:null});
function setup(){let listener=()=>{},index=0,states=[{}];const writes=[];const browser={get state(){return states[index]},replace(state){states[index]=state;writes.push('replace')},push(state){states=states.slice(0,index+1);states.push(state);index++;writes.push('push')},go(delta){if(index+delta<0||index+delta>=states.length)return;index+=delta;listener(states[index])},listen(fn){listener=fn;return()=>{}},capture:()=>({top:321,focus:'row-12'}),restore:()=>{}};let applied;const store=new MobileHistoryStore(browser,{restore:r=>{applied=r},confirm:async()=>true});store.start(route());return{store,browser,writes,get applied(){return applied},get length(){return states.length}};}
test('abas não duplicam entradas; voltar/avançar restaura rota e contexto',async()=>{
 const s=setup();await s.store.navigate(()=>s.store.observe(route('gastos')));s.store.replaceView('statement',{query:'Cinema',category:'105',payment:'all',page:2,selection:null});
 await s.store.navigate(()=>s.store.observe(route('relatorio')));assert.equal(s.length,3);await s.store.navigate(()=>s.store.observe(route('relatorio')));assert.equal(s.length,3);
 s.browser.go(-1);assert.equal(s.applied.tab,'gastos');assert.equal(s.store.readView('statement').query,'Cinema');s.browser.go(1);assert.equal(s.applied.tab,'relatorio');assert.equal(s.length,3);
});
test('detalhes têm entrada própria; filtros são substituídos sem inflar histórico',async()=>{
 const s=setup();await s.store.navigate(()=>s.store.observe(route('gastos')));s.store.replaceView('statement',{query:'x',selection:null});s.store.pushView('statement',{query:'x',selection:{type:'expense',id:12}});assert.equal(s.length,3);
 s.browser.go(-1);assert.equal(s.store.readView('statement').selection,null);s.browser.go(1);assert.equal(s.store.readView('statement').selection.id,12);
 assert.ok(!JSON.stringify(s.browser.state).includes('query'));
});
test('troca de família invalida histórico antigo sem restaurar a família anterior',async()=>{
 const s=setup();await s.store.navigate(()=>s.store.observe(route('gastos')));s.store.observe(route('resumo','2'));s.browser.go(-1);assert.notEqual(s.applied?.family,'1');assert.equal(s.store.route.family,'2');assert.equal(s.store.readView('statement'),undefined);
});
test('guard cancela saída sem push; operação pendente bloqueia navegação',async()=>{
 const s=setup();let allowed=false;const off=s.store.guard('form',()=>({dirty:true,busy:false}));s.store.setConfirm(async()=>allowed);await s.store.navigate(()=>s.store.observe(route('gastos')));assert.equal(s.length,1);allowed=true;await s.store.navigate(()=>s.store.observe(route('gastos')));assert.equal(s.length,2);off();
 s.store.guard('save',()=>({dirty:false,busy:true}));await s.store.navigate(()=>s.store.observe(route('resumo')));assert.equal(s.length,2);assert.equal(s.store.route.tab,'gastos');
});
test('mudança de allowIncome invalida snapshots de receitas da mesma família',async()=>{
 const s=setup();s.store.observe({...route(),allowIncome:true});await s.store.navigate(()=>s.store.observe({...route('nova-entrada'),allowIncome:true}));s.store.observe({...route('gastos'),allowIncome:false,type:'expense'});s.browser.go(-1);assert.equal(s.store.route.allowIncome,false);assert.equal(s.store.route.type,'expense');assert.notEqual(s.applied?.tab,'nova-entrada');
});
test('popstate cancelado retorna à entrada original sem criar ciclos ou entradas novas',async()=>{
 const s=setup();await s.store.navigate(()=>s.store.observe(route('gastos')));const count=s.length;let allowed=false;s.store.setConfirm(async()=>allowed);s.store.guard('form',()=>({dirty:true,busy:false}));s.browser.go(-1);await new Promise(resolve=>setImmediate(resolve));assert.equal(s.store.route.tab,'gastos');assert.equal(s.length,count);
 allowed=true;s.browser.go(-1);await new Promise(resolve=>setImmediate(resolve));assert.equal(s.applied.tab,'resumo');assert.equal(s.length,count);
});
test('troca Despesa/Receita substitui a etapa do formulário; filtros não empilham entradas',async()=>{
 const s=setup();await s.store.navigate(()=>s.store.observe(route('novo')));const count=s.length;await s.store.navigate(()=>s.store.observe({...route('nova-entrada'),type:'income'}));assert.equal(s.length,count);s.browser.go(-1);assert.equal(s.applied.tab,'resumo');
});
test('Voltar fecha primeiro uma folha transitória sem descartar o formulário nem criar entrada',async()=>{
 const s=setup();await s.store.navigate(()=>s.store.observe(route('novo')));const count=s.length;let closed=false,asked=false;s.store.guard('draft',()=>({dirty:true,busy:false}));s.store.setConfirm(async()=>{asked=true;return false;});const off=s.store.dismissOnBack('picker',()=>{closed=true;});s.browser.go(-1);await new Promise(resolve=>setImmediate(resolve));assert.equal(closed,true);assert.equal(asked,false);assert.equal(s.length,count);assert.equal(s.store.route.tab,'novo');off();s.browser.go(-1);await new Promise(resolve=>setImmediate(resolve));assert.equal(asked,true);
});
test('diálogo aberto na primeira tela mobile recebe um limite de retorno próprio',async()=>{
 const s=setup();let closed=false;const off=s.store.dismissOnBack('root-dialog',()=>{closed=true;});assert.equal(s.length,2);s.browser.go(-1);assert.equal(closed,true);assert.equal(s.store.route.tab,'resumo');off();await s.store.navigate(()=>s.store.observe(route('gastos')));s.browser.go(-1);assert.equal(s.applied.tab,'resumo');
});
test('confirmação local que continua aberta na raiz mantém o limite sem inflar entradas',async()=>{
 const s=setup();let closes=0;const off=s.store.dismissOnBack('root-draft',()=>{closes++;});s.browser.go(-1);await new Promise(resolve=>setImmediate(resolve));assert.equal(closes,1);assert.equal(s.length,2);s.browser.go(-1);await new Promise(resolve=>setImmediate(resolve));assert.equal(closes,2);assert.equal(s.length,2);off();
});
