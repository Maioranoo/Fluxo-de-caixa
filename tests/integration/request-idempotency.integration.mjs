// Real D1 (Miniflare/workerd), disposable in-memory databases only. Exercises the REAL finance and import routes
// over D1 batches to prove idempotency, atomicity and concurrency of migration 0012. Never touches the review D1.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {drizzle} from 'drizzle-orm/d1';
import * as schema from '../../db/schema.ts';
import {initializeLocalBackupSchema} from '../../scripts/lib/backup-local-schema.mjs';
import * as security from '../../app/lib/server/http-security.ts';
import * as validation from '../../app/lib/validation.ts';
import {resolveTrustedIdentity} from '../../app/lib/server/trusted-identity.ts';
import * as appearance from '../../app/lib/category-appearance.ts';
import * as affectedMonths from '../../app/lib/budget-affected-months.ts';
import * as fingerprint from '../../app/lib/imports/fingerprint.ts';
import * as importValidation from '../../app/lib/imports/validation.ts';
import * as deletion from '../../app/lib/server/expense-deletion.ts';
import * as totals from '../../app/lib/server/import-batch-totals.ts';
import * as batching from '../../app/lib/server/d1-insert-batching.ts';
import * as saoPauloCalendar from '../../app/lib/server/sao-paulo-calendar.ts';
import * as requestIdempotency from '../../app/lib/server/request-idempotency.ts';
import {readBudgets} from '../../app/lib/server/budgets.ts';
import {registerBudgetAlerts} from '../../app/lib/server/budget-alerts.ts';
import {backupHash,createBackup,restoreIntoEmptyLocalDatabase,validateBackup} from '../../app/lib/server/backup.ts';

const require=createRequire(import.meta.url);
function load(path,bindings){const output=ts.transpileModule(readFileSync(new URL('../../'+path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const mod={exports:{}};new Function('require','module','exports',output)(name=>name in bindings?bindings[name]:require(name),mod,mod.exports);return mod.exports;}
const observability={observabilityForRequest:()=>({logger:{info(){},error(){},warn(){},debug(){}},config:{databaseBaselineLogging:false,slowDatabaseQueryMs:Infinity}})};
const measure={markErrorObserved(){},measureOperation:(_l,_o,operation)=>operation()};

let mf;const dbs={};
// Wraps a D1 binding; when `fail` is set, a statement that raises is appended to the NEXT write batch
// (after all inserts), simulating a failure in the middle of the transaction.
function faulty(binding){const state={fail:false};return {state,binding:{prepare:sql=>binding.prepare(sql),exec:sql=>binding.exec(sql),dump:()=>binding.dump(),batch:list=>{if(!state.fail)return binding.batch(list);state.fail=false;return binding.batch([...list,binding.prepare("SELECT json('falha simulada no meio do lote')")]);}}};}
function routes(binding){
 const orm=drizzle(binding,{schema});
 const tenancy=load('db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test'}},'.':{getDb:()=>orm},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':security,'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>({debug(){},warn(){},info(){},error(){}})},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const finance=load('app/api/finance/route.ts',{'../../lib/server/sao-paulo-calendar.ts':saoPauloCalendar,'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/validation':validation,'../security':security,'../../lib/category-appearance.ts':appearance,'../../lib/budget-affected-months.ts':affectedMonths,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/server/expense-deletion.ts':deletion,'../../lib/server/import-batch-totals.ts':totals,'../../lib/server/d1-insert-batching.ts':batching,'../../lib/server/finance-data.ts':{},'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 const imports=load('app/api/imports/route.ts',{'../../lib/server/request-idempotency.ts':requestIdempotency,'../../../db':{getDb:()=>orm,getD1:()=>binding},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../../lib/budget-affected-months.ts':affectedMonths,'../security':security,'../../lib/imports/fingerprint.ts':fingerprint,'../../lib/imports/validation.ts':importValidation,'../../lib/validation.ts':validation,'../../lib/server/observability/measure.ts':measure,'../../lib/server/observability/runtime.ts':observability});
 return {finance,imports};
}
const SEED=[
 "INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',1)",
 "INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'member@example.test','Ana'),(2,2,'ipe@example.test','Carla')",
 "INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Moradia','expense'),(110,1,'Salário','income'),(201,2,'Moradia','expense'),(210,2,'Salário','income')",
 "INSERT INTO payment_methods(household_id,key,name,is_card) VALUES(1,'pix','Pix',0),(1,'card','Cartão',1),(2,'pix','Pix',0),(2,'card','Cartão',1)",
 "INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(1,1,'2026-11',101,100000)",
];
before(async()=>{
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'idempotency-local-only',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-09-01',
  d1Databases:{DB:randomUUID(),OLD:randomUUID(),T12:randomUUID(),T12B:randomUUID(),T11:randomUUID()},outboundService:()=>new Response(null,{status:403})}]}));
 for(const name of ['DB','OLD','T12','T12B','T11'])dbs[name]=await mf.getD1Database(name,'idempotency-local-only');
 for(const name of ['DB','T12','T12B'])await initializeLocalBackupSchema(dbs[name]);
 for(const name of ['OLD','T11'])await initializeLocalBackupSchema(dbs[name],11);
 for(const name of ['DB','OLD'])await dbs[name].batch(SEED.map(s=>dbs[name].prepare(s)));
});
after(async()=>{if(mf)await mf.dispose();});

