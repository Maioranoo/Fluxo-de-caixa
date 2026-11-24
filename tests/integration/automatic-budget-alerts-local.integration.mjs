import assert from 'node:assert/strict';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {guardLocalEnvironment,statePath} from '../../tooling/finora-local/settings.mjs';
import {createAutomaticBudgetAlertQueue} from '../../app/lib/automatic-budget-alerts.ts';

guardLocalEnvironment();const output='outputs/finora-budget-alerts-review';mkdirSync(output,{recursive:true});const directory=statePath+'/v3/d1/miniflare-D1DatabaseObject',files=readdirSync(directory).filter(f=>/^[a-f0-9]{64}\.sqlite$/.test(f));assert.equal(files.length,1);
const db=new DatabaseSync(directory+'/'+files[0],{readOnly:true}),tables=['households','household_members','categories','expenses','incomes','payment_methods','import_batches','import_batch_categories','category_rules','monthly_budgets','budget_alert_receipts'];
const snapshot=()=>Object.fromEntries(tables.map(t=>[t,db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all().map(r=>({...r}))]));const before=snapshot();assert.equal(before.monthly_budgets.length,0);assert.equal(before.expenses.length,27);assert.ok(before.households.every(h=>h.name.startsWith('TESTE — ')));
const backupPath=output+'/before-automatic-api-'+Date.now()+'.sqlite';await backup(db,backupPath);const copy=new DatabaseSync(backupPath,{readOnly:true});assert.equal(Object.values(copy.prepare('PRAGMA integrity_check').get())[0],'ok');assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(),[]);copy.close();
const budgets=[],expenses=[],batches=[],categories=[],shown=[],errors=[],writes=[],verified=[];let checked=0,completed=false;
async function capacity(n=1){let current=writes.filter(t=>Date.now()-t<61000);while(current.length+n>22){const ms=Math.min(59000,Math.max(100,61020-(Date.now()-current[0])));console.log('Aguardando janela local de gravações: '+Math.ceil(ms/1000)+'s');await delay(ms);current=writes.filter(t=>Date.now()-t<61000);}}
async function request(family,method,path,body,status=200){if(method!=='GET')await capacity();const response=await fetch('http://127.0.0.1:5174'+path,{method,headers:{'x-household-id':String(family),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});if(method!=='GET')writes.push(Date.now());assert.equal(response.status,status,await response.clone().text());checked++;return response.json();}
const receiptCount=()=>db.prepare('SELECT count(*) n FROM budget_alert_receipts').get().n;
try{
 for(const household of before.households){
  const family=household.id,base=family*100,month='2036-11',person=before.household_members.find(m=>m.household_id===family).display_name;
  const queue=createAutomaticBudgetAlertQueue(String(family),{fetcher:async(url,init)=>{writes.push(Date.now());verified.push({family,month:JSON.parse(init.body??'{}').month,path:url});return fetch('http://127.0.0.1:5174'+url,init);},onAlerts:items=>shown.push(...items),onInvalidate(){},onError:message=>errors.push(message)});
  const verify=async result=>{await capacity((result.affectedMonths??[]).length);queue.afterMutation(result.affectedMonths??[]);await queue.idle();assert.deepEqual(errors,[]);};
  for(const categoryId of [null,base+1,base+2]){const {budget}=await request(family,'POST','/api/budgets',{month,categoryId,limitCents:10000},201);budgets.push([family,budget.id]);}
  const body={type:'expense',amount:'80,00',description:'Automático fictício '+family,categoryId:base+1,paymentMethod:'pix',person,occurredAt:month+'-04',installments:1};
  const created=await request(family,'POST','/api/finance',body,201);const id=created.expenses[0].id;expenses.push([family,id]);assert.deepEqual(created.affectedMonths,[month]);const first=shown.length;await verify(created);assert.equal(shown.length-first,2);assert.ok(shown.slice(first).every(a=>a.threshold===80&&a.householdId===family));
  const edited=await request(family,'PATCH','/api/finance',{...body,id,amount:'90,00'});await verify(edited);assert.ok(shown.slice(-2).every(a=>a.threshold===90));
  const recategorized=await request(family,'PATCH','/api/finance',{...body,id,amount:'90,00',categoryId:base+2});const count=shown.length;await verify(recategorized);assert.equal(shown.length-count,1);assert.equal(shown.at(-1).categoryId,base+2);
  const deleted=await request(family,'DELETE','/api/finance?type=expense&id='+id);expenses.splice(expenses.findIndex(x=>x[1]===id),1);const history=receiptCount();await verify(deleted);assert.equal(receiptCount(),history);assert.ok((await request(family,'GET','/api/budgets?month='+month)).budgets.every(b=>b.consumedCents===0));
  const card=before.payment_methods.find(p=>p.household_id===family&&p.is_card).key;
  const series=await request(family,'POST','/api/finance',{...body,amount:'300,00',paymentMethod:card,occurredAt:'2036-12-20',installments:3},201);expenses.push([family,series.expenses[0].id]);assert.deepEqual(series.affectedMonths,['2036-12','2037-01','2037-02']);await verify(series);const removed=await request(family,'DELETE','/api/finance?type=expense&id='+series.expenses[0].id);expenses.splice(expenses.findIndex(x=>x[1]===series.expenses[0].id),1);assert.deepEqual(removed.affectedMonths,['2036-12','2037-01','2037-02']);await verify(removed);
  const tag='Alerta automático '+family+' '+Date.now(),newName='Categoria '+tag;
  const rows=[{clientId:'a',selected:true,amountCents:12000,description:tag+' A',occurredAt:'2035-01-01',categoryId:base+1,categoryReviewed:true,paymentMethod:'pix',person,warnings:[],fingerprint:null,learnCategory:false},{clientId:'b',selected:true,amountCents:8000,description:tag+' B',occurredAt:'2035-01-02',categoryId:null,newCategoryName:newName,categoryReviewed:true,paymentMethod:'pix',person,warnings:[],fingerprint:null,learnCategory:false}];
  const imported=await request(family,'POST','/api/imports',{fileName:tag+'.csv',fileHash:createHash('sha256').update(tag).digest('hex'),sourceType:'csv',mode:'full',referenceMonth:month,defaultPaymentMethod:'pix',defaultPerson:person,rows},201);batches.push([family,imported.batch.id]);assert.deepEqual(imported.affectedMonths,[month]);await verify(imported);
  const newCategory=db.prepare('SELECT id FROM categories WHERE household_id=? AND name=?').get(family,newName);assert.ok(newCategory);categories.push([family,newCategory.id]);const {budget:newLimit}=await request(family,'POST','/api/budgets',{month,categoryId:newCategory.id,limitCents:10000},201);budgets.push([family,newLimit.id]);
  const importedRow=db.prepare('SELECT id FROM expenses WHERE household_id=? AND import_batch_id=? AND category_id=?').get(family,imported.batch.id,base+1);
  const moved=await request(family,'PATCH','/api/finance',{type:'expense',id:importedRow.id,amount:'120,00',description:'',categoryId:base+1,paymentMethod:'pix',person,occurredAt:'2035-01-01',referenceMonth:'2036-12'});assert.deepEqual(moved.affectedMonths,['2036-11','2036-12']);await verify(moved);
  const batchDeleted=await request(family,'DELETE','/api/imports?id='+imported.batch.id);batches.splice(batches.findIndex(x=>x[1]===imported.batch.id),1);assert.deepEqual(batchDeleted.affectedMonths,['2036-11','2036-12']);assert.ok(db.prepare('SELECT id FROM categories WHERE id=?').get(newCategory.id),'Categoria com limite deve ser preservada ao excluir lote');await verify(batchDeleted);
  queue.cancel();console.log(JSON.stringify({family,creationEditDeletion:true,recategorization:true,installments:true,importCommitAndDelete:true,oldAndNewMonths:true,alertsSoFar:shown.length}));
 }
 assert.equal(new Set(shown.map(a=>`${a.householdId}:${a.month}:${a.budgetId}:${a.threshold}`)).size,shown.length);completed=true;
}finally{
 for(const [family,id]of batches)await request(family,'DELETE','/api/imports?id='+id);
 for(const [family,id]of expenses)await request(family,'DELETE','/api/finance?type=expense&id='+id);
 for(const [family,id]of budgets.reverse())await request(family,'DELETE','/api/budgets?id='+id);
 for(const [family,id]of categories)await request(family,'DELETE','/api/finance?type=category&id='+id);
 assert.deepEqual(snapshot(),before);assert.equal(Object.values(db.prepare('PRAGMA integrity_check').get())[0],'ok');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);db.close();writeFileSync(output+'/automatic-api-results.json',JSON.stringify({passed:completed,checked,alerts:shown.length,verified,errors,backup:backupPath,allOriginalRowsPreserved:true},null,2));console.log('Massa original preservada; fixtures automáticas removidas.');
}
