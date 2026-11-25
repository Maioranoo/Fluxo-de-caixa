import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {drizzle} from 'drizzle-orm/sqlite-proxy';
import * as schema from '../db/schema.ts';
import * as commitments from '../app/lib/server/commitments.ts';
import * as security from '../app/lib/server/http-security.ts';
import * as validation from '../app/lib/validation.ts';
import {resolveTrustedIdentity} from '../app/lib/server/trusted-identity.ts';
import * as appearance from '../app/lib/category-appearance.ts';
import * as affectedMonths from '../app/lib/budget-affected-months.ts';
import * as fingerprint from '../app/lib/imports/fingerprint.ts';
import * as importValidation from '../app/lib/imports/validation.ts';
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
const measure={markErrorObserved(){},measureOperation:(_logger,_options,operation)=>operation()};
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 sqlite.exec("INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'admin@example.test','Admin'),(2,1,'member@example.test','Member'),(3,2,'ipe@example.test','Ipê');INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(201,2,'Casa','expense'),(110,1,'Salário','income');");
 const run=(sql,params,method)=>{const stmt=sqlite.prepare(sql);stmt.setReturnArrays(true);return {rows:method==='get'?stmt.get(...params):method==='run'?(stmt.run(...params),[]):stmt.all(...params)};};
 const orm=drizzle(async(sql,params,method)=>run(sql,params,method),async queries=>{sqlite.exec('BEGIN');try{const out=queries.map(q=>run(q.sql,q.params,q.method));sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}},{schema});
 const d1={prepare(sql){let values=[];return {bind(...v){values=v;return this;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};}};}};
 const tenancy=load('db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test'}},'.':{getDb:()=>orm},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':security,'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>({debug(){},warn(){}})},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const api=load('app/api/commitments/route.ts',{'../../lib/server/observability/runtime.ts':routeObservability,'../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../db':{getD1:()=>d1},'../../../db/tenancy':tenancy,'../security':security,'../../lib/server/commitments.ts':commitments});
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const imports=load('app/api/imports/route.ts',{'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm,getD1:()=>d1},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/budget-affected-months.ts':affectedMonths,'../security':security,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/imports/validation.ts':importValidation,'../../lib/validation.ts':validation,'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const req=(method='GET',query='',body,email='member@example.test',family='1',origin,path='commitments')=>new Request(`https://fixture.example.test/api/${path}?${query}`,{method,headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family,...(body?{'content-type':'application/json'}:{}),...(origin?{origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {sqlite,api,finance,imports,req};
}
const payable={kind:'payable',description:'Conta de luz',amountCents:15000,dueDate:'2026-11-24',categoryId:101};

test('CRUD autenticado usa a família da identidade e responde sem cache',async()=>{
 const {api,req,sqlite}=fixture();
 const created=await api.POST(req('POST','',payable));assert.equal(created.status,201);assert.equal(created.headers.get('cache-control'),'private, no-store');const {commitment}=await created.json();
 assert.equal(commitment.householdId,1);assert.equal(commitment.status,'pending');assert.equal(commitment.remainingCents,15000);
 const listed=await api.GET(req('GET','kind=payable&status=open'));assert.equal(listed.status,200);const page=await listed.json();assert.deepEqual(page.commitments.map(c=>c.id),[commitment.id]);assert.equal(page.allowIncome,true);assert.match(page.today,/^\d{4}-\d{2}-\d{2}$/);
 assert.equal((await(await api.GET(req('GET','id='+commitment.id))).json()).commitment.description,'Conta de luz');
 const patched=await api.PATCH(req('PATCH','',{id:commitment.id,amountCents:16000}));assert.equal(patched.status,200);assert.equal((await patched.json()).commitment.amountCents,16000);
 assert.equal((await api.DELETE(req('DELETE','id='+commitment.id))).status,200);assert.equal(sqlite.prepare('SELECT count(*) n FROM commitments').get().n,0);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM expenses').get().n+sqlite.prepare('SELECT count(*) n FROM incomes').get().n,0);
});

test('a receber exige família com entradas habilitadas; Ipê recebe 403 e nada é gravado',async()=>{
 const {api,req,sqlite}=fixture();
 assert.equal((await api.POST(req('POST','',{...payable,kind:'receivable',categoryId:110}))).status,201);
 const blocked=await api.POST(req('POST','',{...payable,kind:'receivable',categoryId:null},'ipe@example.test','2'));assert.equal(blocked.status,403);assert.match((await blocked.json()).error,/receber/);
 assert.equal((await api.GET(req('GET','kind=receivable',undefined,'ipe@example.test','2'))).status,403);
 assert.equal((await api.POST(req('POST','',{...payable,categoryId:201},'ipe@example.test','2'))).status,201);
 assert.deepEqual(sqlite.prepare('SELECT household_id,kind FROM commitments ORDER BY id').all().map(r=>({...r})),[{household_id:1,kind:'receivable'},{household_id:2,kind:'payable'}]);
});

test('identidade, permissões, CSRF, parâmetros e corpo inválidos falham sem gravar',async()=>{
 const {api,req,sqlite}=fixture();const {commitment}=await(await api.POST(req('POST','',payable))).json();
 const cases=[
  [api.GET(req('GET','',undefined,null)),401],[api.GET(req('GET','',undefined,'unknown@example.test')),403],[api.GET(req('GET','',undefined,'member@example.test','2')),403],
  [api.POST(req('POST','',payable,null)),401],[api.POST(req('POST','',payable,'member@example.test','2')),403],[api.POST(req('POST','',payable,undefined,undefined,'https://foreign.example.test')),403],
  [api.PATCH(req('PATCH','',{id:commitment.id,amountCents:1},undefined,undefined,'https://foreign.example.test')),403],[api.DELETE(req('DELETE','id='+commitment.id,undefined,undefined,undefined,'https://foreign.example.test')),403],
  [api.POST(req('POST','householdId=2',payable)),400],[api.POST(req('POST','',{...payable,householdId:2})),400],[api.POST(req('POST','',{...payable,amountCents:'150,00'})),400],[api.POST(req('POST','',{...payable,categoryId:201})),400],[api.POST(req('POST','',{...payable,categoryId:110})),400],
  [api.GET(req('GET','status=x')),400],[api.GET(req('GET','limit=500')),400],[api.GET(req('GET','id=1&id=2')),400],
  [api.PATCH(req('PATCH','',{id:commitment.id,kind:'receivable'})),400],[api.PATCH(req('PATCH','id=1',{id:commitment.id,amountCents:1})),400],
  [api.PATCH(req('PATCH','',{id:commitment.id,amountCents:1},'ipe@example.test','2')),404],[api.DELETE(req('DELETE','id='+commitment.id,undefined,'ipe@example.test','2')),404],
  [api.DELETE(req('DELETE','id=abc')),400],[api.DELETE(req('DELETE','')),400],[api.DELETE(req('DELETE','id=1&kind=payable')),400],
 ];
 for(const [response,status]of cases){const r=await response;assert.equal(r.status,status,await r.clone().text());assert.equal(r.headers.get('cache-control'),'private, no-store');}
 const text=await api.POST(new Request('https://fixture.example.test/api/commitments',{method:'POST',headers:{'oai-authenticated-user-email':'member@example.test','x-household-id':'1','content-type':'text/plain'},body:JSON.stringify(payable)}));assert.equal(text.status,415);
 assert.deepEqual(sqlite.prepare('SELECT id,household_id,amount_cents FROM commitments').all().map(r=>({...r})),[{id:commitment.id,household_id:1,amount_cents:15000}]);
});

test('categorias usadas por compromissos não mudam de tipo nem são apagadas (finanças e importação)',async()=>{
 const {api,finance,imports,req,sqlite}=fixture();await api.POST(req('POST','',payable));
 const change=await finance.PATCH(req('PATCH','',{type:'category',id:101,name:'Casa',kind:'income'},undefined,undefined,undefined,'finance'));assert.equal(change.status,409);assert.match((await change.json()).error,/contas a pagar ou receber/);
 const remove=await finance.DELETE(req('DELETE','type=category&id=101',undefined,undefined,undefined,undefined,'finance'));assert.equal(remove.status,409);assert.match((await remove.json()).error,/contas a pagar ou receber/);
 assert.equal((await finance.PATCH(req('PATCH','',{type:'category',id:101,name:'Moradia',kind:'expense'},undefined,undefined,undefined,'finance'))).status,200);
 sqlite.exec("INSERT INTO categories(id,household_id,name,kind) VALUES(150,1,'Criada pelo lote','expense');INSERT INTO import_batches(id,household_id,original_filename,file_hash,source_type,mode,reference_month,imported_by_name,item_count,total_cents) VALUES(70,1,'lote.csv','hash','csv','full','2026-11','Member',1,500);INSERT INTO import_batch_categories(import_batch_id,category_id) VALUES(70,150);INSERT INTO expenses(id,household_id,category_id,amount_cents,occurred_at,import_batch_id,reference_month) VALUES(80,1,150,500,'2026-11-02',70,'2026-11')");
 await api.POST(req('POST','',{...payable,categoryId:150}));
 assert.equal((await imports.DELETE(req('DELETE','id=70',undefined,undefined,undefined,undefined,'imports'))).status,200);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM categories WHERE id=150').get().n,1,'categoria com compromisso preservada ao excluir lote');
 assert.equal(sqlite.prepare('SELECT count(*) n FROM import_batches WHERE id=70').get().n,0);
 const free=await finance.DELETE(req('DELETE','type=category&id=110',undefined,undefined,undefined,undefined,'finance'));assert.equal(free.status,200,'categoria sem vínculos continua podendo ser apagada');
});
