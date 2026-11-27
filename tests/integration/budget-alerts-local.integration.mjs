// Opt-in: writes only to this worktree's guarded fictitious D1, then removes its own fixtures.
import assert from 'node:assert/strict';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdirSync,readdirSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {guardLocalEnvironment,statePath,workerConfig} from '../../tooling/finora-local/settings.mjs';

guardLocalEnvironment();const output='outputs/finora-budget-alerts-review';mkdirSync(output,{recursive:true});
const dir=statePath+'/v3/d1/miniflare-D1DatabaseObject',files=readdirSync(dir).filter(f=>/^[a-f0-9]{64}\.sqlite$/.test(f));assert.equal(files.length,1);
const sqlite=new DatabaseSync(dir+'/'+files[0],{readOnly:true});
const tables=['households','household_members','categories','payment_methods','expenses','incomes','import_batches','category_rules','import_batch_categories','monthly_budgets','budget_alert_receipts'];
const snapshot=()=>Object.fromEntries(tables.map(t=>[t,sqlite.prepare('SELECT * FROM '+t+' ORDER BY rowid').all().map(r=>({...r}))]));
const before=snapshot();assert.equal(before.monthly_budgets.length,0);assert.equal(before.expenses.length,27);assert.ok(before.households.every(h=>h.name.startsWith('TESTE — ')));
const backupPath=output+'/before-api-'+Date.now()+'.sqlite';await backup(sqlite,backupPath);const copy=new DatabaseSync(backupPath,{readOnly:true});assert.equal(Object.values(copy.prepare('PRAGMA integrity_check').get())[0],'ok');assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(),[]);copy.close();
const ids=[],cleanup=[];let mf,calls=0,checked=0,completed=false;
async function api(family,method,path,body,status=200){
 const r=await fetch('http://127.0.0.1:5174'+path,{method,redirect:'error',headers:{'x-household-id':String(family),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});calls++;
 if(r.status===429){const seconds=Number(r.headers.get('retry-after'));assert.ok(seconds>0&&seconds<=65);console.log('Aguardando limitador local: '+seconds+'s');await delay(seconds*1000+100);return api(family,method,path,body,status);}
 assert.equal(r.status,status,method+' '+path+' '+await r.clone().text());checked++;return status===405?null:r.json();
}
const claim=(family,month='2026-11')=>api(family,'POST','/api/budgets/alerts',{month});
const receipts=()=>sqlite.prepare('SELECT * FROM budget_alert_receipts ORDER BY id').all().map(r=>({...r}));
const patch=(id,limitCents)=>api(1,'PATCH','/api/budgets',{id,limitCents});
try{
 const {budget}=await api(1,'POST','/api/budgets',{month:'2026-11',limitCents:300000},201);ids.push([1,budget.id]);assert.equal((await claim(1)).alerts.length,0);
 const noReceipts=receipts();for(let n=0;n<3;n++)await api(1,'GET','/api/budgets?month=2026-11');await api(1,'GET','/api/budgets/alerts',undefined,405);assert.deepEqual(receipts(),noReceipts);
 for(const [limit,threshold]of [[278912,80],[247922,90],[223130,100]]){await patch(budget.id,limit);const r=await claim(1);assert.equal(r.alerts.length,1);assert.equal(r.alerts[0].threshold,threshold);assert.equal(r.alerts[0].consumedCents,223130);assert.equal(r.registeredThresholdCount,1);}
 const repeated=await Promise.all(Array.from({length:3},()=>claim(1)));assert.equal(repeated.flatMap(r=>r.alerts).length,0);await patch(budget.id,400000);assert.equal((await claim(1)).alerts.length,0);await patch(budget.id,200000);assert.equal((await claim(1)).alerts.length,0);assert.equal(receipts().length,3);
 console.log('Aurora: limiares, GET sem gravações e histórico após edição aprovados.');
 const {budget:ipe}=await api(2,'POST','/api/budgets',{month:'2026-11',limitCents:200000},201);ids.push([2,ipe.id]);
 const concurrent=await Promise.all(Array.from({length:4},()=>claim(2)));const alerts=concurrent.flatMap(r=>r.alerts);assert.equal(alerts.length,1);assert.equal(alerts[0].householdId,2);assert.equal(alerts[0].threshold,100);assert.equal(alerts[0].consumedCents,213140);assert.equal(concurrent.reduce((n,r)=>n+r.registeredThresholdCount,0),3);
 console.log('Ipê: quatro solicitações simultâneas, um aviso e três recibos.');
 const name=workerConfig.name;mf=new Miniflare(convertV4MiniflareOptions({resourcePersistencePath:statePath+'/v3',workers:[{name,modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-09-01',d1Databases:{DB:workerConfig.d1_databases[0].database_id},outboundService:()=>new Response(null,{status:403})}]}));
 const d1=await mf.getD1Database('DB',name),tag='budget-alert-fixture-'+Date.now();
 for(const category of [101,102]){const b=await d1.prepare("INSERT INTO monthly_budgets(household_id,month,category_id,limit_cents) VALUES(1,'2035-02',?,10000) RETURNING id").bind(category).first();ids.push([1,b.id]);}
 const batch=await d1.prepare("INSERT INTO import_batches(household_id,original_filename,file_hash,source_type,mode,reference_month,imported_by_name,item_count,total_cents) VALUES(1,'sintetico.csv',?,'csv','full','2035-02','Teste',1,8000) RETURNING id").bind(tag).first();cleanup.push(()=>d1.prepare('DELETE FROM import_batches WHERE id=? AND file_hash=?').bind(batch.id,tag).run());
 const expense=await d1.prepare("INSERT INTO expenses(household_id,amount_cents,description,category_id,occurred_at,reference_month,import_batch_id) VALUES(1,8000,'Alerta importado temporário',101,'2034-01-01','2035-02',?) RETURNING id").bind(batch.id).first();
 const imported=await claim(1,'2035-02');assert.equal(imported.alerts.length,1);assert.equal(imported.alerts[0].threshold,80);assert.equal(imported.alerts[0].consumedCents,8000);assert.equal((await claim(1,'2034-01')).alerts.length,0);
 await d1.batch([d1.prepare('UPDATE expenses SET amount_cents=9000 WHERE id=? AND import_batch_id=?').bind(expense.id,batch.id),d1.prepare('UPDATE import_batches SET total_cents=9000 WHERE id=?').bind(batch.id)]);assert.equal((await claim(1,'2035-02')).alerts[0].threshold,90);
 await d1.batch([d1.prepare('UPDATE expenses SET amount_cents=10000,category_id=102 WHERE id=? AND import_batch_id=?').bind(expense.id,batch.id),d1.prepare('UPDATE import_batches SET total_cents=10000 WHERE id=?').bind(batch.id)]);const recategorized=await claim(1,'2035-02');assert.equal(recategorized.alerts.length,1);assert.equal(recategorized.alerts[0].categoryId,102);assert.equal(recategorized.alerts[0].threshold,100);assert.equal(recategorized.registeredThresholdCount,3);
 const history=receipts();await d1.prepare('DELETE FROM expenses WHERE id=? AND import_batch_id=?').bind(expense.id,batch.id).run();assert.equal((await claim(1,'2035-02')).alerts.length,0);assert.equal((await claim(2,'2035-02')).alerts.length,0);assert.deepEqual(receipts(),history);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM budget_alert_receipts').get().n,11);completed=true;
 console.log(JSON.stringify({apiChecks:checked,calls,concurrencyNoDuplicates:true,integerCents:true,importedCompetence:true,editsDeletionRecategorization:true,householdMonthIsolation:true}));
}finally{
 for(const remove of cleanup.reverse())await remove();
 for(const [family,id]of ids.reverse())await api(family,'DELETE','/api/budgets?id='+id);
 if(mf)await mf.dispose();
 assert.deepEqual(snapshot(),before);assert.equal(Object.values(sqlite.prepare('PRAGMA integrity_check').get())[0],'ok');assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 writeFileSync(output+'/api-results.json',JSON.stringify({passed:completed,checked,calls,backup:backupPath,originalRowsPreserved:true,integrity:'ok',foreignKeys:'ok'},null,2));sqlite.close();console.log('Fixtures removidas; dados anteriores e integridade preservados.');
}
