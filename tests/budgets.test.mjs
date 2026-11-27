import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {readBudgets,createBudget,updateBudget,deleteBudget,parseBudgetMonth} from '../app/lib/server/budgets.ts';

function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 sqlite.exec("INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0); INSERT INTO categories(id,household_id,name,kind) VALUES(1,1,'Casa','expense'),(2,2,'Casa','expense'),(3,1,'Salário','income'),(4,1,'Outros','expense'); INSERT INTO expenses(id,household_id,amount_cents,category_id,occurred_at,reference_month) VALUES(1,1,10001,1,'2026-11-01',NULL),(2,1,20002,1,'2026-10-01','2026-11'),(3,2,90000,2,'2026-11-01',NULL),(4,1,30003,4,'2026-11-02',NULL);");
 const db={prepare(sql){let values=[];return {bind(...v){values=v;return this;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async first(){return sqlite.prepare(sql).get(...values)??null;},async run(){return sqlite.prepare(sql).run(...values);}};}};
 return {sqlite,db};
}
test('competências e limites aceitam somente meses e centavos inteiros válidos',async()=>{
 for(const m of ['2026-00','2026-13','1999-12','2026-1','2026-11-01',null])assert.throws(()=>parseBudgetMonth(m));
 assert.equal(parseBudgetMonth('2026-11'),'2026-11');const {db}=fixture();
 for(const limitCents of [0,-1,1.5,'100',Number.MAX_SAFE_INTEGER,NaN])await assert.rejects(createBudget(db,1,{month:'2026-11',limitCents}));
});
test('orçamento geral e categoria usam competência real e não somam outra família',async()=>{
 const {db}=fixture();await createBudget(db,1,{month:'2026-11',limitCents:100000});await createBudget(db,1,{month:'2026-11',categoryId:1,limitCents:30000});
 const result=await readBudgets(db,1,'2026-11');assert.equal(result.budgets.length,2);
 assert.equal(result.budgets.find(b=>b.categoryId===null).consumedCents,60006);
 const category=result.budgets.find(b=>b.categoryId===1);assert.equal(category.consumedCents,30003);assert.equal(category.remainingCents,-3);assert.deepEqual(category.reachedThresholds,[80,90,100]);
 assert.equal((await readBudgets(db,2,'2026-11')).budgets.length,0);
});
test('unicidade por família/mês/escopo, categorias de despesa e isolamento nas mutações',async()=>{
 const {db}=fixture();const budget=await createBudget(db,1,{month:'2026-11',limitCents:100});
 await assert.rejects(createBudget(db,1,{month:'2026-11',limitCents:200}),e=>e.status===409);
 for(const categoryId of [2,3,999,'1',0])await assert.rejects(createBudget(db,1,{month:'2026-11',limitCents:100,categoryId}));
 await assert.rejects(updateBudget(db,2,{id:budget.id,limitCents:200}),e=>e.status===404);
 await assert.rejects(deleteBudget(db,2,budget.id),e=>e.status===404);
 assert.equal((await updateBudget(db,1,{id:budget.id,limitCents:200})).limitCents,200);
 await createBudget(db,2,{month:'2026-11',categoryId:2,limitCents:100});await createBudget(db,1,{month:'2026-12',limitCents:100});
 assert.equal((await readBudgets(db,1,'2026-12')).budgets[0].consumedCents,0);await deleteBudget(db,1,budget.id);
});
test('consumo reflete edição, recategorização e exclusão sem persistir saldo',async()=>{
 const {db,sqlite}=fixture();await createBudget(db,1,{month:'2026-11',categoryId:1,limitCents:50000});
 sqlite.exec('UPDATE expenses SET amount_cents=20000 WHERE id=1');assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,40002);
 sqlite.exec('UPDATE expenses SET category_id=4 WHERE id=1');assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,20002);
 sqlite.exec('DELETE FROM expenses WHERE id=2');assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,0);
 assert.ok(!sqlite.prepare('PRAGMA table_info(monthly_budgets)').all().some(c=>/consum|spent|saldo/.test(c.name)));
});
test('alertas têm deduplicação por orçamento/limiar e não reiniciam na edição',async()=>{
 const {db,sqlite}=fixture();const b=await createBudget(db,1,{month:'2026-11',categoryId:1,limitCents:100});
 sqlite.prepare('INSERT INTO budget_alert_receipts(budget_id,threshold) VALUES(?,80)').run(b.id);
 assert.throws(()=>sqlite.prepare('INSERT INTO budget_alert_receipts(budget_id,threshold) VALUES(?,80)').run(b.id));
 assert.throws(()=>sqlite.prepare('INSERT INTO budget_alert_receipts(budget_id,threshold) VALUES(?,85)').run(b.id));
 await updateBudget(db,1,{id:b.id,limitCents:500});assert.equal(sqlite.prepare('SELECT count(*) n FROM budget_alert_receipts').get().n,1);
 assert.throws(()=>sqlite.exec('DELETE FROM categories WHERE id=1'));
 await deleteBudget(db,1,b.id);assert.equal(sqlite.prepare('SELECT count(*) n FROM budget_alert_receipts').get().n,0);
});
test('limiares exatos, valores negativos e mudanças de competência não alteram regras financeiras',async()=>{
 const {db,sqlite}=fixture();await createBudget(db,1,{month:'2026-11',categoryId:1,limitCents:10000});sqlite.exec('DELETE FROM expenses WHERE id=2');
 for(const [cents,thresholds]of [[7999,[]],[8000,[80]],[8999,[80]],[9000,[80,90]],[9999,[80,90]],[10000,[80,90,100]],[-500,[]]]){
  sqlite.prepare('UPDATE expenses SET amount_cents=? WHERE id=1').run(cents);const b=(await readBudgets(db,1,'2026-11')).budgets[0];assert.deepEqual(b.reachedThresholds,thresholds);assert.equal(b.remainingCents,10000-cents);
 }
 sqlite.exec("UPDATE expenses SET reference_month='2026-10' WHERE id=1");assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,0);
 sqlite.exec("UPDATE expenses SET reference_month=NULL,occurred_at='2026-12-01' WHERE id=1");assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,0);
 sqlite.exec("UPDATE expenses SET amount_cents=9007199254740992,occurred_at='2026-11-01' WHERE id=1");await assert.rejects(readBudgets(db,1,'2026-11'),e=>e.status===422);
});