const wrapped=()=>{const f=faulty(dbs.DB);return {...routes(f.binding),fault:f.state};};
const req=(path,body,email='member@example.test',family='1')=>new Request(`https://fixture.example.test/api/${path}`,{method:'POST',headers:{'oai-authenticated-user-email':email,'x-household-id':family,'content-type':'application/json'},body:JSON.stringify(body)});
const call=async(route,path,body,email,family)=>{const r=await route.POST(req(path,body,email,family));return {status:r.status,body:await r.json()};};
const n=async(sql,...v)=>Number(Object.values(await dbs.DB.prepare(sql).bind(...v).first())[0]);
const expense=(key,extra={})=>({type:'expense',amount:'45,90',description:'Padaria',categoryId:101,paymentMethod:'pix',person:'Ana',occurredAt:'2026-11-20',installments:1,idempotencyKey:key,...extra});
const income=(key,extra={})=>({type:'income',amount:'1.500,00',description:'Salário',categoryId:110,person:'Ana',occurredAt:'2026-11-05',idempotencyKey:key,...extra});
const importBody=(key,extra={})=>({fileName:'extrato.csv',fileHash:'b'.repeat(64),sourceType:'csv',mode:'full',referenceMonth:'2026-11',idempotencyKey:key,
 rows:[{clientId:'l1',selected:true,amountCents:12345,description:'Mercado',occurredAt:'2026-11-03',categoryId:101,paymentMethod:'pix',person:'Ana'},{clientId:'l2',selected:true,amountCents:6789,description:'Farmácia',occurredAt:'2026-11-04',newCategoryName:'Saúde importada',paymentMethod:'pix',person:'Ana'}],...extra});
const statuses=results=>results.map(r=>r.status).sort();
const withoutKey=body=>{const copy={...body};delete copy.idempotencyKey;return copy;};

test('D1: mesma requisição duas vezes e timeout com operação confirmada devolvem o resultado original (despesa, receita, parcelas, importação)',async()=>{
 const {finance,imports}=wrapped();
 for(const [route,path,body,table] of [[finance,'finance',expense('seq-despesa-000001'),'expenses'],[finance,'finance',income('seq-receita-000001'),'incomes'],[finance,'finance',expense('seq-parcela-000001',{paymentMethod:'card',amount:'600,00',description:'Sofá',installments:6}),'expenses'],[imports,'imports',importBody('seq-import-0000001'),'import_batches']]){
  const before=await n(`SELECT count(*) FROM ${table}`);
  const first=await call(route,path,body);assert.equal(first.status,201,JSON.stringify(first.body));
  const afterFirst=await n(`SELECT count(*) FROM ${table}`);
  // Timeout: the client never saw `first`; it resends the same key and content.
  const retry=await call(route,path,body);assert.equal(retry.status,200);assert.equal(retry.body.replayed,true);
  assert.equal(await n(`SELECT count(*) FROM ${table}`),afterFirst,`${path}: nada novo gravado`);assert.ok(afterFirst>before);
  const a=first.body,b=retry.body;
  assert.deepEqual(b.expenses?.map(e=>e.id)??b.income?.id??b.batch?.id,a.expenses?.map(e=>e.id)??a.income?.id??a.batch?.id,'mesmas referências');
 }
 assert.equal(await n("SELECT count(*) FROM expenses WHERE description LIKE 'Sofá%'"),6);
 assert.equal(await n("SELECT sum(amount_cents) FROM expenses WHERE description LIKE 'Sofá%'"),60000);
});

