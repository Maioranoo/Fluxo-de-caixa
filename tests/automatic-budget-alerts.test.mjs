import test from 'node:test';
import assert from 'node:assert/strict';
import {affectedBudgetMonths} from '../app/lib/budget-affected-months.ts';
import {createAutomaticBudgetAlertQueue} from '../app/lib/automatic-budget-alerts.ts';
const response=(month,alerts=[])=>({ok:true,json:async()=>({month,alerts,registeredThresholdCount:alerts.length})});
const alert={receiptId:1,budgetId:1,householdId:1,month:'2026-11',categoryId:null,categoryName:null,threshold:80,consumedCents:8000,limitCents:10000,remainingCents:2000};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('competências únicas vêm de referenceMonth ou da data, sem usar mês da tela',()=>{
 assert.deepEqual(affectedBudgetMonths([{occurredAt:'2026-10-20',referenceMonth:'2026-11'},{occurredAt:'2026-12-01'},{occurredAt:'2026-12-20'},{occurredAt:null,referenceMonth:null}]),['2026-11','2026-12']);
 assert.deepEqual(affectedBudgetMonths([{occurredAt:'2026-13-01'},{referenceMonth:'2026-00'}]),[]);
});
test('fila só executa por comando explícito, usa família fixa e verifica todos os meses',async()=>{
 const calls=[],shown=[],invalidated=[];const queue=createAutomaticBudgetAlertQueue('1',{fetcher:async(url,init)=>{calls.push([url,JSON.parse(init.body),init.headers]);return response(JSON.parse(init.body).month,[alert]);},onAlerts:a=>shown.push(...a),onError(){},onInvalidate:m=>invalidated.push(m)});
 await tick();assert.equal(calls.length,0);queue.afterMutation(['2026-11','2026-11','inválido']);await queue.idle();assert.equal(calls.length,1);assert.deepEqual(calls[0][1],{month:'2026-11'});assert.equal(calls[0][2]['x-household-id'],'1');assert.equal(shown.length,1);assert.deepEqual(invalidated,[['2026-11']]);
});
test('nova operação durante verificação pendente exige reavaliação sem duplicar a fila',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;}),months=[];const queue=createAutomaticBudgetAlertQueue('1',{fetcher:async(url,init)=>{const m=JSON.parse(init.body).month;months.push(m);if(months.length===1)await pending;return response(m);},onAlerts(){},onError(){},onInvalidate(){}});
 queue.afterMutation(['2026-11']);await tick();queue.afterMutation(['2026-11','2026-12']);queue.afterMutation(['2026-11','2026-12']);release();await queue.idle();assert.deepEqual(months,['2026-11','2026-11','2026-12']);
});
test('falha do endpoint é isolada e não impede outras competências',async()=>{
 const errors=[],months=[];const queue=createAutomaticBudgetAlertQueue('1',{fetcher:async(url,init)=>{const m=JSON.parse(init.body).month;months.push(m);if(m==='2026-11')throw Error('offline');return response(m);},onAlerts(){},onError:e=>errors.push(e),onInvalidate(){}});
 assert.doesNotThrow(()=>queue.afterMutation(['2026-11','2026-12']));await queue.idle();assert.equal(errors.length,1);assert.deepEqual(months,['2026-11','2026-12']);
});
test('cancelamento de contexto e respostas de outra família nunca apresentam valores',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;}),shown=[],errors=[];const queue=createAutomaticBudgetAlertQueue('1',{fetcher:async()=>{await pending;return response('2026-11',[alert]);},onAlerts:a=>shown.push(...a),onError:e=>errors.push(e),onInvalidate(){}});
 queue.afterMutation(['2026-11']);await tick();queue.cancel();release();await queue.idle();assert.deepEqual(shown,[]);assert.deepEqual(errors,[]);
 const bad=createAutomaticBudgetAlertQueue('2',{fetcher:async()=>response('2026-11',[alert]),onAlerts:a=>shown.push(...a),onError:e=>errors.push(e),onInvalidate(){}});bad.afterMutation(['2026-11']);await bad.idle();assert.deepEqual(shown,[]);assert.equal(errors.length,1);
});
test('resposta antiga é reconciliada antes de aparecer, sem perder o recibo já ganho',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;}),shown=[],calls=[];let posts=0;
 const queue=createAutomaticBudgetAlertQueue('1',{fetcher:async(url)=>{calls.push(url);if(url.includes('/alerts')){posts++;if(posts===1){await pending;return response('2026-11',[alert]);}return response('2026-11');}return {ok:true,json:async()=>({month:'2026-11',budgets:[{id:1,householdId:1,month:'2026-11',categoryId:null,categoryName:null,limitCents:10000,consumedCents:8500,remainingCents:1500}]})};},onAlerts:a=>shown.push(...a),onError(){assert.fail('não deve falhar');},onInvalidate(){}});
 queue.afterMutation(['2026-11']);await tick();queue.afterMutation(['2026-11']);release();await queue.idle();assert.equal(posts,2);assert.equal(shown.length,1);assert.equal(shown[0].consumedCents,8500);assert.equal(shown[0].remainingCents,1500);assert.equal(calls.filter(url=>url.startsWith('/api/budgets?')).length,1);
});
