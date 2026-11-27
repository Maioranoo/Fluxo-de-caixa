import test from 'node:test';

test('categorias persistidas na versão 71: criar, editar, preservar aparência e isolar famílias',async()=>{
 const {sqlite,finance,req}=fixture();
 try {
  sqlite.exec("UPDATE categories SET icon='dining',color='plum' WHERE id=101");
  const write=(method,body,family='1',email='member@example.test')=>finance[method](req(method,'finance',{body,family,email}));
  const patch={type:'category',id:101,name:'Casa editada',kind:'expense'};
  const preserved=await write('PATCH',patch);assert.equal(preserved.status,200);
  assert.deepEqual((await preserved.json()).category.iconKey,'dining');
  assert.deepEqual({...sqlite.prepare('SELECT icon,color FROM categories WHERE id=101').get()},{icon:'dining',color:'plum'});
  const created=await write('POST',{type:'category',name:'Compatível',kind:'expense',iconKey:'book',colorKey:'blue',householdId:2});assert.equal(created.status,201);
  const category=(await created.json()).category;assert.equal(category.iconKey,'book');assert.equal(category.colorKey,'blue');
  assert.equal(sqlite.prepare('SELECT household_id FROM categories WHERE id=?').get(category.id).household_id,1);
  assert.equal((await write('PATCH',{...patch,iconKey:'food',colorKey:'red'})).status,200);
  assert.deepEqual({...sqlite.prepare('SELECT icon,color FROM categories WHERE id=101').get()},{icon:'food',color:'red'});
  assert.equal((await write('PATCH',{...patch,iconKey:'home'},'2','ipe@example.test')).status,404);
  assert.equal((await write('PATCH',{...patch,colorKey:'url(evil)'})).status,400);
  assert.equal(sqlite.prepare('SELECT color FROM categories WHERE id=101').get().color,'red');
  assert.equal(sqlite.prepare('SELECT icon FROM categories WHERE id=201').get().icon,null);
 } finally {sqlite.close();}
});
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