test('D1: requisições simultâneas com a mesma chave gravam exatamente uma vez (10 por operação)',async()=>{
 const {finance,imports}=wrapped(),start={e:await n('SELECT count(*) FROM expenses'),i:await n('SELECT count(*) FROM incomes'),b:await n('SELECT count(*) FROM import_batches'),c:await n('SELECT count(*) FROM categories'),k:await n('SELECT count(*) FROM request_idempotency')};
 const burst=(route,path,body)=>Promise.all(Array.from({length:10},()=>call(route,path,body)));
 const results={
  expense:await burst(finance,'finance',expense('paralelo-despesa-0001',{amount:'10,00'})),
  income:await burst(finance,'finance',income('paralelo-receita-0001',{amount:'20,00'})),
  installments:await burst(finance,'finance',expense('paralelo-parcela-0001',{paymentMethod:'card',amount:'1.200,00',description:'Notebook',installments:12})),
  import:await burst(imports,'imports',importBody('paralelo-import-00001',{fileHash:'c'.repeat(64),rows:[{clientId:'p1',selected:true,amountCents:1000,description:'Paralelo',occurredAt:'2026-11-05',newCategoryName:'Categoria concorrente',paymentMethod:'pix',person:'Ana'}]})),
 };
 for(const [name,list] of Object.entries(results)){
  assert.deepEqual(statuses(list),[200,200,200,200,200,200,200,200,200,201],`${name}: ${JSON.stringify(list.filter(r=>r.status>=300).map(r=>r.body))}`);
  assert.ok(list.filter(r=>r.status===200).every(r=>r.body.replayed===true));
 }
 const ids=results.installments.map(r=>JSON.stringify(r.body.expenses.map(e=>e.id)));assert.equal(new Set(ids).size,1,'todas as respostas apontam as mesmas 12 parcelas');
 assert.equal(await n('SELECT count(*) FROM expenses')-start.e,1+12+1);
 assert.equal(await n('SELECT count(*) FROM incomes')-start.i,1);
 assert.equal(await n('SELECT count(*) FROM import_batches')-start.b,1);
 assert.equal(await n('SELECT count(*) FROM categories')-start.c,1,'categoria nova criada uma única vez');
 assert.equal(await n('SELECT count(*) FROM request_idempotency')-start.k,4);
 assert.equal(await n("SELECT sum(amount_cents) FROM expenses WHERE description LIKE 'Notebook%'"),120000);
});

test('D1: mesma chave com conteúdo diferente → 409 sem gravar, inclusive em paralelo com a original',async()=>{
 const {finance,imports}=wrapped(),before=await n('SELECT count(*) FROM expenses');
 const race=await Promise.all([call(finance,'finance',expense('divergente-000000001',{amount:'30,00'})),call(finance,'finance',expense('divergente-000000001',{amount:'31,00'}))]);
 assert.deepEqual(statuses(race),[201,409]);
 assert.equal(await n('SELECT count(*) FROM expenses')-before,1);
 assert.equal((await call(finance,'finance',income('divergente-000000001',{amount:'30,00'}))).status,409,'chave de despesa reutilizada em receita');
 assert.equal((await call(imports,'imports',importBody('divergente-000000001'))).status,409);
 const batches=await n('SELECT count(*) FROM import_batches');
 assert.equal((await call(imports,'imports',importBody('import-divergente-01'))).status,201);
 assert.equal((await call(imports,'imports',importBody('import-divergente-01',{referenceMonth:'2026-12'}))).status,409,'mesma chave, competência diferente');
 assert.equal(await n('SELECT count(*) FROM import_batches')-batches,1);
});

