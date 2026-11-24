// Explicit opt-in local write validation. Never included in npm test.
import assert from 'node:assert/strict';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {guardLocalEnvironment,statePath,workerConfig} from '../../tooling/finora-local/settings.mjs';

guardLocalEnvironment();
const directory=statePath+'/v3/d1/miniflare-D1DatabaseObject';
const files=readdirSync(directory).filter(f=>/^[a-f0-9]{64}\.sqlite$/.test(f));assert.equal(files.length,1);
const sqlite=new DatabaseSync(directory+'/'+files[0],{readOnly:true});
const tables=['households','household_members','categories','payment_methods','expenses','incomes','import_batches','category_rules','import_batch_categories','monthly_budgets','budget_alert_receipts'];
const snapshot=()=>Object.fromEntries(tables.map(t=>[t,sqlite.prepare('SELECT * FROM '+t+' ORDER BY rowid').all().map(r=>({...r}))]));
const before=snapshot(),families=before.households;assert.equal(families.length,2);for(const f of families)assert.match(f.name,/^TESTE — /);assert.equal(before.expenses.length,27);assert.equal(before.monthly_budgets.length,0,'Teste exige ausência de orçamentos prévios, sem substituí-los.');
mkdirSync('outputs/finora-budgets',{recursive:true});const backupPath='outputs/finora-budgets/before-api-'+Date.now()+'.sqlite';await backup(sqlite,backupPath);
const backupDb=new DatabaseSync(backupPath,{readOnly:true});assert.equal(Object.values(backupDb.prepare('PRAGMA integrity_check').get())[0],'ok');assert.deepEqual(backupDb.prepare('PRAGMA foreign_key_check').all(),[]);backupDb.close();
const cleanup=[],budgetIds=[],expenseIds=[],categoryIds=[];let calls=0,checks=0,completed=false;
async function request(family,method,path,body,status=200){
 const response=await fetch('http://127.0.0.1:5174'+path,{method,redirect:'error',headers:{'x-household-id':String(family),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});calls++;
 if(response.status===429){const seconds=Number(response.headers.get('retry-after'));assert.ok(seconds>0&&seconds<=65);console.log('Aguardando janela do limitador local: '+seconds+'s');await delay(seconds*1000+100);return request(family,method,path,body,status);}
 const data=await response.json();assert.equal(response.status,status,JSON.stringify({method,path,status:response.status,data}));checks++;return data;
}
const budgets=async family=>(await request(family,'GET','/api/budgets?month=2026-11')).budgets;
const total=(family,categoryId)=>Number(sqlite.prepare("SELECT CAST(coalesce(sum(amount_cents),0) AS TEXT) n FROM expenses WHERE household_id=? AND coalesce(reference_month,substr(occurred_at,1,7))='2026-11' AND (? IS NULL OR category_id=?)").get(family,categoryId,categoryId).n);
let mf;
try{
 for(const family of families){
  const id=family.id,categories=before.categories.filter(c=>c.household_id===id&&c.kind==='expense'),category=categories[0],second=categories[1];
  const person=before.household_members.find(m=>m.household_id===id).display_name,payment=before.payment_methods.find(p=>p.household_id===id&&!p.is_card).key;
  const create=async body=>{const {budget}=await request(id,'POST','/api/budgets',body,201);budgetIds.push([id,budget.id]);return budget;};
  const general=await create({month:'2026-11',limitCents:100}),specific=await create({month:'2026-11',categoryId:category.id,limitCents:100}),other=await create({month:'2037-02',limitCents:100});void other;
  let rows=await budgets(id);assert.equal(rows.find(b=>b.id===general.id).consumedCents,total(id,null));assert.equal(rows.find(b=>b.id===specific.id).consumedCents,total(id,category.id));
  assert.equal((await request(id,'GET','/api/budgets?month=2037-02')).budgets[0].consumedCents,0);
  await request(id,'POST','/api/budgets',{month:'2026-11',limitCents:100},409);
  const foreign=before.categories.find(c=>c.household_id!==id&&c.kind==='expense');await request(id,'POST','/api/budgets',{month:'2037-03',categoryId:foreign.id,limitCents:100},400);
  await request(id===1?2:1,'PATCH','/api/budgets',{id:general.id,limitCents:999},404);
  await request(id===1?2:1,'DELETE','/api/budgets?id='+general.id,undefined,404);
  await request(id,'PATCH','/api/budgets',{id:general.id,limitCents:500000});
  const expenseBody={type:'expense',amount:'12,34',description:'Teste temporário de orçamento',categoryId:category.id,person,paymentMethod:payment,occurredAt:'2026-11-24',installments:1};
  const result=await request(id,'POST','/api/finance',expenseBody,201),expense=result.expense??result.expenses?.[0];assert.ok(expense?.id);expenseIds.push([id,expense.id]);
  rows=await budgets(id);assert.equal(rows.find(b=>b.id===general.id).consumedCents,total(id,null));assert.equal(rows.find(b=>b.id===specific.id).consumedCents,total(id,category.id));
  await request(id,'PATCH','/api/finance',{...expenseBody,type:'expense',id:expense.id,amount:'23,45',categoryId:second.id});
  rows=await budgets(id);assert.equal(rows.find(b=>b.id===general.id).consumedCents,total(id,null));assert.equal(rows.find(b=>b.id===specific.id).consumedCents,total(id,category.id));
  await request(id,'DELETE','/api/finance?type=expense&id='+expense.id);expenseIds.splice(expenseIds.findIndex(x=>x[1]===expense.id),1);
  assert.equal((await budgets(id)).find(b=>b.id===general.id).consumedCents,total(id,null));
 }
 const {category:temporary}=await request(1,'POST','/api/finance',{type:'category',name:'Teste orçamento '+Date.now(),kind:'expense'},201);categoryIds.push([1,temporary.id]);
 const {budget:linked}=await request(1,'POST','/api/budgets',{month:'2026-11',limitCents:100,categoryId:temporary.id},201);budgetIds.push([1,linked.id]);
 await request(1,'PATCH','/api/finance',{type:'category',id:temporary.id,name:temporary.name,kind:'income'},409);await request(1,'DELETE','/api/finance?type=category&id='+temporary.id,undefined,409);
 // Controlled imported fixture: only this newly created batch is removed afterwards.
 const name=workerConfig.name;mf=new Miniflare(convertV4MiniflareOptions({resourcePersistencePath:statePath+'/v3',workers:[{name,modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-09-01',d1Databases:{DB:workerConfig.d1_databases[0].database_id},outboundService:()=>new Response(null,{status:403})}]}));
 const d1=await mf.getD1Database('DB',name),tag='budget-fixture-'+Date.now();
 const batch=await d1.prepare("INSERT INTO import_batches(household_id,original_filename,file_hash,source_type,mode,reference_month,imported_by_name,item_count,total_cents) VALUES(1,'sintetico.csv',?,'csv','full','2026-11','Teste',1,12345) RETURNING id").bind(tag).first();
 cleanup.push(()=>d1.prepare('DELETE FROM import_batches WHERE id=? AND file_hash=?').bind(batch.id,tag).run());
 await d1.prepare("INSERT INTO expenses(household_id,amount_cents,description,category_id,occurred_at,reference_month,import_batch_id) VALUES(1,12345,'Importado temporário',101,'2026-10-15','2026-11',?)").bind(batch.id).run();
 const rows=await budgets(1);assert.equal(rows.find(b=>b.categoryId===null).consumedCents,total(1,null));assert.equal(rows.find(b=>b.categoryId===101).consumedCents,total(1,101));
 console.log(JSON.stringify({apiChecks:checks,calls,aurora:true,ipe:true,importedReferenceMonth:true,advisoryOnly:true}));
 completed=true;
}finally{
 for(const fn of cleanup.reverse())await fn();
 for(const [family,id]of expenseIds)await request(family,'DELETE','/api/finance?type=expense&id='+id);
 for(const [family,id]of budgetIds.reverse())await request(family,'DELETE','/api/budgets?id='+id);
 for(const [family,id]of categoryIds)await request(family,'DELETE','/api/finance?type=category&id='+id);
 if(mf)await mf.dispose();
 assert.deepEqual(snapshot(),before,'Todos os registros prévios devem permanecer idênticos após limpeza dos registros criados pelo teste.');
 assert.equal(Object.values(sqlite.prepare('PRAGMA integrity_check').get())[0],'ok');assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 writeFileSync('outputs/finora-budgets/api-validation.json',JSON.stringify({passed:completed,checks,calls,backup:backupPath,existingRowsPreserved:true,integrity:'ok',foreignKeys:'ok'},null,2));sqlite.close();
 console.log('Limpeza apenas dos registros temporários concluída; todos os dados anteriores preservados.');
}