// Aurora (1) and Ipê (2) both start with income enabled, so each can own settlement-linked incomes.
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 sqlite.exec(`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',1);
  INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'admin@example.test','Admin'),(2,1,'member@example.test','Member'),(3,2,'ipe@example.test','Ipê');
  INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(110,1,'Salário','income'),(201,2,'Casa','expense'),(210,2,'Salário','income');
  INSERT INTO payment_methods(household_id,key,name) VALUES(1,'pix','Pix'),(2,'pix','Pix');
  INSERT INTO commitments(id,household_id,kind,description,amount_cents,due_date,category_id) VALUES(1,1,'payable','Aluguel',10000,'2026-11-10',101),(2,1,'receivable','Freela',5000,'2026-11-10',110),(3,2,'payable','Luz Ipê',3000,'2026-11-10',201),(4,2,'receivable','Venda Ipê',3000,'2026-11-10',210);
  INSERT INTO incomes(id,household_id,amount_cents,description,category_id,person,occurred_at) VALUES(60,1,5000,'Manual Aurora',110,'Member','2026-11-01'),(70,2,7000,'Manual Ipê',210,'Ipê','2026-11-01');`);
 const run=(sql,params,method)=>{const stmt=sqlite.prepare(sql);stmt.setReturnArrays(true);return {rows:method==='get'?stmt.get(...params):method==='run'?(stmt.run(...params),[]):stmt.all(...params)};};
 const orm=drizzle(async(sql,params,method)=>run(sql,params,method),async queries=>{sqlite.exec('BEGIN');try{const out=queries.map(q=>run(q.sql,q.params,q.method));sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}},{schema});
 const statement=sql=>{let values=[];const s={bind(...v){values=v;return s;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},execute(){return {results:sqlite.prepare(sql).all(...values)};}};return s;};
 const d1={prepare:statement,async batch(list){sqlite.exec('BEGIN');try{const out=list.map(s=>s.execute());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const tenancy=load('db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test'}},'.':{getDb:()=>orm},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':security,'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>({debug(){},warn(){}})},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const api=load('app/api/commitments/settlements/route.ts',{'../../../lib/server/observability/runtime.ts':routeObservability,'../../../lib/server/observability/route-outcome.ts':routeOutcome,'../../../../db':{getD1:()=>d1},'../../../../db/tenancy':tenancy,'../../security':security,'../../../lib/server/commitment-settlements.ts':settlements});
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const req=(method,path,{query='',body,email='member@example.test',family='1'}={})=>new Request(`https://fixture.example.test/api/${path}?${query}`,{method,headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family,...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const rows=t=>sqlite.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map(r=>({...r}));
 return {sqlite,api,finance,req,rows};
}
const settle=(api,req,email,family,commitmentId,key)=>api.POST(req('POST','commitments/settlements',{email,family,body:{commitmentId,idempotencyKey:key,amountCents:1000,settledOn:TODAY,person:email==='ipe@example.test'?'Ipê':'Member',...(commitmentId%2?{paymentMethod:'pix'}:{})}})).then(r=>r.json());
const incomeEdit=(id,categoryId=110)=>({type:'income',id,amount:'1,00',description:'Alterado',categoryId,person:'Member',occurredAt:TODAY});
const snapshot=rows=>({expenses:rows('expenses'),incomes:rows('incomes'),settlements:rows('commitment_settlements')});
const answer=async response=>{const r=await response;return {status:r.status,body:await r.json()};};

test('receita de outra família: PATCH e DELETE respondem igual a um id inexistente, mesmo vinculada a uma baixa',async()=>{
 const {api,finance,req,rows}=fixture();
 const ipe=await settle(api,req,'ipe@example.test','2',4,'ipe-receita-chave-01');assert.ok(ipe.settlement.incomeId);
 const before=snapshot(rows);
 for(const foreign of [ipe.settlement.incomeId,70]){
  const missing=999999;
  assert.deepEqual(await answer(finance.PATCH(req('PATCH','finance',{body:incomeEdit(foreign)}))),await answer(finance.PATCH(req('PATCH','finance',{body:incomeEdit(missing)}))),`PATCH ${foreign}`);
  assert.deepEqual(await answer(finance.DELETE(req('DELETE','finance',{query:'type=income&id='+foreign}))),await answer(finance.DELETE(req('DELETE','finance',{query:'type=income&id='+missing}))),`DELETE ${foreign}`);
  // Even an invalid body must not reveal whether the foreign id exists.
  assert.deepEqual(await answer(finance.PATCH(req('PATCH','finance',{body:{...incomeEdit(foreign),amount:'x'}}))),await answer(finance.PATCH(req('PATCH','finance',{body:{...incomeEdit(missing),amount:'x'}}))),`PATCH inválido ${foreign}`);
 }
 const r=await answer(finance.DELETE(req('DELETE','finance',{query:'type=income&id='+ipe.settlement.incomeId})));assert.equal(r.status,404);assert.doesNotMatch(r.body.error,/baixa/);
 assert.deepEqual(snapshot(rows),before,'nada de outra família foi alterado');
});

test('despesa de outra família vinculada a baixa: resposta igual a inexistente',async()=>{
 const {api,finance,req,rows}=fixture();
 const ipe=await settle(api,req,'ipe@example.test','2',3,'ipe-despesa-chave-01');assert.ok(ipe.settlement.expenseId);
 const before=snapshot(rows);
 const edit=id=>({type:'expense',id,amount:'1,00',description:'Alterado',categoryId:101,paymentMethod:'pix',person:'Member',occurredAt:TODAY});
 assert.deepEqual(await answer(finance.PATCH(req('PATCH','finance',{body:edit(ipe.settlement.expenseId)}))),await answer(finance.PATCH(req('PATCH','finance',{body:edit(999999)}))));
 assert.deepEqual(await answer(finance.DELETE(req('DELETE','finance',{query:'type=expense&id='+ipe.settlement.expenseId}))),await answer(finance.DELETE(req('DELETE','finance',{query:'type=expense&id=999999'}))));
 assert.deepEqual(snapshot(rows),before);
});

test('família sem entradas não exclui receitas ocultas (403), nem vinculadas; com entradas habilitadas a exclusão normal continua',async()=>{
 const {api,finance,req,rows,sqlite}=fixture();
 const ipe=await settle(api,req,'ipe@example.test','2',4,'ipe-receita-chave-02');
 sqlite.exec('UPDATE households SET allow_income=0 WHERE id=2');
 const before=snapshot(rows);
 for(const id of [70,ipe.settlement.incomeId,999999]){const r=await answer(finance.DELETE(req('DELETE','finance',{email:'ipe@example.test',family:'2',query:'type=income&id='+id})));assert.equal(r.status,403,`id ${id}`);assert.match(r.body.error,/Entradas não estão habilitadas/);}
 assert.equal((await finance.PATCH(req('PATCH','finance',{email:'ipe@example.test',family:'2',body:{...incomeEdit(70,210),person:'Ipê'}}))).status,403);
 assert.deepEqual(snapshot(rows),before);
 sqlite.exec('UPDATE households SET allow_income=1 WHERE id=2');
 assert.equal((await finance.DELETE(req('DELETE','finance',{email:'ipe@example.test',family:'2',query:'type=income&id=70'}))).status,200);
 assert.equal(rows('incomes').some(r=>r.id===70),false);
});

test('bloqueio de lançamentos vinculados continua na própria família (409) e lançamentos livres seguem editáveis',async()=>{
 const {api,finance,req,rows}=fixture();
 const own=await settle(api,req,'member@example.test','1',2,'aurora-receita-chave1');
 for(const response of [finance.PATCH(req('PATCH','finance',{body:incomeEdit(own.settlement.incomeId)})),finance.DELETE(req('DELETE','finance',{query:'type=income&id='+own.settlement.incomeId}))]){const r=await answer(response);assert.equal(r.status,409);assert.match(r.body.error,/baixa de uma conta/);}
 assert.equal((await finance.PATCH(req('PATCH','finance',{body:incomeEdit(60)}))).status,200);
 assert.equal((await finance.DELETE(req('DELETE','finance',{query:'type=income&id=60'}))).status,200);
 assert.equal(rows('incomes').filter(r=>r.household_id===2).length,1,'Ipê intacta');
});

test('membro da Ipê não acessa a Aurora pelo cabeçalho de família',async()=>{
 const {finance,req,rows}=fixture();const before=snapshot(rows);
 for(const response of [finance.PATCH(req('PATCH','finance',{email:'ipe@example.test',family:'1',body:incomeEdit(60)})),finance.DELETE(req('DELETE','finance',{email:'ipe@example.test',family:'1',query:'type=income&id=60'}))])assert.equal((await response).status,403);
 assert.deepEqual(snapshot(rows),before);
});

test('baixas registram resultado técnico (sucesso, repetição, recusa) sem chave, integrante ou e-mail',async()=>{
 const {api,req}=fixture();routeLogs.length=0;
 const body={commitmentId:1,idempotencyKey:'obs-chave-secreta-001',amountCents:1000,settledOn:TODAY,person:'Member',paymentMethod:'pix'};
 assert.equal((await api.POST(req('POST','commitments/settlements',{body}))).status,201);
 assert.equal((await api.POST(req('POST','commitments/settlements',{body}))).status,200);
 assert.equal((await api.POST(req('POST','commitments/settlements',{body:{...body,idempotencyKey:'obs-chave-secreta-002',amountCents:0}}))).status,400);
 assert.deepEqual(routeLogs.map(l=>[l.event,l.fields.operation,l.fields.status,l.fields.outcome]),[
  ['api_operation_completed','settlements.create',201,'success'],['api_operation_completed','settlements.create',200,'replayed'],['api_operation_rejected','settlements.create',400,'rejected']]);
 assert.doesNotMatch(JSON.stringify(routeLogs),/obs-chave|Member|member@|pix|amountCents/);
});