test('D1: falha no meio da importação não grava lote, despesas, categorias nem a chave; o reenvio conclui uma vez',async()=>{
 const {imports,fault}=wrapped(),body=importBody('falha-import-000001',{fileHash:'d'.repeat(64),rows:[{clientId:'f1',selected:true,amountCents:500,description:'Falha A',occurredAt:'2026-11-06',newCategoryName:'Categoria da falha',paymentMethod:'pix',person:'Ana'},{clientId:'f2',selected:true,amountCents:700,description:'Falha B',occurredAt:'2026-11-07',categoryId:101,paymentMethod:'pix',person:'Ana',learnCategory:true}]});
 const snapshot=async()=>({b:await n('SELECT count(*) FROM import_batches'),e:await n('SELECT count(*) FROM expenses'),c:await n('SELECT count(*) FROM categories'),r:await n('SELECT count(*) FROM category_rules'),k:await n('SELECT count(*) FROM request_idempotency')});
 const before=await snapshot();fault.fail=true;
 const failed=await call(imports,'imports',body);assert.equal(failed.status,500);
 assert.deepEqual(await snapshot(),before,'nada parcial: lote, linhas, categoria nova, regra aprendida e chave revertidos');
 const retry=await call(imports,'imports',body);assert.equal(retry.status,201);assert.equal(retry.body.replayed,false);
 const again=await call(imports,'imports',body);assert.equal(again.status,200);
 const after=await snapshot();assert.equal(after.b-before.b,1);assert.equal(after.e-before.e,2);assert.equal(after.c-before.c,1);assert.equal(after.k-before.k,1);
});

test('D1: falha no meio de uma compra parcelada não deixa metade das parcelas; o reenvio grava todas uma vez',async()=>{
 const {finance,fault}=wrapped(),body=expense('falha-parcela-00001',{paymentMethod:'card',amount:'2.400,00',description:'Televisão',installments:24});
 fault.fail=true;
 assert.equal((await call(finance,'finance',body)).status,500);
 assert.equal(await n("SELECT count(*) FROM expenses WHERE description LIKE 'Televisão%'"),0,'nenhuma das 24 parcelas (3 lotes de inserção) foi gravada');
 assert.equal(await n("SELECT count(*) FROM request_idempotency WHERE idempotency_key='falha-parcela-00001'"),0,'a chave também não');
 assert.equal((await call(finance,'finance',body)).status,201);
 assert.equal((await call(finance,'finance',body)).status,200);
 assert.equal(await n("SELECT count(*) FROM expenses WHERE description LIKE 'Televisão%'"),24);
 assert.equal(await n("SELECT sum(amount_cents) FROM expenses WHERE description LIKE 'Televisão%'"),240000);
});

test('D1: o mesmo arquivo pode ser importado de novo em operações distintas (chaves diferentes ou sem chave)',async()=>{
 const {imports}=wrapped(),before=await n("SELECT count(*) FROM import_batches WHERE file_hash=?",'e'.repeat(64));
 for(const key of ['mesmo-arquivo-00001','mesmo-arquivo-00002'])assert.equal((await call(imports,'imports',importBody(key,{fileHash:'e'.repeat(64)}))).status,201);
 const legacy=withoutKey(importBody('x',{fileHash:'e'.repeat(64)}));
 assert.equal((await call(imports,'imports',legacy)).status,201,'cliente antigo sem chave');
 assert.equal(await n("SELECT count(*) FROM import_batches WHERE file_hash=?",'e'.repeat(64))-before,3);
});

