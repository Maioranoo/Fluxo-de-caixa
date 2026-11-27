import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {reverseSettlement} from '../app/lib/server/settlement-reversals.ts';
import {settleCommitment,readSettlements} from '../app/lib/server/commitment-settlements.ts';
import {createCommitment,readCommitments,updateCommitment,deleteCommitment} from '../app/lib/server/commitments.ts';
import {readBudgets} from '../app/lib/server/budgets.ts';
import {registerBudgetAlerts} from '../app/lib/server/budget-alerts.ts';
import {readStatement} from '../app/lib/server/statement-data.ts';
import {parseStatementQuery} from '../app/lib/statement-query.ts';

const TODAY='2026-11-24';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
 sqlite.exec(`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);
  INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'ana@a.test','Ana'),(2,2,'carla@i.test','Carla');
  INSERT INTO payment_methods(household_id,key,name) VALUES(1,'pix','Pix'),(2,'pix','Pix');
  INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Moradia','expense'),(110,1,'Salário','income'),(201,2,'Moradia','expense');
  INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(1,1,'2026-11',101,100000);`);
 const statement=sql=>{let values=[];const s={bind(...v){values=v;return s;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},execute(){return {results:sqlite.prepare(sql).all(...values)};}};return s;};
 const db={prepare:statement,async batch(list){sqlite.exec('BEGIN');try{const out=list.map(s=>s.execute());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const count=t=>sqlite.prepare(`SELECT count(*) n FROM ${t}`).get().n;
 return {sqlite,db,count};
}
let seq=0;const key=p=>`${p}-${String(++seq).padStart(10,'0')}`;
const commitment=(db,family,body)=>createCommitment(db,family,{kind:'payable',description:'Aluguel',amountCents:100000,dueDate:'2026-11-30',categoryId:family===1?101:201,...body},TODAY);
const pay=(db,family,body)=>settleCommitment(db,family,{idempotencyKey:key('baixa'),settledOn:'2026-11-20',person:family===1?'Ana':'Carla',paymentMethod:'pix',...body},TODAY);
const reverse=(db,family,body,actor='Ana')=>reverseSettlement(db,family,actor,{idempotencyKey:key('estorno'),reason:'Pagamento lançado em duplicidade',...body},TODAY);
const statementTotal=async(db,family)=>{const s=await readStatement(db,family,parseStatementQuery(new URLSearchParams('month=2026-11')));return {rows:s.rows.map(r=>`${r.type}:${r.record.id}`),totals:s.totals};};

test('exemplo: R$ 1.000 com pagamento de R$ 400 estornado volta a R$ 1.000 restantes; histórico preserva baixa e estorno',async()=>{
 const {db,sqlite,count}=fixture();const c=await commitment(db,1,{});
 const paid=await pay(db,1,{commitmentId:c.id,amountCents:40000});assert.equal(paid.commitment.remainingCents,60000);
 const r=await reverse(db,1,{settlementId:paid.settlement.id});
 assert.equal(r.replayed,false);assert.equal(r.commitment.remainingCents,100000);assert.equal(r.commitment.settledCents,0);assert.equal(r.commitment.status,'pending');
 assert.equal(r.commitment.settlementCount,0);assert.equal(r.commitment.reversalCount,1);assert.deepEqual(r.affectedMonths,['2026-11']);
 assert.deepEqual({reason:r.reversal.reason,by:r.reversal.reversedBy,on:r.reversal.reversedOn},{reason:'Pagamento lançado em duplicidade',by:'Ana',on:TODAY});
 // Nothing deleted or rewritten: settlement and expense are kept exactly as recorded.
 assert.equal(count('commitment_settlements'),1);assert.equal(count('expenses'),1);assert.equal(sqlite.prepare('SELECT amount_cents FROM expenses').get().amount_cents,40000);
 const h=await readSettlements(db,1,new URLSearchParams('commitmentId='+c.id),TODAY);assert.equal(h.settlements.length,1);assert.equal(h.settlements[0].reversal.reason,'Pagamento lançado em duplicidade');
});

test('o lançamento estornado deixa de compor Extrato, orçamento e alertas na competência original',async()=>{
 const {db}=fixture();const c=await commitment(db,1,{});
 const before=await statementTotal(db,1);
 const paid=await pay(db,1,{commitmentId:c.id,amountCents:90000});
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,90000);
 assert.deepEqual((await registerBudgetAlerts(db,1,'2026-11')).alerts.map(a=>a.threshold),[90]);
 assert.ok((await statementTotal(db,1)).rows.includes(`expense:${paid.settlement.expenseId}`));
 await reverse(db,1,{settlementId:paid.settlement.id});
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,0,'orçamento recalculado sem o lançamento estornado');
 assert.deepEqual((await registerBudgetAlerts(db,1,'2026-11')).alerts,[],'nenhum alerta novo');
 const after=await statementTotal(db,1);assert.deepEqual(after,before,'Extrato e totais voltam ao estado anterior, sem movimentação negativa');
});

