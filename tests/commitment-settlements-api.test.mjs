import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {drizzle} from 'drizzle-orm/sqlite-proxy';
import * as schema from '../db/schema.ts';
import * as settlements from '../app/lib/server/commitment-settlements.ts';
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
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const req=(method,path,{query='',body,email='member@example.test',family='1',origin,type='application/json'}={})=>new Request(`https://fixture.example.test/api/${path}?${query}`,{method,headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family,...(body?{'content-type':type}:{}),...(origin?{origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const rows=t=>sqlite.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map(r=>({...r}));
 return {sqlite,api,finance,req,rows};
}
const body=(extra={})=>({commitmentId:1,idempotencyKey:'api-chave-000000001',amountCents:4000,settledOn:TODAY,person:'Member',paymentMethod:'pix',...extra});

test('POST registra a baixa (201), repetição devolve a original (200) e GET mostra o histórico, sem cache',async()=>{
 const {api,req,rows}=fixture();
 const first=await api.POST(req('POST','commitments/settlements',{body:body()}));assert.equal(first.status,201);assert.equal(first.headers.get('cache-control'),'private, no-store');
 const created=await first.json();assert.equal(created.replayed,false);assert.equal(created.commitment.status,'partial');assert.equal(created.commitment.remainingCents,6000);assert.deepEqual(created.affectedMonths,[TODAY.slice(0,7)]);
 const again=await api.POST(req('POST','commitments/settlements',{body:body()}));assert.equal(again.status,200);const replay=await again.json();assert.equal(replay.replayed,true);assert.equal(replay.settlement.id,created.settlement.id);
 assert.equal(rows('expenses').length,2);
 const history=await api.GET(req('GET','commitments/settlements',{query:'commitmentId=1'}));assert.equal(history.status,200);assert.equal((await history.json()).settlements.length,1);
 const income=await api.POST(req('POST','commitments/settlements',{body:{commitmentId:2,idempotencyKey:'api-chave-receita-01',amountCents:5000,settledOn:TODAY,person:'Member'}}));assert.equal(income.status,201);assert.equal((await income.json()).commitment.status,'settled');
});

test('autenticação, família, CSRF, parâmetros e corpo inválidos falham sem gravar',async()=>{
 const {api,req,rows}=fixture();
 const cases=[
  [req('POST','commitments/settlements',{body:body(),email:null}),401],[req('POST','commitments/settlements',{body:body(),email:'unknown@example.test'}),403],
  [req('POST','commitments/settlements',{body:body(),family:'2'}),403],[req('POST','commitments/settlements',{body:body(),origin:'https://foreign.example.test'}),403],
  [req('POST','commitments/settlements',{body:body(),query:'householdId=2'}),400],[req('POST','commitments/settlements',{body:body({remainingCents:1})}),400],
  [req('POST','commitments/settlements',{body:body({commitmentId:3})}),404],[req('POST','commitments/settlements',{body:body({amountCents:10001})}),409],
  [req('POST','commitments/settlements',{body:body(),type:'text/plain'}),415],
  [req('POST','commitments/settlements',{body:body({commitmentId:3,amountCents:3000,person:'Member'}),email:'ipe@example.test',family:'2'}),400],[req('POST','commitments/settlements',{body:body({commitmentId:3,person:'Ipê'}),email:'ipe@example.test',family:'2'}),409],
  [req('GET','commitments/settlements',{query:'commitmentId=3'}),404],[req('GET','commitments/settlements',{query:'commitmentId=1',email:null}),401],[req('GET','commitments/settlements'),400],
 ];
 for(const [request,status]of cases){const r=await(request.method==='GET'?api.GET(request):api.POST(request));assert.equal(r.status,status,await r.clone().text());assert.equal(r.headers.get('cache-control'),'private, no-store');}
 assert.equal(rows('commitment_settlements').length,0);assert.equal(rows('expenses').length,1);
 assert.deepEqual(Object.keys(api).sort(),['GET','POST'],'sem PATCH/DELETE: histórico de baixas é preservado');
});

test('política de vínculos: lançamento gerado por baixa não é editado nem excluído por /api/finance',async()=>{
 const {api,finance,req,rows,sqlite}=fixture();
 const paid=await(await api.POST(req('POST','commitments/settlements',{body:body()}))).json();
 const received=await(await api.POST(req('POST','commitments/settlements',{body:{commitmentId:2,idempotencyKey:'api-chave-receita-02',amountCents:2000,settledOn:TODAY,person:'Member'}}))).json();
 const before={expenses:rows('expenses'),incomes:rows('incomes'),settlements:rows('commitment_settlements'),categories:rows('categories')};
 const expenseEdit={type:'expense',id:paid.settlement.expenseId,amount:'1,00',description:'Alterado',categoryId:101,paymentMethod:'pix',person:'Member',occurredAt:TODAY};
 const incomeEdit={type:'income',id:received.settlement.incomeId,amount:'1,00',description:'Alterado',categoryId:110,person:'Member',occurredAt:TODAY};
 for(const [response,label]of [
  [finance.PATCH(req('PATCH','finance',{body:expenseEdit})),'editar despesa vinculada'],
  [finance.PATCH(req('PATCH','finance',{body:incomeEdit})),'editar receita vinculada'],
  [finance.DELETE(req('DELETE','finance',{query:'type=expense&id='+paid.settlement.expenseId})),'excluir despesa vinculada'],
  [finance.DELETE(req('DELETE','finance',{query:'type=income&id='+received.settlement.incomeId})),'excluir receita vinculada'],
 ]){const r=await response;assert.equal(r.status,409,label);assert.match((await r.json()).error,/baixa de uma conta/,label);}
 assert.equal((await finance.DELETE(req('DELETE','finance',{query:'type=category&id=101'}))).status,409,'categoria com lançamentos continua protegida');
 assert.deepEqual({expenses:rows('expenses'),incomes:rows('incomes'),settlements:rows('commitment_settlements'),categories:rows('categories')},before);
 // Database backstop: even bypassing the API, the FK refuses to orphan a settlement.
 assert.throws(()=>sqlite.exec(`DELETE FROM expenses WHERE id=${paid.settlement.expenseId}`),/FOREIGN KEY/);
 // Unlinked entries keep the existing behaviour.
 const manual=await finance.PATCH(req('PATCH','finance',{body:{...expenseEdit,id:50,amount:'12,35'}}));assert.equal(manual.status,200);
 assert.equal((await finance.DELETE(req('DELETE','finance',{query:'type=expense&id=50'}))).status,200);
});