test('D1: recuperação de importação pendente — verificação sem linhas nunca grava; mesmo arquivo reconhecido mesmo com outra revisão; outro arquivo é conflito',async()=>{
 const {imports}=wrapped(),file='a1'.repeat(32),key='importacao-recupera-0001',probe=(extra={})=>({...importBody(key,{fileHash:file}),rows:[],...extra});
 const snapshot=async()=>({batches:await n('SELECT count(*) FROM import_batches'),expenses:await n('SELECT count(*) FROM expenses'),categories:await n('SELECT count(*) FROM categories'),keys:await n('SELECT count(*) FROM request_idempotency')});
 const empty=await snapshot();
 const early=await call(imports,'imports',probe());
 assert.equal(early.status,400,'chave ainda desconhecida: recusada na validação');assert.deepEqual(await snapshot(),empty,'verificação sem linhas não grava nada, nem a chave');
 assert.equal((await call(imports,'imports',importBody(key,{fileHash:file}))).status,201);
 const committed=await snapshot();
 const recovered=await call(imports,'imports',probe());
 assert.equal(recovered.status,200);assert.equal(recovered.body.replayed,true);assert.ok(recovered.body.batch.id>0);
 const rereviewed=importBody(key,{fileHash:file,rows:importBody(key).rows.map((row,i)=>({...row,selected:i===0,warnings:['possible_duplicate'],newCategoryName:null,categoryId:101}))});
 assert.equal((await call(imports,'imports',rereviewed)).body.replayed,true,'nova prévia do mesmo arquivo (duplicidades desmarcadas, categoria aprendida)');
 for(const extra of [{fileHash:'a2'.repeat(32)},{referenceMonth:'2026-12'}]){const r=await call(imports,'imports',probe(extra));assert.equal(r.status,409);assert.equal(r.body.code,'idempotency_conflict');}
 assert.deepEqual(await snapshot(),committed,'nenhum lote, despesa, categoria ou chave a mais');
});

test('D1: seleção diferente com a mesma chave nunca é aplicada nem duplicada; a resposta descreve só o lote realmente gravado',async()=>{
 const {imports}=wrapped();
 const ten=(file,key,selected=10,extra={})=>importBody(key,{fileHash:file,mode:'minimal',rows:Array.from({length:10},(_,i)=>({clientId:`linha-${i+1}`,selected:i<selected,amountCents:1000*(i+1),description:`Linha ${i+1}`,...extra}))});
 const batchOf=async id=>({items:await n('SELECT count(*) FROM expenses WHERE import_batch_id=?',id),cents:await n('SELECT coalesce(sum(amount_cents),0) FROM expenses WHERE import_batch_id=?',id)});
 const batchesOf=file=>n('SELECT count(*) FROM import_batches WHERE file_hash=?',file);
 // 1-2. Ten rows recorded (answer lost); same file and month reopened with only five selected → the ORIGINAL ten.
 const f1='c1'.repeat(32),k1='importacao-dez-linhas-001';
 const original=await call(imports,'imports',ten(f1,k1));assert.equal(original.status,201);
 const five=await call(imports,'imports',ten(f1,k1,5));
 assert.equal(five.status,200);assert.equal(five.body.replayed,true);assert.equal(five.body.batch.id,original.body.batch.id);
 assert.equal(five.body.batch.itemCount,10,'resumo do lote original, não da seleção atual');assert.equal(five.body.batch.totalCents,55000);
 assert.deepEqual(await batchOf(original.body.batch.id),{items:10,cents:55000});assert.equal(await batchesOf(f1),1);
 // 5. The new preview flags every row as a possible duplicate and unselects them: the recovery check still answers.
 const recovered=await call(imports,'imports',{...ten(f1,k1,0,{warnings:['possible_duplicate']}),rows:[]});
 assert.equal(recovered.body.replayed,true);assert.equal(recovered.body.batch.itemCount,10);assert.equal(await batchesOf(f1),1);
 // 3. Original (10) still in transit while the new review (5, other categories) is confirmed with the same key:
 //    exactly one is recorded; the other answer names the WINNER's batch, never its own content.
 for(let round=0;round<3;round++){
  const f3=`d${round}`.repeat(32),k3=`importacao-transito-00${round}`;
  const race=await Promise.all([call(imports,'imports',ten(f3,k3)),call(imports,'imports',ten(f3,k3,5,{newCategoryName:'Categoria da nova revisão'}))]);
  assert.deepEqual(statuses(race),[200,201]);assert.equal(await batchesOf(f3),1);
  const winner=race.find(r=>r.status===201),loser=race.find(r=>r.status===200);
  assert.equal(loser.body.batch.id,winner.body.batch.id);assert.equal(loser.body.batch.itemCount,winner.body.batch.itemCount,'a resposta perdedora descreve o lote vencedor');
  assert.deepEqual(await batchOf(winner.body.batch.id),{items:winner.body.batch.itemCount,cents:winner.body.batch.totalCents});
 }
 // 4. Original never received: the new review is the only write and its own content is recorded.
 const f4='e4'.repeat(32),k4='importacao-nunca-chegou1';
 assert.equal((await call(imports,'imports',{...ten(f4,k4),rows:[]})).status,400,'verificação: ainda não registrada');
 const only=await call(imports,'imports',ten(f4,k4,5));assert.equal(only.status,201);assert.equal(only.body.batch.itemCount,5);
 assert.deepEqual(await batchOf(only.body.batch.id),{items:5,cents:15000});
 assert.equal((await call(imports,'imports',ten(f4,k4))).body.batch.itemCount,5,'a original atrasada recebe o lote de 5, nada é gravado');assert.equal(await batchesOf(f4),1);
 // 6. After the pending import is resolved, a NEW key imports the same file with another selection on purpose.
 const again=await call(imports,'imports',ten(f1,'importacao-intencional-01',5));
 assert.equal(again.status,201);assert.equal(again.body.batch.itemCount,5);assert.equal(await batchesOf(f1),2);
 assert.deepEqual(await batchOf(original.body.batch.id),{items:10,cents:55000},'o lote original continua intacto');
});