test('múltiplas baixas parciais: estornar apenas uma recalcula pago, restante e situação',async()=>{
 const {db}=fixture();const c=await commitment(db,1,{});
 const a=await pay(db,1,{commitmentId:c.id,amountCents:30000}),b=await pay(db,1,{commitmentId:c.id,amountCents:20000});await pay(db,1,{commitmentId:c.id,amountCents:50000});
 assert.equal((await readCommitments(db,1,new URLSearchParams('id='+c.id),TODAY)).commitment.status,'settled');
 const r=await reverse(db,1,{settlementId:b.settlement.id});assert.equal(r.commitment.status,'partial');assert.equal(r.commitment.settledCents,80000);assert.equal(r.commitment.remainingCents,20000);
 assert.equal(r.commitment.settlementCount,2);assert.equal(r.commitment.reversalCount,1);
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,80000);
 const h=await readSettlements(db,1,new URLSearchParams('commitmentId='+c.id),TODAY);assert.deepEqual(h.settlements.map(s=>[s.amountCents,Boolean(s.reversal)]),[[30000,false],[20000,true],[50000,false]]);void a;
});

test('novo pagamento correto após estorno: saldo liberado, total de baixas válidas nunca excede o compromisso',async()=>{
 const {db,count}=fixture();const c=await commitment(db,1,{});
 const wrong=await pay(db,1,{commitmentId:c.id,amountCents:100000});assert.equal(wrong.commitment.status,'settled');
 await assert.rejects(pay(db,1,{commitmentId:c.id,amountCents:1}),e=>e.status===409);
 await reverse(db,1,{settlementId:wrong.settlement.id});
 const right=await pay(db,1,{commitmentId:c.id,amountCents:100000,settledOn:'2026-11-22'});assert.equal(right.commitment.status,'settled');assert.equal(right.commitment.settledCents,100000);
 assert.equal(count('expenses'),2,'o lançamento original continua armazenado');assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,100000,'sem dupla contabilização');
 await assert.rejects(updateCommitment(db,1,{id:c.id,amountCents:99999},TODAY),e=>e.status===409,'valor não fica abaixo das baixas válidas');
 await assert.rejects(deleteCommitment(db,1,c.id),e=>e.status===409,'histórico impede exclusão');
});

test('recebimento estornado sai das entradas efetivas; Ipê sem entradas não estorna recebíveis',async()=>{
 const {db,sqlite}=fixture();const rec=await commitment(db,1,{kind:'receivable',description:'Freela',amountCents:50000,categoryId:110});
 const got=await pay(db,1,{commitmentId:rec.id,amountCents:50000,paymentMethod:undefined});assert.ok((await statementTotal(db,1)).rows.includes(`income:${got.settlement.incomeId}`));
 const r=await reverse(db,1,{settlementId:got.settlement.id});assert.equal(r.commitment.status,'pending');assert.deepEqual(r.affectedMonths,[]);
 assert.ok(!(await statementTotal(db,1)).rows.includes(`income:${got.settlement.incomeId}`));
 const other=await pay(db,1,{commitmentId:rec.id,amountCents:10000,paymentMethod:undefined});sqlite.exec('UPDATE households SET allow_income=0 WHERE id=1');
 await assert.rejects(reverse(db,1,{settlementId:other.settlement.id}),e=>e.status===403);
});

