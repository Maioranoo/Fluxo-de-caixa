import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {drizzle} from 'drizzle-orm/sqlite-proxy';
import * as schema from '../db/schema.ts';
import * as settlements from '../app/lib/server/commitment-settlements.ts';
import * as reversals from '../app/lib/server/settlement-reversals.ts';
import * as security from '../app/lib/server/http-security.ts';
import * as validation from '../app/lib/validation.ts';
import {resolveTrustedIdentity} from '../app/lib/server/trusted-identity.ts';
import * as appearance from '../app/lib/category-appearance.ts';
import * as affectedMonths from '../app/lib/budget-affected-months.ts';
import * as fingerprint from '../app/lib/imports/fingerprint.ts';
import * as deletion from '../app/lib/server/expense-deletion.ts';
import * as totals from '../app/lib/server/import-batch-totals.ts';
import * as batching from '../app/lib/server/d1-insert-batching.ts';
import * as routeOutcome from '../app/lib/server/observability/route-outcome.ts';
import * as saoPauloCalendar from '../app/lib/server/sao-paulo-calendar.ts';
import * as requestIdempotency from '../app/lib/server/request-idempotency.ts';
const require=createRequire(import.meta.url);
const routeLogs=[];const routeObservability={observabilityForRequest:()=>({logger:{debug(){},info:(event,fields)=>routeLogs.push({level:'info',event,fields}),warn:(event,fields)=>routeLogs.push({level:'warn',event,fields}),error:(event,fields)=>routeLogs.push({level:'error',event,fields})}})};
function load(path,bindings){const output=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const mod={exports:{}};new Function('require','module','exports',output)(name=>name in bindings?bindings[name]:require(name),mod,mod.exports);return mod.exports;}
const observability={observabilityForRequest:()=>({logger:{info(){},error(){},warn(){}},config:{databaseBaselineLogging:false,slowDatabaseQueryMs:Infinity}})};
const measure={markErrorObserved(){},measureOperation:(_l,_o,operation)=>operation()};
const TODAY=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 sqlite.exec(`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);
  INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'admin@example.test','Admin'),(2,1,'member@example.test','Member'),(3,2,'ipe@example.test','Ipê');
  INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(110,1,'Salário','income'),(201,2,'Casa','expense');
  INSERT INTO payment_methods(household_id,key,name) VALUES(1,'pix','Pix'),(2,'pix','Pix');
  INSERT INTO commitments(id,household_id,kind,description,amount_cents,due_date,category_id) VALUES(1,1,'payable','Aluguel',10000,'2026-11-10',101),(2,1,'receivable','Freela',5000,'2026-11-10',110),(3,2,'payable','Luz Ipê',3000,'2026-11-10',201);
  INSERT INTO expenses(id,household_id,amount_cents,description,category_id,payment_method,person,occurred_at) VALUES(50,1,1234,'Manual',101,'pix','Member','2026-11-01');`);
 const run=(sql,params,method)=>{const stmt=sqlite.prepare(sql);stmt.setReturnArrays(true);return {rows:method==='get'?stmt.get(...params):method==='run'?(stmt.run(...params),[]):stmt.all(...params)};};
 const orm=drizzle(async(sql,params,method)=>run(sql,params,method),async queries=>{sqlite.exec('BEGIN');try{const out=queries.map(q=>run(q.sql,q.params,q.method));sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}},{schema});
 const statement=sql=>{let values=[];const s={bind(...v){values=v;return s;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},execute(){return {results:sqlite.prepare(sql).all(...values)};}};return s;};
 const d1={prepare:statement,async batch(list){sqlite.exec('BEGIN');try{const out=list.map(s=>s.execute());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const tenancy=load('db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test'}},'.':{getDb:()=>orm},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':security,'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>({debug(){},warn(){}})},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const api=load('app/api/commitments/settlements/route.ts',{'../../../lib/server/observability/runtime.ts':routeObservability,'../../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../../db':{getD1:()=>d1},'../../../../db/tenancy':tenancy,'../../security':security,'../../../lib/server/commitment-settlements.ts':settlements});
 const reversalApi=load('app/api/commitments/settlements/reversals/route.ts',{'../../../../lib/server/observability/runtime.ts':routeObservability,'../../../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../../../db':{getD1:()=>d1},'../../../../../db/tenancy':tenancy,'../../../security':security,'../../../../lib/server/commitment-settlements.ts':settlements,'../../../../lib/server/settlement-reversals.ts':reversals});
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const req=(method,path,{query='',body,email='member@example.test',family='1',origin,type='application/json'}={})=>new Request(`https://fixture.example.test/api/${path}?${query}`,{method,headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family,...(body?{'content-type':type}:{}),...(origin?{origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const rows=t=>sqlite.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map(r=>({...r}));
 return {sqlite,api,reversalApi,finance,req,rows};
}

const pay=(extra={})=>({commitmentId:1,idempotencyKey:'api-baixa-'+Math.random().toString(36).slice(2,14).padEnd(12,'0'),amountCents:4000,settledOn:TODAY,person:'Member',paymentMethod:'pix',...extra});
const reverse=(settlementId,extra={})=>({settlementId,idempotencyKey:'api-estorno-000000001',reason:'Pagamento em duplicidade',...extra});

test('POST estorna (201), repetição devolve o original (200), autor vem da identidade e o histórico mostra o estorno',async()=>{
 const {api,reversalApi,req,rows}=fixture();
 const paid=await(await api.POST(req('POST','commitments/settlements',{body:pay()}))).json();
 const first=await reversalApi.POST(req('POST','commitments/settlements/reversals',{body:reverse(paid.settlement.id)}));assert.equal(first.status,201);assert.equal(first.headers.get('cache-control'),'private, no-store');
 const created=await first.json();assert.equal(created.reversal.reversedBy,'Member');assert.equal(created.commitment.remainingCents,10000);assert.equal(created.commitment.reversalCount,1);
 const again=await reversalApi.POST(req('POST','commitments/settlements/reversals',{body:reverse(paid.settlement.id)}));assert.equal(again.status,200);assert.equal((await again.json()).replayed,true);
 const history=await(await api.GET(req('GET','commitments/settlements',{query:'commitmentId=1'}))).json();assert.equal(history.settlements[0].reversal.reason,'Pagamento em duplicidade');
 assert.equal(rows('settlement_reversals').length,1);assert.equal(rows('expenses').length,2,'lançamento original preservado');
});

test('autenticação, família, CSRF, parâmetros e corpo inválidos falham sem gravar; recebível sem entradas é recusado',async()=>{
 const {api,reversalApi,req,rows,sqlite}=fixture();
 const paid=await(await api.POST(req('POST','commitments/settlements',{body:pay()}))).json(),id=paid.settlement.id;
 const cases=[
  [req('POST','commitments/settlements/reversals',{body:reverse(id),email:null}),401],[req('POST','commitments/settlements/reversals',{body:reverse(id),email:'unknown@example.test'}),403],
  [req('POST','commitments/settlements/reversals',{body:reverse(id),family:'2'}),403],[req('POST','commitments/settlements/reversals',{body:reverse(id),origin:'https://foreign.example.test'}),403],
  [req('POST','commitments/settlements/reversals',{body:reverse(id),query:'householdId=2'}),400],[req('POST','commitments/settlements/reversals',{body:reverse(id,{amountCents:4000})}),400],
  [req('POST','commitments/settlements/reversals',{body:reverse(id,{reversedBy:'Outra pessoa'})}),400],[req('POST','commitments/settlements/reversals',{body:reverse(id,{reason:'x'})}),400],
  [req('POST','commitments/settlements/reversals',{body:reverse(id),type:'text/plain'}),415],[req('POST','commitments/settlements/reversals',{body:reverse(999999)}),404],
  [req('POST','commitments/settlements/reversals',{body:reverse(id),email:'ipe@example.test',family:'2'}),404],
 ];
 for(const [request,status]of cases){const r=await reversalApi.POST(request);assert.equal(r.status,status,await r.clone().text());assert.equal(r.headers.get('cache-control'),'private, no-store');}
 assert.equal(rows('settlement_reversals').length,0);assert.deepEqual(Object.keys(reversalApi),['POST'],'sem PATCH/DELETE: estornos são definitivos e auditáveis');
 const income=await(await api.POST(req('POST','commitments/settlements',{body:{commitmentId:2,idempotencyKey:'api-receita-estorno-1',amountCents:5000,settledOn:TODAY,person:'Member'}}))).json();
 sqlite.exec('UPDATE households SET allow_income=0 WHERE id=1');assert.equal((await reversalApi.POST(req('POST','commitments/settlements/reversals',{body:reverse(income.settlement.id,{idempotencyKey:'api-estorno-receita-01'})}))).status,403);
});

test('lançamento de baixa estornada continua somente leitura em /api/finance e não é estornável como lançamento comum',async()=>{
 const {api,reversalApi,finance,req,rows}=fixture();
 const paid=await(await api.POST(req('POST','commitments/settlements',{body:pay()}))).json();
 await reversalApi.POST(req('POST','commitments/settlements/reversals',{body:reverse(paid.settlement.id)}));
 const edit={type:'expense',id:paid.settlement.expenseId,amount:'1,00',description:'Alterado',categoryId:101,paymentMethod:'pix',person:'Member',occurredAt:TODAY};
 assert.equal((await finance.PATCH(req('PATCH','finance',{body:edit}))).status,409);assert.equal((await finance.DELETE(req('DELETE','finance',{query:'type=expense&id='+paid.settlement.expenseId}))).status,409);
 // A common expense (id 50) has no settlement: there is no settlement id to reverse it with.
 assert.equal((await reversalApi.POST(req('POST','commitments/settlements/reversals',{body:reverse(50,{idempotencyKey:'api-estorno-comum-0001'})}))).status,404);
 assert.equal(rows('settlement_reversals').length,1);
});