test('D1: isolamento entre famílias — a mesma chave em Aurora e Ipê gera operações independentes e nada vaza',async()=>{
 const {finance}=wrapped(),key='familias-chave-00001';
 const aurora=await call(finance,'finance',expense(key,{amount:'11,00'}));assert.equal(aurora.status,201);
 const ipe=await call(finance,'finance',expense(key,{amount:'11,00',categoryId:201,person:'Carla'}),'ipe@example.test','2');
 assert.equal(ipe.status,201,'Ipê não recebe o resultado da Aurora');assert.notEqual(ipe.body.expenses[0].id,aurora.body.expenses[0].id);
 assert.equal(ipe.body.expenses[0].householdId,2);
 const probe=await call(finance,'finance',expense(key,{amount:'99,00',categoryId:201,person:'Carla'}),'ipe@example.test','2');
 assert.equal(probe.status,409,'conflito só dentro da própria família');
 assert.equal((await call(finance,'finance',expense(key,{amount:'11,00'}),'ipe@example.test','1')).status,403,'Ipê não usa a Aurora');
 assert.equal(await n('SELECT count(*) FROM request_idempotency WHERE idempotency_key=?',key),2);
});

test('D1: lançamento ou lote excluído depois não é recriado por um reenvio tardio',async()=>{
 const {finance,imports}=wrapped();
 const created=await call(finance,'finance',expense('excluido-despesa-001',{amount:'12,00'}));
 await dbs.DB.prepare('DELETE FROM expenses WHERE id=?').bind(created.body.expenses[0].id).run();
 assert.equal(await n("SELECT count(*) FROM request_idempotency WHERE idempotency_key='excluido-despesa-001' AND expense_id IS NULL"),1,'ON DELETE SET NULL preserva a chave');
 const late=await call(finance,'finance',expense('excluido-despesa-001',{amount:'12,00'}));
 assert.equal(late.status,200);assert.deepEqual(late.body.expenses,[]);
 assert.equal(await n("SELECT count(*) FROM expenses WHERE amount_cents=1200 AND household_id=1"),0);
 const batch=await call(imports,'imports',importBody('excluido-import-0001',{fileHash:'f'.repeat(64)}));
 const remove=await imports.DELETE(new Request(`https://fixture.example.test/api/imports?id=${batch.body.batch.id}`,{method:'DELETE',headers:{'oai-authenticated-user-email':'member@example.test','x-household-id':'1'}}));
 assert.equal(remove.status,200);
 const lateImport=await call(imports,'imports',importBody('excluido-import-0001',{fileHash:'f'.repeat(64)}));
 assert.equal(lateImport.status,200);assert.equal(lateImport.body.batch,null);
 assert.equal(await n("SELECT count(*) FROM import_batches WHERE file_hash=?",'f'.repeat(64)),0);
});

