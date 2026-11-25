import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {drizzle} from 'drizzle-orm/sqlite-proxy';
import {and,eq,sql} from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import {effectiveExpenseFilter,effectiveIncomeFilter} from '../app/lib/server/effective-entries.ts';

function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 sqlite.exec(`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',1);
  INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(110,1,'Salário','income'),(201,2,'Casa','expense'),(210,2,'Salário','income');
  INSERT INTO expenses(id,household_id,amount_cents,description,category_id,occurred_at) VALUES(1,1,1000,'Livre',101,'2026-11-01'),(2,1,2000,'Baixa válida',101,'2026-11-02'),(3,1,4000,'Baixa estornada',101,'2026-11-03'),(4,2,8000,'Ipê estornada',201,'2026-11-04');
  INSERT INTO incomes(id,household_id,amount_cents,description,category_id,person,occurred_at) VALUES(1,1,100,'Livre',110,'A','2026-11-01'),(2,1,200,'Recebida',110,'A','2026-11-02'),(3,1,400,'Recebida estornada',110,'A','2026-11-03');
  INSERT INTO commitments(id,household_id,kind,description,amount_cents,due_date,category_id) VALUES(1,1,'payable','P',99999,'2026-11-10',101),(2,1,'receivable','R',99999,'2026-11-10',110),(3,2,'payable','PI',99999,'2026-11-10',201);
  INSERT INTO commitment_settlements(id,commitment_id,household_id,kind,idempotency_key,amount_cents,settled_on,expense_id,income_id) VALUES
   (1,1,1,'payable','chave-000000000001',2000,'2026-11-02',2,NULL),(2,1,1,'payable','chave-000000000002',4000,'2026-11-03',3,NULL),
   (3,2,1,'receivable','chave-000000000003',200,'2026-11-02',NULL,2),(4,2,1,'receivable','chave-000000000004',400,'2026-11-03',NULL,3),
   (5,3,2,'payable','chave-000000000005',8000,'2026-11-04',4,NULL);
  INSERT INTO settlement_reversals(settlement_id,household_id,idempotency_key,reason,reversed_by,reversed_on) VALUES
   (2,1,'estorno-00000000001','Erro','Ana','2026-11-24'),(4,1,'estorno-00000000002','Erro','Ana','2026-11-24'),(5,2,'estorno-00000000003','Erro','Ipê','2026-11-24');`);
 const run=(q,params,method)=>{const stmt=sqlite.prepare(q);stmt.setReturnArrays(true);return {rows:method==='get'?stmt.get(...params):stmt.all(...params)};};
 return drizzle(async(q,params,method)=>run(q,params,method),{schema});
}
// Exact fragments previously written by hand in finance-data.ts and reports-data.ts.
const previousExpense=sql`NOT EXISTS (SELECT 1 FROM commitment_settlements es JOIN settlement_reversals er ON er.settlement_id=es.id WHERE es.expense_id=${schema.expenses.id})`;
const previousIncome=sql`NOT EXISTS (SELECT 1 FROM commitment_settlements es JOIN settlement_reversals er ON er.settlement_id=es.id WHERE es.income_id=${schema.incomes.id})`;

test('filtro centralizado de lançamentos efetivos devolve exatamente o mesmo resultado que o SQL repetido antes',async()=>{
 const db=fixture(),{expenses,incomes}=schema;
 for(const household of [1,2]){
  const pick=filter=>db.select({id:expenses.id,amountCents:expenses.amountCents}).from(expenses).where(and(eq(expenses.householdId,household),filter)).orderBy(expenses.id);
  assert.deepEqual(await pick(effectiveExpenseFilter()),await pick(previousExpense),`despesas família ${household}`);
  const pickIncome=filter=>db.select({id:incomes.id,amountCents:incomes.amountCents}).from(incomes).where(and(eq(incomes.householdId,household),filter)).orderBy(incomes.id);
  assert.deepEqual(await pickIncome(effectiveIncomeFilter()),await pickIncome(previousIncome),`receitas família ${household}`);
 }
 const ids=(await db.select({id:expenses.id}).from(expenses).where(and(eq(expenses.householdId,1),effectiveExpenseFilter()))).map(r=>r.id);
 assert.deepEqual(ids,[1,2],'estornada fora; livre e baixa válida dentro');
 const total=await db.select({total:sql`sum(${expenses.amountCents})`}).from(expenses).where(and(eq(expenses.householdId,1),effectiveExpenseFilter()));
 assert.equal(Number(total[0].total),3000);
 assert.deepEqual((await db.select({id:incomes.id}).from(incomes).where(and(eq(incomes.householdId,1),effectiveIncomeFilter()))).map(r=>r.id),[1,2]);
 assert.deepEqual((await db.select({id:expenses.id}).from(expenses).where(and(eq(expenses.householdId,2),effectiveExpenseFilter()))),[],'Ipê: estornada excluída');
});

test('Resumo e Relatórios usam o filtro centralizado, sem cópias do SQL',()=>{
 for(const path of ['app/lib/server/finance-data.ts','app/lib/server/reports-data.ts']){
  const source=readFileSync(path,'utf8');
  assert.match(source,/effectiveExpenseFilter\(\)/,path);assert.match(source,/effectiveIncomeFilter\(\)/,path);
  assert.doesNotMatch(source,/JOIN settlement_reversals/,`${path}: nenhuma cópia manual`);
 }
});
