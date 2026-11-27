import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {registerBudgetAlerts} from '../app/lib/server/budget-alerts.ts';
import {readBudgets,updateBudget} from '../app/lib/server/budgets.ts';

function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
 sqlite.exec("INSERT INTO households(id,name,slug) VALUES(1,'Aurora','aurora'),(2,'Ipê','ipe');INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(102,1,'Outra','expense'),(201,2,'Casa','expense');INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(1,1,'2026-11',NULL,10000),(2,1,'2026-11',101,10000),(3,1,'2026-10',NULL,10000),(4,2,'2026-11',201,10000);INSERT INTO expenses(id,household_id,category_id,amount_cents,occurred_at) VALUES(1,1,101,7999,'2026-11-01'),(2,2,201,10000,'2026-11-01');");
 const db={prepare(sql){let values=[];return {bind(...v){values=v;return this;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async first(){return sqlite.prepare(sql).get(...values)??null;}};}};
 const receipts=()=>sqlite.prepare('SELECT budget_id,threshold FROM budget_alert_receipts ORDER BY budget_id,threshold').all().map(r=>({...r}));
 return {db,sqlite,receipts};
}
test('GET de orçamentos não grava; POST explícito reconhece limiares exatos e não repete',async()=>{
 const {db,sqlite,receipts}=fixture();await readBudgets(db,1,'2026-11');assert.deepEqual(receipts(),[]);assert.deepEqual((await registerBudgetAlerts(db,1,'2026-11')).alerts,[]);
 for(const [cents,threshold]of [[8000,80],[9000,90],[10000,100]]){
  sqlite.prepare('UPDATE expenses SET amount_cents=? WHERE id=1').run(cents);const r=await registerBudgetAlerts(db,1,'2026-11');assert.equal(r.alerts.length,2);assert.ok(r.alerts.every(a=>a.threshold===threshold&&a.consumedCents===cents));assert.equal(r.registeredThresholdCount,2);assert.deepEqual((await registerBudgetAlerts(db,1,'2026-11')).alerts,[]);
 }
 assert.equal(receipts().length,6);
});
test('salto sobre três patamares gera um aviso por orçamento e registra todos',async()=>{
 const {db,sqlite,receipts}=fixture();sqlite.exec('UPDATE expenses SET amount_cents=12345 WHERE id=1');
 const r=await registerBudgetAlerts(db,1,'2026-11');assert.equal(r.registeredThresholdCount,6);assert.equal(r.alerts.length,2);assert.ok(r.alerts.every(a=>a.threshold===100&&a.remainingCents===-2345));assert.equal(receipts().length,6);
 const concurrent=await Promise.all(Array.from({length:12},()=>registerBudgetAlerts(db,1,'2026-11')));assert.equal(concurrent.flatMap(r=>r.alerts).length,0);
});
test('solicitações simultâneas só têm um vencedor por orçamento',async()=>{
 const {db,sqlite}=fixture();sqlite.exec('UPDATE expenses SET amount_cents=10000 WHERE id=1');const requests=await Promise.all(Array.from({length:10},()=>registerBudgetAlerts(db,1,'2026-11')));assert.equal(requests.flatMap(r=>r.alerts).length,2);assert.equal(requests.reduce((n,r)=>n+r.registeredThresholdCount,0),6);
});
test('edições de limite e quedas de consumo não apagam histórico; novos limiares ainda avisam',async()=>{
 const {db,sqlite,receipts}=fixture();sqlite.exec('UPDATE expenses SET amount_cents=8000 WHERE id=1');await registerBudgetAlerts(db,1,'2026-11');
 await updateBudget(db,1,{id:1,limitCents:20000});assert.deepEqual((await registerBudgetAlerts(db,1,'2026-11')).alerts,[]);
 await updateBudget(db,1,{id:1,limitCents:8000});const r=await registerBudgetAlerts(db,1,'2026-11');assert.equal(r.alerts.length,1);assert.equal(r.alerts[0].threshold,100);assert.equal(r.registeredThresholdCount,2);
 sqlite.exec('UPDATE expenses SET amount_cents=0 WHERE id=1');await registerBudgetAlerts(db,1,'2026-11');sqlite.exec('UPDATE expenses SET amount_cents=20000 WHERE id=1');const again=await registerBudgetAlerts(db,1,'2026-11');assert.equal(again.alerts.length,1);assert.equal(again.alerts[0].budgetId,2);assert.equal(receipts().length,6);
});
test('competência importada, recategorização, exclusão, meses e famílias usam valores reais',async()=>{
 const {db,sqlite,receipts}=fixture();sqlite.exec("UPDATE expenses SET occurred_at='2026-10-01',reference_month='2026-11',amount_cents=10000 WHERE id=1");
 assert.equal((await registerBudgetAlerts(db,1,'2026-10')).alerts.length,0);const a=await registerBudgetAlerts(db,1,'2026-11');assert.ok(a.alerts.every(x=>x.householdId===1&&x.month==='2026-11'&&x.consumedCents===10000));
 const other=await registerBudgetAlerts(db,2,'2026-11');assert.equal(other.alerts.length,1);assert.equal(other.alerts[0].categoryId,201);
 sqlite.exec('UPDATE expenses SET category_id=102 WHERE id=1');assert.equal((await readBudgets(db,1,'2026-11')).budgets.find(b=>b.categoryId===101).consumedCents,0);assert.equal((await registerBudgetAlerts(db,1,'2026-11')).alerts.length,0);
 sqlite.exec('DELETE FROM expenses WHERE id=1');assert.equal((await registerBudgetAlerts(db,1,'2026-11')).alerts.length,0);assert.equal(receipts().length,9);
 sqlite.exec('DELETE FROM monthly_budgets WHERE id=1');assert.equal(receipts().length,6);
});
test('sem orçamento não há alerta; parâmetros e totais inseguros não geram recibos',async()=>{
 const {db,sqlite,receipts}=fixture();assert.deepEqual((await registerBudgetAlerts(db,1,'2026-12')).alerts,[]);await assert.rejects(registerBudgetAlerts(db,1,'2026-13'));sqlite.exec('UPDATE expenses SET amount_cents=9007199254740992 WHERE id=1');await assert.rejects(registerBudgetAlerts(db,1,'2026-11'),e=>e.status===422);assert.deepEqual(receipts(),[]);
});
test('recibos históricos parciais não voltam a anunciar patamares inferiores',async()=>{
 const {db,sqlite,receipts}=fixture();sqlite.exec('INSERT INTO budget_alert_receipts(budget_id,threshold) VALUES(1,100);UPDATE expenses SET amount_cents=10000 WHERE id=1');const r=await registerBudgetAlerts(db,1,'2026-11');assert.equal(r.alerts.length,1);assert.equal(r.alerts[0].budgetId,2);assert.equal(r.registeredThresholdCount,5);assert.equal(receipts().length,6);
});