test('D1: valores, metas e alertas contam cada operação uma única vez',async()=>{
 const {finance}=wrapped(),before=(await readBudgets(dbs.DB,1,'2026-11')).budgets[0].consumedCents;
 const body=expense('meta-consumo-000001',{amount:'850,00'});
 const results=await Promise.all(Array.from({length:5},()=>call(finance,'finance',body)));
 assert.deepEqual(statuses(results),[200,200,200,200,201]);
 const after=(await readBudgets(dbs.DB,1,'2026-11')).budgets[0];
 assert.equal(after.consumedCents-before,85000,'consumo da meta soma o gasto uma vez');
 const direct=await n("SELECT COALESCE(sum(amount_cents),0) FROM expenses WHERE household_id=1 AND category_id=101 AND (reference_month='2026-11' OR (reference_month IS NULL AND occurred_at BETWEEN '2026-11-01' AND '2026-11-30'))");
 assert.equal(after.consumedCents,direct,'meta igual à soma real dos lançamentos');
 const alerts=await registerBudgetAlerts(dbs.DB,1,'2026-11');assert.ok(Array.isArray(alerts.alerts));
 const receipts=await n('SELECT count(*) FROM budget_alert_receipts WHERE budget_id=1');assert.ok(receipts>=1&&receipts<=3,'no máximo um recibo por patamar (80, 90, 100)');
 assert.deepEqual((await registerBudgetAlerts(dbs.DB,1,'2026-11')).alerts,[],'alertas não se repetem');
 assert.equal(await n('SELECT count(*) FROM budget_alert_receipts WHERE budget_id=1'),receipts);
});

test('D1: banco no schema 11 (sem 0012) — clientes atuais seguem funcionando e requisições com chave falham fechadas',async()=>{
 const {finance,imports}=routes(dbs.OLD),count=async t=>Number((await dbs.OLD.prepare(`SELECT count(*) n FROM ${t}`).first()).n);
 const legacyExpense=withoutKey(expense('x')),legacyImport=withoutKey(importBody('x'));
 assert.equal((await call(finance,'finance',legacyExpense)).status,201);
 assert.equal((await call(imports,'imports',legacyImport)).status,201);
 const before={e:await count('expenses'),b:await count('import_batches'),i:await count('incomes')};
 for(const [route,path,body] of [[finance,'finance',expense('schema11-despesa-001')],[finance,'finance',income('schema11-receita-001')],[imports,'imports',importBody('schema11-import-0001')]]){
  const r=await call(route,path,body);assert.equal(r.status,503,JSON.stringify(r.body));
 }
 assert.deepEqual({e:await count('expenses'),b:await count('import_batches'),i:await count('incomes')},before);
});

test('D1: backup 12 inclui as chaves e restaura exatamente; backup 11 restaura no 12; backup 12 não entra num destino 11',async()=>{
 const backup=await createBackup(dbs.DB);
 assert.equal(backup.schemaVersion,12);assert.equal(backup.counts.request_idempotency,await n('SELECT count(*) FROM request_idempotency'));assert.ok(backup.counts.request_idempotency>0);
 const text=JSON.stringify(backup);
 assert.equal((await restoreIntoEmptyLocalDatabase(dbs.T12,text)).verified,true);
 const restored=await createBackup(dbs.T12);assert.deepEqual(restored.snapshot.rows,backup.snapshot.rows);assert.deepEqual(restored.snapshot.sequences,backup.snapshot.sequences);
 const old=await createBackup(dbs.OLD);assert.equal(old.schemaVersion,11);assert.ok(!('request_idempotency' in old.counts));
 assert.equal((await restoreIntoEmptyLocalDatabase(dbs.T12B,JSON.stringify(old))).verified,true);
 const upgraded=await createBackup(dbs.T12B);assert.equal(upgraded.schemaVersion,12);assert.deepEqual(upgraded.snapshot.rows.request_idempotency,[]);assert.deepEqual(upgraded.snapshot.rows.expenses,old.snapshot.rows.expenses);
 await assert.rejects(restoreIntoEmptyLocalDatabase(dbs.T11,text),/mais novo/);
 assert.equal(Number((await dbs.T11.prepare('SELECT count(*) n FROM expenses').first()).n),0,'destino 11 intacto');
 // Hashes recomputed over an invalid row are still refused by the semantic validation.
 const tampered=structuredClone(backup),rows=tampered.snapshot.rows.request_idempotency;rows.push([...rows[0]]);rows[rows.length-1][0]='999999';
 tampered.counts.request_idempotency=rows.length;tampered.tableHashes.request_idempotency=await backupHash(rows);
 delete tampered.integrity;tampered.integrity=await backupHash({...tampered});
 await assert.rejects(validateBackup(JSON.stringify(tampered)),/duplicada/);
});
