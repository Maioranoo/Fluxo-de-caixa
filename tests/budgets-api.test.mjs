import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {drizzle} from 'drizzle-orm/sqlite-proxy';
import * as schema from '../db/schema.ts';
import * as budgets from '../app/lib/server/budgets.ts';
import * as security from '../app/lib/server/http-security.ts';
import * as validation from '../app/lib/validation.ts';
import {resolveTrustedIdentity} from '../app/lib/server/trusted-identity.ts';
import * as appearance from '../app/lib/category-appearance.ts';
import * as budgetAlerts from '../app/lib/server/budget-alerts.ts';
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
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 sqlite.exec("INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'admin@example.test','Admin'),(2,1,'member@example.test','Member'),(3,2,'ipe@example.test','Ipê');INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(201,2,'Casa','expense'),(110,1,'Salário','income');");
 let beforeCategoryUpdate=()=>{};
 const orm=drizzle(async(sql,params,method)=>{if(/^update "categories"/i.test(sql))beforeCategoryUpdate();const stmt=sqlite.prepare(sql);stmt.setReturnArrays(true);return {rows:method==='get'?stmt.get(...params):stmt.all(...params)};},{schema});
 orm.batch=async statements=>{const result=[];sqlite.exec('BEGIN');try{for(const statement of statements)result.push(await statement);sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}};
 const d1={prepare(sql){let values=[];return {bind(...v){values=v;return this;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};}};}};
 const tenancy=load('db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test'}},'.':{getDb:()=>orm},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':security,'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>({debug(){},warn(){}})},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const api=load('app/api/budgets/route.ts',{'../../lib/server/observability/runtime.ts':routeObservability,'../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../db':{getD1:()=>d1},'../../../db/tenancy':tenancy,'../security':security,'../../lib/server/budgets.ts':budgets});
 const alertsApi=load('app/api/budgets/alerts/route.ts',{'../../../lib/server/observability/runtime.ts':routeObservability,'../../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../../db':{getD1:()=>d1},'../../../../db/tenancy':tenancy,'../../security':security,'../../../lib/server/budget-alerts.ts':budgetAlerts});
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':{markErrorObserved(){}},'../../lib/server/observability/runtime.ts':{observabilityForRequest:()=>({logger:{info(){},error(){},warn(){}}})}});
 const req=(method='GET',query='month=2026-11',body,email='member@example.test',family='1',origin)=>new Request('https://fixture.example.test/api/budgets?'+query,{method,headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family,...(body?{'content-type':'application/json'}:{}),...(origin?{origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {sqlite,api,alertsApi,finance,req,onCategoryUpdate(fn){beforeCategoryUpdate=fn;}};
}
test('CRUD autorizado usa família da identidade; membros não podem trocar de família',async()=>{
 const {api,req,sqlite}=fixture();const response=await api.POST(req('POST','',{month:'2026-11',limitCents:10000,categoryId:101}));assert.equal(response.status,201);const {budget}=await response.json();
 assert.equal((await api.GET(req())).status,200);assert.equal((await api.PATCH(req('PATCH','',{id:budget.id,limitCents:20000}))).status,200);
 for(const method of ['GET','POST','PATCH','DELETE'])assert.equal((await api[method](req(method,method==='GET'?'month=2026-11':'id='+budget.id,method==='POST'?{month:'2026-11',limitCents:100}:method==='PATCH'?{id:budget.id,limitCents:200}:undefined,'member@example.test','2'))).status,403);
 assert.equal((await api.PATCH(req('PATCH','',{id:budget.id,limitCents:200},'ipe@example.test','2'))).status,404);
 assert.equal((await api.DELETE(req('DELETE','id='+budget.id,undefined,'ipe@example.test','2'))).status,404);
 assert.equal((await api.POST(req('POST','',{month:'2026-11',limitCents:100,categoryId:201},'ipe@example.test','2'))).status,201);
 assert.equal((await api.DELETE(req('DELETE','id='+budget.id))).status,200);assert.equal(sqlite.prepare('SELECT count(*) n FROM households').get().n,2);
});
test('registro de alertas exige POST explícito, identidade, mesma origem e família autorizada',async()=>{
 const {api,alertsApi,sqlite,req}=fixture();assert.deepEqual(Object.keys(alertsApi),['POST']);
 await api.POST(req('POST','',{month:'2026-11',limitCents:100,categoryId:101}));sqlite.exec("INSERT INTO expenses(household_id,category_id,amount_cents,occurred_at) VALUES(1,101,100,'2026-11-01')");
 for(const [r,status]of [[req('POST','',{month:'2026-11'},null),401],[req('POST','',{month:'2026-11'},'unknown@example.test'),403],[req('POST','',{month:'2026-11'},'member@example.test','2'),403],[req('POST','',{month:'2026-11'},undefined,undefined,'https://foreign.example.test'),403],[req('POST','month=2026-11',{month:'2026-11'}),400],[req('POST','',{month:'2026-13'}),400],[req('POST','',{month:'2026-11',householdId:2}),400],[req('POST','',{month:'2026-11',consumedCents:999999}),400]])assert.equal((await alertsApi.POST(r)).status,status);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM budget_alert_receipts').get().n,0);
 const first=await alertsApi.POST(req('POST','',{month:'2026-11'}));assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'private, no-store');assert.equal((await first.json()).alerts.length,1);
 assert.equal((await(await alertsApi.POST(req('POST','',{month:'2026-11'}))).json()).alerts.length,0);
 assert.equal((await(await alertsApi.POST(req('POST','',{month:'2026-11'},'ipe@example.test','2'))).json()).alerts.length,0);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM budget_alert_receipts').get().n,3);
});
test('categorias com limites não mudam para receita nem são apagadas; guarda atômica cobre corrida',async()=>{
 const {sqlite,api,finance,req,onCategoryUpdate}=fixture();const {budget}=await(await api.POST(req('POST','',{month:'2026-11',limitCents:10000,categoryId:101}))).json();
 const change=()=>finance.PATCH(req('PATCH','',{type:'category',id:101,name:'Casa',kind:'income'}));
 assert.equal((await change()).status,409);assert.equal((await finance.DELETE(req('DELETE','type=category&id=101'))).status,409);
 assert.equal((await api.DELETE(req('DELETE','id='+budget.id))).status,200);
 onCategoryUpdate(()=>sqlite.exec("INSERT INTO monthly_budgets(household_id,month,category_id,limit_cents) VALUES(1,'2026-11',101,10000)"));
 assert.equal((await change()).status,404);assert.equal(sqlite.prepare('SELECT kind FROM categories WHERE id=101').get().kind,'expense');assert.equal(sqlite.prepare('SELECT count(*) n FROM monthly_budgets WHERE category_id=101').get().n,1);
});
test('identidade, CSRF, parâmetros e categorias inválidos falham sem vazar dados',async()=>{
 const {api,req}=fixture();for(const [r,status]of [[req('GET',undefined,undefined,null),401],[req('GET',undefined,undefined,'unknown@example.test'),403],[req('GET','month=2026-13'),400],[req('GET','month=2026-11&month=2026-10'),400],[req('GET','month=2026-11&householdId=2'),400],[req('POST','',{month:'2026-11',limitCents:100},undefined,undefined,'https://external.example.test'),403]]){const res=await api[r.method](r);assert.equal(res.status,status);assert.equal(res.headers.get('cache-control'),'private, no-store');}
 for(const categoryId of [201,110,999])assert.equal((await api.POST(req('POST','',{month:'2026-11',limitCents:100,categoryId}))).status,400);
});

test('metadados confirmados cobrem parcelas e competências anteriores/posteriores sem emitir alertas',async()=>{
 const {sqlite,finance,req}=fixture();sqlite.exec("INSERT INTO payment_methods(household_id,key,name,is_card) VALUES(1,'card','Cartão',1)");
 const input={type:'expense',amount:'30,00',description:'Parcela sintética',categoryId:101,paymentMethod:'card',person:'Member',occurredAt:'2026-11-25',installments:3};
 const created=await finance.POST(req('POST','',input));assert.equal(created.status,201);const saved=await created.json();assert.deepEqual(saved.affectedMonths,['2026-11','2026-12','2027-01']);assert.equal(saved.expenses.length,3);
 const id=saved.expenses[0].id;const edited=await finance.PATCH(req('PATCH','',{...input,id,amount:'10,00',occurredAt:'2026-10-25'}));assert.equal(edited.status,200);assert.deepEqual((await edited.json()).affectedMonths,['2026-10','2026-11']);
 const removed=await finance.DELETE(req('DELETE','type=expense&id='+id));assert.equal(removed.status,200);const deleted=await removed.json();assert.deepEqual(deleted.affectedMonths,['2026-10','2026-12','2027-01']);assert.equal(deleted.deletedIds.length,3);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM budget_alert_receipts').get().n,0);
});

test('edição importada informa ambas as competências, independentemente da data original',async()=>{
 const {sqlite,finance,req}=fixture();sqlite.exec("INSERT INTO import_batches(id,household_id,original_filename,file_hash,source_type,mode,reference_month,imported_by_name,item_count,total_cents) VALUES(50,1,'teste.csv','teste','csv','full','2026-11','Teste',1,1000);INSERT INTO expenses(id,household_id,category_id,amount_cents,description,occurred_at,reference_month,import_batch_id) VALUES(60,1,101,1000,'Compra importada','2025-02-01','2026-11',50)");
 const r=await finance.PATCH(req('PATCH','',{type:'expense',id:60,amount:'10,00',description:'Compra importada',categoryId:101,person:'Member',occurredAt:'2025-02-01',referenceMonth:'2026-12'}));assert.equal(r.status,200);assert.deepEqual((await r.json()).affectedMonths,['2026-11','2026-12']);
});
