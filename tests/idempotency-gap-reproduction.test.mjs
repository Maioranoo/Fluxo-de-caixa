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
 const d1={prepare(sql){let values=[];const s={bind(...v){values=v;return s;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){return sqlite.prepare(sql).run(...values);},execute(){const st=sqlite.prepare(sql);return /^\s*(INSERT|UPDATE|DELETE)/i.test(sql)&&!/RETURNING/i.test(sql)?(st.run(...values),{results:[]}):{results:st.all(...values)};}};return s;},async batch(list){sqlite.exec('BEGIN');try{const out=list.map(x=>x.execute());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const tenancy=load('db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test'}},'.':{getDb:()=>orm},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':security,'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>({debug(){},warn(){}})},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const api=load('app/api/commitments/route.ts',{'../../lib/server/observability/runtime.ts':routeObservability,'../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../db':{getD1:()=>d1},'../../../db/tenancy':tenancy,'../security':security,'../../lib/server/commitments.ts':commitments});
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const imports=load('app/api/imports/route.ts',{'../../../db':{getDb:()=>orm,getD1:()=>d1},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/budget-affected-months.ts':affectedMonths,'../security':security,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/imports/validation.ts':importValidation,'../../lib/validation.ts':validation,'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const req=(method='GET',query='',body,email='member@example.test',family='1',origin,path='commitments')=>new Request(`https://fixture.example.test/api/${path}?${query}`,{method,headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family,...(body?{'content-type':'application/json'}:{}),...(origin?{origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {sqlite,api,finance,imports,req};
}

// REPRODUCTION of the audit finding (Etapa 7). These tests state the DESIRED behaviour and are marked `todo`:
// they currently fail, documenting the gap, without failing the suite. They become regular tests once the
// approved migration 0012 and server-side idempotency keys are implemented (docs/IDEMPOTENCIA_LANCAMENTOS.md).
const importPayload=()=>({fileName:'extrato.csv',fileHash:'a'.repeat(64),sourceType:'csv',mode:'minimal',referenceMonth:'2026-11',rows:[{clientId:'linha-1',selected:true,amountCents:12345,description:'Mercado'},{clientId:'linha-2',selected:true,amountCents:6789,description:'Farmácia'}]});
const payments=sqlite=>sqlite.exec("INSERT OR IGNORE INTO payment_methods(household_id,key,name,is_card) VALUES(1,'pix','Pix',0),(1,'card','Cartão',1)");
const count=(sqlite,table,where='household_id=1')=>sqlite.prepare(`SELECT count(*) n FROM ${table} WHERE ${where}`).get().n;

test('reprodução: repetir o mesmo commit de importação (retry após resposta perdida) não deve duplicar o lote',{todo:'requer chave de idempotência persistida (migration 0012)'},async()=>{
 const {imports,req,sqlite}=fixture();
 const first=await imports.POST(req('POST','',importPayload(),undefined,undefined,undefined,'imports'));assert.equal(first.status,201);
 const before={batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')};
 await imports.POST(req('POST','',importPayload(),undefined,undefined,undefined,'imports'));
 assert.deepEqual({batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')},before,'hoje: um segundo lote inteiro é gravado');
});

test('reprodução: repetir a criação de uma despesa manual não deve duplicar o lançamento',{todo:'requer chave de idempotência persistida (migration 0012)'},async()=>{
 const {finance,req,sqlite}=fixture();payments(sqlite);
 const body={type:'expense',amount:'45,90',description:'Padaria',categoryId:101,paymentMethod:'pix',person:'Member',occurredAt:'2026-11-20',installments:1};
 assert.equal((await finance.POST(req('POST','',body,undefined,undefined,undefined,'finance'))).status,201);
 const before=count(sqlite,'expenses');
 await finance.POST(req('POST','',body,undefined,undefined,undefined,'finance'));
 assert.equal(count(sqlite,'expenses'),before,'hoje: o retry cria um segundo gasto');
});

test('reprodução: repetir uma compra parcelada não deve duplicar as parcelas',{todo:'requer chave de idempotência persistida (migration 0012)'},async()=>{
 const {finance,req,sqlite}=fixture();payments(sqlite);
 const body={type:'expense',amount:'300,00',description:'Geladeira',categoryId:101,paymentMethod:'card',person:'Member',occurredAt:'2026-11-20',installments:3};
 assert.equal((await finance.POST(req('POST','',body,undefined,undefined,undefined,'finance'))).status,201);
 const before=count(sqlite,'expenses');await finance.POST(req('POST','',body,undefined,undefined,undefined,'finance'));
 assert.equal(count(sqlite,'expenses'),before);
});

test('linha de base atual (sem chave): cada commit válido grava exatamente um lote com suas linhas, de forma atômica',async()=>{
 const {imports,req,sqlite}=fixture();
 const r=await imports.POST(req('POST','',importPayload(),undefined,undefined,undefined,'imports'));assert.equal(r.status,201);
 assert.equal(count(sqlite,'import_batches'),1);assert.equal(count(sqlite,'expenses','import_batch_id IS NOT NULL'),2);
 assert.equal(sqlite.prepare('SELECT total_cents t FROM import_batches').get().t,12345+6789);
});