test('idempotência: mesma chave devolve o estorno original; chave reutilizada com outros dados é recusada; estorno único por baixa',async()=>{
 const {db,count}=fixture();const c=await commitment(db,1,{});const a=await pay(db,1,{commitmentId:c.id,amountCents:10000}),b=await pay(db,1,{commitmentId:c.id,amountCents:20000});
 const body={settlementId:a.settlement.id,idempotencyKey:'estorno-repetido-000001',reason:'Valor digitado errado'};
 const first=await reverseSettlement(db,1,'Ana',body,TODAY),again=await reverseSettlement(db,1,'Ana',{...body},TODAY);
 assert.equal(first.replayed,false);assert.equal(again.replayed,true);assert.equal(again.reversal.id,first.reversal.id);
 const burst=await Promise.all(Array.from({length:6},()=>reverseSettlement(db,1,'Ana',{...body},TODAY)));assert.ok(burst.every(r=>r.replayed&&r.reversal.id===first.reversal.id));
 await assert.rejects(reverseSettlement(db,1,'Ana',{...body,reason:'Outro motivo'},TODAY),e=>e.status===409&&/idempotência/.test(e.message));
 await assert.rejects(reverseSettlement(db,1,'Ana',{...body,settlementId:b.settlement.id},TODAY),e=>e.status===409&&/idempotência/.test(e.message));
 await assert.rejects(reverse(db,1,{settlementId:a.settlement.id}),e=>e.status===409&&/já foi estornada/.test(e.message),'outra chave não estorna de novo');
 assert.equal(count('settlement_reversals'),1);
});

test('isolamento, validação e autoria pelo servidor',async()=>{
 const {db,count}=fixture();const c=await commitment(db,1,{});const a=await pay(db,1,{commitmentId:c.id,amountCents:10000});
 await assert.rejects(reverse(db,2,{settlementId:a.settlement.id},'Carla'),e=>e.status===404,'outra família');
 await assert.rejects(reverse(db,1,{settlementId:999999}),e=>e.status===404);
 for(const body of [{reason:'ab'},{reason:''},{reason:'x'.repeat(301)},{reason:'ok‮ motivo'},{idempotencyKey:'curta'},{settlementId:'1'},{amountCents:10000},{householdId:2},{expenseId:1}])
  await assert.rejects(reverse(db,1,{settlementId:a.settlement.id,...body}),e=>e.status===400,JSON.stringify(body));
 await assert.rejects(reverseSettlement(db,1,'',{settlementId:a.settlement.id,idempotencyKey:key('estorno'),reason:'Motivo válido'},TODAY),e=>e.status===403);
 assert.equal(count('settlement_reversals'),0);
 const r=await reverse(db,1,{settlementId:a.settlement.id,reason:'  Pagamento   em duplicidade  '},'Ana Exemplo');assert.equal(r.reversal.reason,'Pagamento em duplicidade');assert.equal(r.reversal.reversedBy,'Ana Exemplo');
});

test('falha dentro do lote não grava estorno (rollback); restrições do banco impedem duplicidade direta',async()=>{
 const {db,sqlite,count}=fixture();const c=await commitment(db,1,{});const a=await pay(db,1,{commitmentId:c.id,amountCents:10000});
 const broken={...db,batch:list=>db.batch([list[0],db.prepare("SELECT json('invariante forçada') AS ok")])};
 await assert.rejects(reverseSettlement(broken,1,'Ana',{settlementId:a.settlement.id,idempotencyKey:'estorno-falha-0000001',reason:'Teste de falha'},TODAY),/JSON/i);
 assert.equal(count('settlement_reversals'),0);assert.equal((await readCommitments(db,1,new URLSearchParams('id='+c.id),TODAY)).commitment.settledCents,10000);
 const ok=await reverseSettlement(db,1,'Ana',{settlementId:a.settlement.id,idempotencyKey:'estorno-falha-0000001',reason:'Teste de falha'},TODAY);assert.equal(ok.replayed,false,'repetir após falha estorna uma única vez');
 assert.throws(()=>sqlite.exec(`INSERT INTO settlement_reversals(settlement_id,household_id,idempotency_key,reason,reversed_by,reversed_on) VALUES(${a.settlement.id},1,'outra-chave-direta-01','Duplicado','Ana','${TODAY}')`),/UNIQUE/);
 assert.throws(()=>sqlite.exec(`DELETE FROM commitment_settlements WHERE id=${a.settlement.id}`),/FOREIGN KEY/,'baixa estornada não pode ser apagada');
 assert.throws(()=>sqlite.exec(`DELETE FROM expenses WHERE id=${a.settlement.expenseId}`),/FOREIGN KEY/,'lançamento estornado continua protegido');
 assert.throws(()=>sqlite.exec(`INSERT INTO settlement_reversals(settlement_id,household_id,idempotency_key,reason,reversed_by,reversed_on) VALUES(${a.settlement.id+999},1,'outra-chave-direta-02','Sem baixa','Ana','${TODAY}')`),/FOREIGN KEY/);
});
