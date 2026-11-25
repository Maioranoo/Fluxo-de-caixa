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
function fixture(schemaVersion=Infinity){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')&&Number(n.split('_')[0])<=schemaVersion).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 sqlite.exec("INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'admin@example.test','Admin'),(2,1,'member@example.test','Member'),(3,2,'ipe@example.test','Ipê');INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(201,2,'Casa','expense'),(110,1,'Salário','income');");
 const run=(sql,params,method)=>{const stmt=sqlite.prepare(sql);stmt.setReturnArrays(true);return {rows:method==='get'?stmt.get(...params):method==='run'?(stmt.run(...params),[]):stmt.all(...params)};};
 const orm=drizzle(async(sql,params,method)=>run(sql,params,method),async queries=>{sqlite.exec('BEGIN');try{const out=queries.map(q=>run(q.sql,q.params,q.method));sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}},{schema});
 const d1={prepare(sql){let values=[];const s={bind(...v){values=v;return s;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){return sqlite.prepare(sql).run(...values);},execute(){const st=sqlite.prepare(sql);return /^\s*(INSERT|UPDATE|DELETE)/i.test(sql)&&!/RETURNING/i.test(sql)?(st.run(...values),{results:[]}):{results:st.all(...values)};}};return s;},async batch(list){sqlite.exec('BEGIN');try{const out=list.map(x=>x.execute());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const tenancy=load('db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test'}},'.':{getDb:()=>orm},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':security,'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>({debug(){},warn(){}})},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const api=load('app/api/commitments/route.ts',{'../../lib/server/observability/runtime.ts':routeObservability,'../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../db':{getD1:()=>d1},'../../../db/tenancy':tenancy,'../security':security,'../../lib/server/commitments.ts':commitments});
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const imports=load('app/api/imports/route.ts',{'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm,getD1:()=>d1},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/budget-affected-months.ts':affectedMonths,'../security':security,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/imports/validation.ts':importValidation,'../../lib/validation.ts':validation,'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const req=(method='GET',query='',body,email='member@example.test',family='1',origin,path='commitments')=>new Request(`https://fixture.example.test/api/${path}?${query}`,{method,headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family,...(body?{'content-type':'application/json'}:{}),...(origin?{origin}:{})},...(body?{body:JSON.stringify(body)}:{})});
 return {sqlite,api,finance,imports,req};
}

// Audit finding (Etapa 7), now split in two:
// - WITH an idempotency key (migration 0012 + server): retries never duplicate. Regular tests below.
// - WITHOUT a key (the current forms, which do not send one yet): the legacy behavior still duplicates.
//   Those stay `todo` until the interface step sends the key; they document the remaining exposure.
const importPayload=()=>({fileName:'extrato.csv',fileHash:'a'.repeat(64),sourceType:'csv',mode:'minimal',referenceMonth:'2026-11',rows:[{clientId:'linha-1',selected:true,amountCents:12345,description:'Mercado'},{clientId:'linha-2',selected:true,amountCents:6789,description:'Farmácia'}]});
const payments=sqlite=>sqlite.exec("INSERT OR IGNORE INTO payment_methods(household_id,key,name,is_card) VALUES(1,'pix','Pix',0),(1,'card','Cartão',1)");
const count=(sqlite,table,where='household_id=1')=>sqlite.prepare(`SELECT count(*) n FROM ${table} WHERE ${where}`).get().n;
const expense={type:'expense',amount:'45,90',description:'Padaria',categoryId:101,paymentMethod:'pix',person:'Member',occurredAt:'2026-11-20',installments:1};
const installments={type:'expense',amount:'300,00',description:'Geladeira',categoryId:101,paymentMethod:'card',person:'Member',occurredAt:'2026-11-20',installments:3};
const send=async(route,path,body)=>{const r=await route.POST(fixtureReq(path,body));return {status:r.status,body:await r.json()};};
let fixtureReq;
const setup=(version)=>{const f=fixture(version);fixtureReq=(path,body)=>f.req('POST','',body,undefined,undefined,undefined,path);payments(f.sqlite);return f;};

test('com chave: repetir o commit de importação (resposta perdida) devolve o lote original sem gravar outro',async()=>{
 const {imports,sqlite}=setup(),body={...importPayload(),idempotencyKey:'importacao-chave-0001'};
 const first=await send(imports,'imports',body);assert.equal(first.status,201);assert.equal(first.body.replayed,false);
 const before={batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')};
 const retry=await send(imports,'imports',body);
 assert.equal(retry.status,200);assert.equal(retry.body.replayed,true);assert.deepEqual(retry.body.batch,first.body.batch);assert.deepEqual(retry.body.affectedMonths,['2026-11']);
 assert.deepEqual({batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')},before);
});

test('com chave: repetir a criação de uma despesa devolve o mesmo lançamento sem duplicar',async()=>{
 const {finance,sqlite}=setup(),body={...expense,idempotencyKey:'despesa-chave-000001'};
 const first=await send(finance,'finance',body);assert.equal(first.status,201);
 const before=count(sqlite,'expenses');
 const retry=await send(finance,'finance',body);
 assert.equal(retry.status,200);assert.equal(retry.body.replayed,true);assert.deepEqual(retry.body.expenses.map(e=>e.id),first.body.expenses.map(e=>e.id));
 assert.equal(retry.body.expenses[0].amountCents,4590);assert.equal(count(sqlite,'expenses'),before);
});

test('com chave: repetir uma compra parcelada devolve as mesmas parcelas (3 continuam 3)',async()=>{
 const {finance,sqlite}=setup(),body={...installments,idempotencyKey:'parcelada-chave-00001'};
 const first=await send(finance,'finance',body);assert.equal(first.status,201);assert.equal(first.body.expenses.length,3);
 const retry=await send(finance,'finance',body);
 assert.equal(retry.status,200);assert.deepEqual(retry.body.expenses.map(e=>e.id),first.body.expenses.map(e=>e.id));assert.equal(retry.body.installments,3);
 assert.equal(count(sqlite,'expenses',"household_id=1 AND description LIKE 'Geladeira%'"),3);
 assert.equal(sqlite.prepare("SELECT sum(amount_cents) t FROM expenses WHERE description LIKE 'Geladeira%'").get().t,30000,'centavos preservados');
});

test('com chave: mesma chave com conteúdo diferente é recusada (409) sem gravar; chave inválida (400)',async()=>{
 const {finance,imports,sqlite}=setup();
 assert.equal((await send(finance,'finance',{...expense,idempotencyKey:'conflito-chave-00001'})).status,201);
 const before=count(sqlite,'expenses');
 const changed=await send(finance,'finance',{...expense,amount:'46,90',idempotencyKey:'conflito-chave-00001'});
 assert.equal(changed.status,409);assert.match(changed.body.error,/dados diferentes/);
 assert.equal((await send(finance,'finance',{...installments,idempotencyKey:'conflito-chave-00001'})).status,409,'outra operação com a mesma chave');
 assert.equal((await send(imports,'imports',{...importPayload(),idempotencyKey:'conflito-chave-00001'})).status,409,'importação com chave de despesa');
 assert.equal(count(sqlite,'expenses'),before);assert.equal(count(sqlite,'import_batches'),0);
 for(const idempotencyKey of ['curta','x'.repeat(65),'com espaço 0000000000',42])assert.equal((await send(finance,'finance',{...expense,idempotencyKey})).status,400);
 assert.equal(count(sqlite,'expenses'),before);
});

test('banco sem a migration 0012 (schema 11): sem chave segue funcionando; com chave recusa (503) sem gravar nada',async()=>{
 const {finance,imports,sqlite}=setup(11);
 assert.equal(sqlite.prepare("SELECT count(*) n FROM sqlite_master WHERE name='request_idempotency'").get().n,0);
 assert.equal((await send(finance,'finance',expense)).status,201,'cliente atual (sem chave) não consulta a tabela nova');
 assert.equal((await send(imports,'imports',importPayload())).status,201);
 const before={expenses:count(sqlite,'expenses'),batches:count(sqlite,'import_batches'),incomes:count(sqlite,'incomes')};
 for(const [route,path,body] of [[finance,'finance',{...expense,idempotencyKey:'schema-onze-000001'}],[finance,'finance',{...installments,idempotencyKey:'schema-onze-000002'}],[imports,'imports',{...importPayload(),idempotencyKey:'schema-onze-000003'}]]){
  const r=await send(route,path,body);assert.equal(r.status,503);assert.match(r.body.error,/Nada foi gravado/);
 }
 assert.deepEqual({expenses:count(sqlite,'expenses'),batches:count(sqlite,'import_batches'),incomes:count(sqlite,'incomes')},before);
});

test('sem chave (formulários atuais): repetir o commit de importação ainda grava outro lote',{todo:'proteção exige que a interface envie idempotencyKey (próxima etapa)'},async()=>{
 const {imports,sqlite}=setup();
 assert.equal((await send(imports,'imports',importPayload())).status,201);
 const before={batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')};
 await send(imports,'imports',importPayload());
 assert.deepEqual({batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')},before,'sem chave o servidor não distingue um retry de uma nova importação');
});

test('sem chave (formulários atuais): repetir a criação de uma despesa ainda cria outro gasto',{todo:'proteção exige que a interface envie idempotencyKey (próxima etapa)'},async()=>{
 const {finance,sqlite}=setup();
 assert.equal((await send(finance,'finance',expense)).status,201);
 const before=count(sqlite,'expenses');await send(finance,'finance',expense);
 assert.equal(count(sqlite,'expenses'),before);
});

test('sem chave (formulários atuais): repetir uma compra parcelada ainda duplica as parcelas',{todo:'proteção exige que a interface envie idempotencyKey (próxima etapa)'},async()=>{
 const {finance,sqlite}=setup();
 assert.equal((await send(finance,'finance',installments)).status,201);
 const before=count(sqlite,'expenses');await send(finance,'finance',installments);
 assert.equal(count(sqlite,'expenses'),before);
});

test('linha de base (sem chave): cada commit válido grava exatamente um lote com suas linhas, de forma atômica',async()=>{
 const {imports,sqlite}=setup();
 const r=await send(imports,'imports',importPayload());assert.equal(r.status,201);assert.equal(r.body.replayed,undefined,'contrato antigo sem campos novos');
 assert.equal(count(sqlite,'import_batches'),1);assert.equal(count(sqlite,'expenses','import_batch_id IS NOT NULL'),2);
 assert.equal(sqlite.prepare('SELECT total_cents t FROM import_batches').get().t,12345+6789);
 assert.equal(count(sqlite,'request_idempotency'),0,'requisições sem chave não gravam registros de idempotência');
});
