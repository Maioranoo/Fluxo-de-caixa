import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createLogger} from '../app/lib/server/observability/logger.ts';
import {logRouteOutcome} from '../app/lib/server/observability/route-outcome.ts';

const capture=()=>{const lines=[];const sink={log:l=>lines.push(JSON.parse(l)),warn:l=>lines.push(JSON.parse(l)),error:l=>lines.push(JSON.parse(l))};return {lines,logger:createLogger({requestId:'req-1',route:'/api/commitments/settlements',method:'POST'},{sink,level:'info'})};};

test('resultado das operações financeiras: sucesso, repetição, recusa e falha com campos técnicos apenas',()=>{
 const {lines,logger}=capture(),clock=()=>150;
 logRouteOutcome(logger,'settlements.create',100,{status:201},clock);
 logRouteOutcome(logger,'settlements.create',100,{status:200,replayed:true},clock);
 logRouteOutcome(logger,'reversals.create',100,{status:409},clock);
 const failure=new Error('D1_ERROR: UNIQUE constraint failed: commitment_settlements.idempotency_key SELECT amount_cents FROM ... Ana 40000');failure.name='D1Error';
 logRouteOutcome(logger,'reversals.create',100,{status:500,error:failure},clock);
 assert.deepEqual(lines.map(l=>[l.level,l.event,l.operation,l.status,l.outcome]),[
  ['info','api_operation_completed','settlements.create',201,'success'],
  ['info','api_operation_completed','settlements.create',200,'replayed'],
  ['info','api_operation_rejected','reversals.create',409,'rejected'],
  ['error','api_operation_failed','reversals.create',500,'error'],
 ]);
 assert.equal(lines[3].errorName,'D1Error');assert.equal(lines[3].origin,'route');assert.equal(lines[3].durationMs,50);assert.equal(lines[3].requestId,'req-1');
 const text=JSON.stringify(lines);
 assert.doesNotMatch(text,/UNIQUE|SELECT|amount_cents|Ana|40000|errorMessage|errorStack/,'mensagem, SQL e stack nunca são registrados');
});

test('falha observada uma única vez e registro nunca interfere na requisição',()=>{
 const {lines,logger}=capture(),error=new Error('x');
 logRouteOutcome(logger,'budgets.post',0,{status:500,error});logRouteOutcome(logger,'budgets.post',0,{status:500,error});
 assert.equal(lines.filter(l=>l.event==='api_operation_failed').length,1);
 const broken={info(){throw new Error('sink');},error(){throw new Error('sink');},warn(){},debug(){},fatal(){},child(){return this;}};
 assert.doesNotThrow(()=>logRouteOutcome(broken,'budgets.post',0,{status:201}));
 assert.doesNotThrow(()=>logRouteOutcome(broken,'budgets.post',0,{status:500,error:new Error('y')}));
});

test('rotas novas registram resultados sem corpo, valores, justificativas ou identidades',async()=>{
 const routes=['app/api/commitments/route.ts','app/api/commitments/settlements/route.ts','app/api/commitments/settlements/reversals/route.ts','app/api/budgets/route.ts','app/api/budgets/alerts/route.ts'];
 for(const path of routes){
  const source=await readFile(path,'utf8');
  assert.match(source,/observabilityForRequest\(request\)/,path);
  assert.ok((source.match(/logRouteOutcome\(/g)??[]).length>=3,`${path}: sucesso, recusa e falha`);
  assert.doesNotMatch(source,/logRouteOutcome\([^)]*(body|reason|amount|description|person|email|displayName|idempotency)/i,path);
  assert.doesNotMatch(source,/logger\.(info|warn|error)\(/,`${path}: somente o helper registra`);
  assert.doesNotMatch(source,/error\.(message|stack)[^;]*Response\.json|stack/,`${path}: sem stack na resposta`);
 }
});
