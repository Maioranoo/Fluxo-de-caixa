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
import * as entry from '../app/lib/entry-idempotency.ts';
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

// Audit finding (Etapa 7), now fixed end to end: the server deduplicates requests carrying an idempotency key
// (migration 0012) and the forms always send one. Only legacy clients without a key keep the old behavior.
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
 assert.equal(changed.status,409);assert.match(changed.body.error,/dados diferentes/);assert.equal(changed.body.code,'idempotency_conflict','código legível pelo cliente');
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
  const r=await send(route,path,body);assert.equal(r.status,503);assert.match(r.body.error,/Nada foi gravado/);assert.equal(r.body.code,'idempotency_unavailable');
 }
 assert.deepEqual({expenses:count(sqlite,'expenses'),batches:count(sqlite,'import_batches'),incomes:count(sqlite,'incomes')},before);
});

// Former `todo` reproductions, now effective: the interface flow (app/lib/entry-idempotency.ts, used by the expense,
// income and import forms) always sends a key and reuses it after a lost response, a double click or a reload.
const memoryStore=()=>{const map=new Map();return {map,getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};
const viewer='c'.repeat(32);
const lost=send=>async()=>{await send();throw new TypeError('Failed to fetch');}; // server committed, response never arrived

test('fluxo da interface: importação com resposta perdida é reenviada com a mesma chave e não grava outro lote',async()=>{
 entry.resetEntryIntents();const {imports,sqlite}=setup(),store=memoryStore(),intent=()=>entry.entryIntent('1',viewer,'import',store);
 const first=intent().begin();
 const outcome=await entry.sendEntry(lost(()=>imports.POST(fixtureReq('imports',{...importPayload(),idempotencyKey:first.key}))));
 assert.equal(outcome.kind,'uncertain');intent().settle(first.key,outcome,first.wasUncertain);
 const before={batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')};assert.equal(before.batches,1,'o servidor gravou a primeira tentativa');
 const retry=intent().begin();assert.equal(retry.key,first.key,'nenhuma chave nova depois do timeout');
 const second=await entry.sendEntry(()=>imports.POST(fixtureReq('imports',{...importPayload(),idempotencyKey:retry.key})));
 assert.equal(second.kind,'replayed');intent().settle(retry.key,second,retry.wasUncertain);
 assert.deepEqual({batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')},before);
 assert.notEqual(intent().begin().key,first.key,'confirmada a intenção, a próxima importação recebe outra chave');
});

test('fluxo da interface: recarregar com importação pendente e selecionar de novo o arquivo recupera o lote original sem duplicar',async()=>{
 entry.resetEntryIntents();const {imports,sqlite}=setup(),store=memoryStore(),intent=()=>entry.entryIntent('1',viewer,'import',store);
 const probe=(key,extra={})=>({...importPayload(),rows:[],idempotencyKey:key,...extra}); // verification only: no rows
 // 1. A first attempt timed out before reaching the server (nothing recorded): the import is pending.
 const timedOut=intent().begin();intent().settle(timedOut.key,{kind:'uncertain'},timedOut.wasUncertain);
 // Checking the file can never import; the key and its uncertainty are kept.
 const pending=intent().begin();assert.equal(pending.key,timedOut.key);
 const early=await entry.sendEntry(()=>imports.POST(fixtureReq('imports',probe(pending.key))));
 assert.equal(early.kind,'rejected');intent().settle(pending.key,early,pending.wasUncertain);
 assert.equal(count(sqlite,'import_batches'),0,'a verificação sem linhas nunca grava');assert.equal(intent().recovered(),true,'a chave continua pendente');
 // 2. The original commit arrives (response lost); the tab is reloaded (memory gone, only the key survives).
 const original=intent().begin();assert.equal(original.key,pending.key);
 assert.equal((await entry.sendEntry(lost(()=>imports.POST(fixtureReq('imports',{...importPayload(),idempotencyKey:original.key}))))).kind,'uncertain');
 intent().settle(original.key,{kind:'uncertain'},original.wasUncertain);entry.resetEntryIntents();
 const before={batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')};assert.equal(before.batches,1);
 assert.equal(intent().recovered(),true,'depois de recarregar, a tela sabe que há uma importação pendente');
 // 3. Same file selected again: recognized from the original result, nothing written.
 const check=intent().begin();
 const recovered=await entry.sendEntry(()=>imports.POST(fixtureReq('imports',probe(check.key))));
 assert.equal(recovered.kind,'replayed');assert.ok(recovered.body.batch?.id>0);intent().settle(check.key,recovered,check.wasUncertain);
 assert.deepEqual({batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')},before);assert.equal(intent().recovered(),false,'pendência resolvida');
 // The re-preview of the same file differs (rows flagged as duplicates and unselected): still the same intent.
 const rereviewed={...importPayload(),idempotencyKey:check.key,rows:importPayload().rows.map(row=>({...row,selected:row.clientId==='linha-1',warnings:['possible_duplicate']}))};
 assert.equal((await send(imports,'imports',rereviewed)).body.replayed,true,'mesmo arquivo com outra revisão: reconhecido, sem novo lote');
 // Another file or destination month with the same key: conflict, never a second batch.
 assert.equal((await send(imports,'imports',probe(check.key,{fileHash:'b'.repeat(64)}))).body.code,'idempotency_conflict');
 assert.equal((await send(imports,'imports',probe(check.key,{referenceMonth:'2026-12'}))).body.code,'idempotency_conflict');
 assert.deepEqual({batches:count(sqlite,'import_batches'),expenses:count(sqlite,'expenses')},before);
 // Intentional independent import of the same file: a NEW key imports it again.
 const independent=intent().begin();assert.notEqual(independent.key,check.key);
 assert.equal((await send(imports,'imports',{...importPayload(),idempotencyKey:independent.key})).status,201);
 assert.equal(count(sqlite,'import_batches'),2);
});

test('fluxo da interface: clique duplo e timeout na criação de despesa nunca criam um segundo gasto',async()=>{
 entry.resetEntryIntents();const {finance,sqlite}=setup(),store=memoryStore(),intent=()=>entry.entryIntent('1',viewer,'expense',store);
 const a=intent().begin(),b=intent().begin();assert.equal(a.key,b.key,'dois cliques na mesma intenção usam a mesma chave');
 const results=await Promise.all([a,b].map(attempt=>entry.sendEntry(()=>finance.POST(fixtureReq('finance',{...expense,idempotencyKey:attempt.key})))));
 assert.deepEqual(results.map(r=>r.kind).sort(),['created','replayed']);
 results.forEach((r,i)=>intent().settle([a,b][i].key,r,[a,b][i].wasUncertain));
 const c=intent().begin();assert.notEqual(c.key,a.key);
 const timeout=await entry.sendEntry(lost(()=>finance.POST(fixtureReq('finance',{...expense,description:'Café',idempotencyKey:c.key}))));
 intent().settle(c.key,timeout,c.wasUncertain);
 const resend=intent().begin();assert.equal(resend.key,c.key);
 assert.equal((await entry.sendEntry(()=>finance.POST(fixtureReq('finance',{...expense,description:'Café',idempotencyKey:resend.key})))).kind,'replayed');
 assert.equal(count(sqlite,'expenses',"household_id=1 AND description='Padaria'"),1);assert.equal(count(sqlite,'expenses',"household_id=1 AND description='Café'"),1);
});

test('fluxo da interface: compra parcelada enviada antes de recarregar a página não duplica as parcelas',async()=>{
 entry.resetEntryIntents();const {finance,sqlite}=setup(),store=memoryStore();
 const before=entry.entryIntent('1',viewer,'expense',store).begin();
 await entry.sendEntry(lost(()=>finance.POST(fixtureReq('finance',{...installments,idempotencyKey:before.key}))));
 entry.resetEntryIntents(); // reload: only the tab storage remains (key and timestamps, no content)
 const reloaded=entry.entryIntent('1',viewer,'expense',store);assert.equal(reloaded.recovered(),true);
 const again=reloaded.begin();assert.equal(again.key,before.key);
 const outcome=await entry.sendEntry(()=>finance.POST(fixtureReq('finance',{...installments,idempotencyKey:again.key})));
 assert.equal(outcome.kind,'replayed');assert.equal(outcome.body.expenses.length,3);reloaded.settle(again.key,outcome,again.wasUncertain);
 assert.equal(count(sqlite,'expenses',"household_id=1 AND description LIKE 'Geladeira%'"),3,'3 parcelas continuam 3');
 const edited=entry.entryIntent('1',viewer,'expense',store).begin();
 assert.notEqual(edited.key,before.key,'após a repetição reconhecida, um novo lançamento tem outra chave');
});

test('contrato legado: clientes antigos sem chave mantêm o comportamento anterior (sem proteção contra duplicidade)',async()=>{
 const {finance,sqlite}=setup();
 assert.equal((await send(finance,'finance',expense)).status,201);assert.equal((await send(finance,'finance',expense)).status,201);
 assert.equal(count(sqlite,'expenses',"household_id=1 AND description='Padaria'"),2,'só a chave de idempotência garante a não duplicação');
});

test('linha de base (sem chave): cada commit válido grava exatamente um lote com suas linhas, de forma atômica',async()=>{
 const {imports,sqlite}=setup();
 const r=await send(imports,'imports',importPayload());assert.equal(r.status,201);assert.equal(r.body.replayed,undefined,'contrato antigo sem campos novos');
 assert.equal(count(sqlite,'import_batches'),1);assert.equal(count(sqlite,'expenses','import_batch_id IS NOT NULL'),2);
 assert.equal(sqlite.prepare('SELECT total_cents t FROM import_batches').get().t,12345+6789);
 assert.equal(count(sqlite,'request_idempotency'),0,'requisições sem chave não gravam registros de idempotência');
});
