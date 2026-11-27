import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {settleCommitment,readSettlements} from '../app/lib/server/commitment-settlements.ts';
import {createCommitment,updateCommitment} from '../app/lib/server/commitments.ts';
import {readBudgets} from '../app/lib/server/budgets.ts';
import {registerBudgetAlerts} from '../app/lib/server/budget-alerts.ts';
import {readStatement} from '../app/lib/server/statement-data.ts';
import {parseStatementQuery} from '../app/lib/statement-query.ts';

const TODAY='2026-11-24';
// Same contract as D1: prepared statements, and batch() = one all-or-nothing transaction.
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
 sqlite.exec(`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);
  INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'ana@a.test','Ana'),(2,2,'carla@i.test','Carla');
  INSERT INTO payment_methods(household_id,key,name,is_card) VALUES(1,'pix','Pix',0),(1,'cartao','Cartão',1),(2,'boleto','Boleto',0);
  INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Moradia','expense'),(102,1,'Lazer','expense'),(110,1,'Salário','income'),(201,2,'Moradia','expense');
  INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(1,1,'2026-11',101,10000),(2,1,'2026-12',101,10000);`);
 const statement=(sql)=>{let values=[];const s={bind(...v){values=v;return s;},async first(){return sqlite.prepare(sql).get(...values)??null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},execute(){return {results:sqlite.prepare(sql).all(...values)};}};return s;};
 const db={prepare:statement,async batch(list){sqlite.exec('BEGIN');try{const out=list.map(s=>s.execute());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const count=t=>sqlite.prepare(`SELECT count(*) n FROM ${t}`).get().n;
 return {sqlite,db,count};
}
let seq=0;const key=()=>`chave-teste-${String(++seq).padStart(8,'0')}`;
const commitment=(db,family,body)=>createCommitment(db,family,{kind:'payable',description:'Aluguel',amountCents:10000,dueDate:'2026-12-10',...body},TODAY);
const pay=(db,family,body)=>settleCommitment(db,family,{idempotencyKey:key(),settledOn:'2026-11-20',person:'Ana',paymentMethod:'pix',...body},TODAY);

test('pagamento integral gera exatamente uma despesa real com data efetiva, categoria e forma de pagamento',async()=>{
 const {db,sqlite,count}=fixture();const c=await commitment(db,1,{categoryId:101});
 assert.equal(count('expenses'),0);
 const r=await pay(db,1,{commitmentId:c.id,amountCents:10000});
 assert.equal(r.replayed,false);assert.equal(r.commitment.status,'settled');assert.equal(r.commitment.settledCents,10000);assert.equal(r.commitment.remainingCents,0);assert.equal(r.commitment.overdue,false);
 assert.deepEqual(r.affectedMonths,['2026-11']);assert.equal(r.settlement.entry.type,'expense');
 const e=sqlite.prepare('SELECT * FROM expenses').get();
 assert.deepEqual({household:e.household_id,amount:e.amount_cents,description:e.description,category:e.category_id,payment:e.payment_method,person:e.person,date:e.occurred_at,reference:e.reference_month,batch:e.import_batch_id,group:e.installment_group_id},
  {household:1,amount:10000,description:'Aluguel',category:101,payment:'pix',person:'Ana',date:'2026-11-20',reference:null,batch:null,group:null});
 assert.equal(r.settlement.expenseId,e.id);assert.equal(r.settlement.incomeId,null);assert.equal(count('expenses'),1);assert.equal(count('commitment_settlements'),1);
});

test('três pagamentos parciais: pendente → parcial → parcial → quitado, um lançamento por baixa e saldo derivado',async()=>{
 const {db,count}=fixture();const c=await commitment(db,1,{amountCents:10001,categoryId:102,dueDate:'2026-11-01'});
 const a=await pay(db,1,{commitmentId:c.id,amountCents:3333,settledOn:'2026-11-02'});assert.equal(a.commitment.status,'partial');assert.equal(a.commitment.remainingCents,6668);assert.equal(a.commitment.overdue,true);
 const b=await pay(db,1,{commitmentId:c.id,amountCents:3333,settledOn:'2026-11-03',paymentMethod:'cartao'});assert.equal(b.commitment.status,'partial');assert.equal(b.commitment.settlementCount,2);
 const d=await pay(db,1,{commitmentId:c.id,amountCents:3335,settledOn:'2026-11-04'});assert.equal(d.commitment.status,'settled');assert.equal(d.commitment.settledCents,10001);
 assert.equal(count('expenses'),3);
 const history=await readSettlements(db,1,new URLSearchParams('commitmentId='+c.id),TODAY);
 assert.deepEqual(history.settlements.map(s=>[s.amountCents,s.settledOn,s.entry.paymentMethod]),[[3333,'2026-11-02','pix'],[3333,'2026-11-03','cartao'],[3335,'2026-11-04','pix']]);
 assert.equal(history.commitment.status,'settled');
});

test('recebimento integral e parcial na Aurora gera receita com categoria do compromisso ou informada',async()=>{
 const {db,sqlite}=fixture();
 const full=await commitment(db,1,{kind:'receivable',description:'Freela',amountCents:50000,categoryId:110});
 const r=await pay(db,1,{commitmentId:full.id,amountCents:50000,paymentMethod:undefined});assert.equal(r.commitment.status,'settled');assert.deepEqual(r.affectedMonths,[]);assert.equal(r.settlement.entry.type,'income');assert.equal(r.settlement.expenseId,null);
 const noCategory=await commitment(db,1,{kind:'receivable',description:'Reembolso',amountCents:9000,categoryId:null});
 await assert.rejects(pay(db,1,{commitmentId:noCategory.id,amountCents:1000,paymentMethod:undefined}),e=>e.status===400&&/categoria de entrada/.test(e.message));
 const part=await pay(db,1,{commitmentId:noCategory.id,amountCents:4000,paymentMethod:undefined,categoryId:110});assert.equal(part.commitment.status,'partial');assert.equal(part.commitment.remainingCents,5000);
 assert.deepEqual(sqlite.prepare('SELECT household_id,amount_cents,category_id,description,person,occurred_at FROM incomes ORDER BY id').all().map(x=>({...x})),[
  {household_id:1,amount_cents:50000,category_id:110,description:'Freela',person:'Ana',occurred_at:'2026-11-20'},{household_id:1,amount_cents:4000,category_id:110,description:'Reembolso',person:'Ana',occurred_at:'2026-11-20'}]);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM expenses').get().n,0);
});

test('allowIncome=false bloqueia recebimentos (Ipê e Aurora desabilitada) sem gravar nada',async()=>{
 const {db,sqlite,count}=fixture();
 sqlite.exec("INSERT INTO categories(id,household_id,name,kind) VALUES(210,2,'Legado','income');INSERT INTO commitments(id,household_id,kind,description,amount_cents,due_date,category_id) VALUES(900,2,'receivable','Legado',1000,'2026-11-10',210)");
 await assert.rejects(pay(db,2,{commitmentId:900,amountCents:1000,person:'Carla',paymentMethod:undefined}),e=>e.status===403);
 const aurora=await commitment(db,1,{kind:'receivable',amountCents:1000,categoryId:110});sqlite.exec('UPDATE households SET allow_income=0 WHERE id=1');
 await assert.rejects(pay(db,1,{commitmentId:aurora.id,amountCents:1000,paymentMethod:undefined}),e=>e.status===403);
 assert.equal(count('incomes'),0);assert.equal(count('commitment_settlements'),0);
 const ipePayable=await commitment(db,2,{categoryId:201});const ok=await pay(db,2,{commitmentId:ipePayable.id,amountCents:500,person:'Carla',paymentMethod:'boleto'});assert.equal(ok.settlement.entry.type,'expense');
});

test('nunca excede o saldo; cancelado, quitado e de outra família são recusados sem gravar',async()=>{
 const {db,count}=fixture();const c=await commitment(db,1,{amountCents:10000});
 await assert.rejects(pay(db,1,{commitmentId:c.id,amountCents:10001}),e=>e.status===409&&/saldo restante/.test(e.message));
 await pay(db,1,{commitmentId:c.id,amountCents:6000});
 await assert.rejects(pay(db,1,{commitmentId:c.id,amountCents:4001}),e=>e.status===409&&/4000 centavos/.test(e.message));
 await pay(db,1,{commitmentId:c.id,amountCents:4000});
 await assert.rejects(pay(db,1,{commitmentId:c.id,amountCents:1}),e=>e.status===409&&/quitado/.test(e.message));
 const canceled=await commitment(db,1,{});await updateCommitment(db,1,{id:canceled.id,canceled:true},TODAY);
 await assert.rejects(pay(db,1,{commitmentId:canceled.id,amountCents:1}),e=>e.status===409&&/cancelado/.test(e.message));
 const partialThenCanceled=await commitment(db,1,{});await pay(db,1,{commitmentId:partialThenCanceled.id,amountCents:100});await updateCommitment(db,1,{id:partialThenCanceled.id,canceled:true},TODAY);
 await assert.rejects(pay(db,1,{commitmentId:partialThenCanceled.id,amountCents:100}),e=>e.status===409&&/cancelado/.test(e.message));
 await assert.rejects(pay(db,2,{commitmentId:c.id,amountCents:1,person:'Carla',paymentMethod:'boleto'}),e=>e.status===404);
 await assert.rejects(pay(db,1,{commitmentId:999999,amountCents:1}),e=>e.status===404);
 assert.equal(count('expenses'),3);assert.equal(count('commitment_settlements'),3);
});

test('repetir a mesma requisição devolve a baixa original e nunca cria segunda movimentação',async()=>{
 const {db,count}=fixture();const c=await commitment(db,1,{amountCents:10000,categoryId:101});
 const body={commitmentId:c.id,idempotencyKey:'repeticao-timeout-0001',amountCents:4000,settledOn:'2026-11-20',person:'Ana',paymentMethod:'pix'};
 const first=await settleCommitment(db,1,body,TODAY),second=await settleCommitment(db,1,{...body},TODAY);
 assert.equal(first.replayed,false);assert.equal(second.replayed,true);assert.equal(second.settlement.id,first.settlement.id);assert.equal(second.settlement.expenseId,first.settlement.expenseId);
 const burst=await Promise.all(Array.from({length:8},()=>settleCommitment(db,1,{...body},TODAY)));assert.ok(burst.every(r=>r.replayed&&r.settlement.id===first.settlement.id));
 assert.equal(count('expenses'),1);assert.equal(count('commitment_settlements'),1);
 for(const changed of [{amountCents:4001},{settledOn:'2026-11-21'},{paymentMethod:'cartao'},{person:'Outra'},{commitmentId:(await commitment(db,1,{})).id}])
  await assert.rejects(settleCommitment(db,1,{...body,...changed},TODAY),e=>e.status===409&&/idempotência/.test(e.message),JSON.stringify(changed));
 // Replay after the commitment became settled still returns the original (not a "settled" error).
 await settleCommitment(db,1,{...body,idempotencyKey:'quita-restante-000001',amountCents:6000},TODAY);
 const late=await settleCommitment(db,1,body,TODAY);assert.equal(late.replayed,true);assert.equal(late.commitment.status,'settled');
 // The same key belongs to the family: another family may use it independently.
 const ipe=await commitment(db,2,{categoryId:201});const other=await settleCommitment(db,2,{...body,commitmentId:ipe.id,person:'Carla',paymentMethod:'boleto'},TODAY);assert.equal(other.replayed,false);
 assert.equal(count('expenses'),3);
});

test('falha entre o lançamento e o registro da baixa reverte tudo (lote atômico)',async()=>{
 const {db,count,sqlite}=fixture();const c=await commitment(db,1,{amountCents:10000});
 const before=sqlite.prepare('SELECT seq FROM sqlite_sequence WHERE name=?').get('expenses')?.seq??0;
 // Statement 2 (settlement) fails after statement 1 (expense) succeeded inside the batch.
 const failing={...db,batch:list=>db.batch([list[0],db.prepare('INSERT INTO commitment_settlements(commitment_id) VALUES(NULL)'),list[2]])};
 await assert.rejects(pay(failing,1,{commitmentId:c.id,amountCents:5000}),/NOT NULL|constraint/i);
 // Statement 3 (invariant) fails after both inserts succeeded.
 const brokenInvariant={...db,batch:list=>db.batch([list[0],list[1],db.prepare("SELECT json('invariante forçada') AS ok")])};
 await assert.rejects(pay(brokenInvariant,1,{commitmentId:c.id,amountCents:5000}),/JSON/i);
 assert.equal(count('expenses'),0);assert.equal(count('commitment_settlements'),0);
 const ok=await pay(db,1,{commitmentId:c.id,amountCents:5000});assert.equal(ok.commitment.remainingCents,5000);assert.equal(count('expenses'),1);
 assert.ok(ok.settlement.expenseId>before);
});

test('baixa é ligada ao lançamento que criou, mesmo existindo despesa idêntica anterior não vinculada',async()=>{
 const {db,sqlite}=fixture();const c=await commitment(db,1,{amountCents:5000,description:'Duplicável',categoryId:101});
 sqlite.exec("INSERT INTO expenses(id,household_id,amount_cents,description,category_id,payment_method,person,occurred_at) VALUES(700,1,2000,'Duplicável',101,'pix','Ana','2026-11-20')");
 const r=await pay(db,1,{commitmentId:c.id,amountCents:2000});assert.notEqual(r.settlement.expenseId,700);
 await assert.rejects(pay(db,1,{commitmentId:c.id,amountCents:9999}),e=>e.status===409);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM commitment_settlements WHERE expense_id=700').get().n,0);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM expenses').get().n,2,'nenhum lançamento órfão após recusa');
});

test('validações de entrada: data futura, chave, campos de saldo do navegador, forma de pagamento, categoria e integrante',async()=>{
 const {db,count}=fixture();const c=await commitment(db,1,{categoryId:101}),free=await commitment(db,1,{categoryId:null}),rec=await commitment(db,1,{kind:'receivable',categoryId:110});
 const cases=[
  [{commitmentId:c.id,amountCents:100,settledOn:'2026-11-25'},/futura/],[{commitmentId:c.id,amountCents:100,settledOn:'2026-02-30'},/data efetiva/],
  [{commitmentId:c.id,amountCents:100,idempotencyKey:'curta'},/idempotência/],[{commitmentId:c.id,amountCents:100,idempotencyKey:'com espaço 00000000'},/idempotência/],
  [{commitmentId:c.id,amountCents:1.5},/centavos/],[{commitmentId:c.id,amountCents:'100'},/centavos/],[{commitmentId:c.id,amountCents:0},/centavos/],
  [{commitmentId:c.id,amountCents:100,remainingCents:100},/Propriedade/],[{commitmentId:c.id,amountCents:100,householdId:2},/Propriedade/],[{commitmentId:c.id,amountCents:100,description:'x'},/Propriedade/],
  [{commitmentId:c.id,amountCents:100,paymentMethod:undefined},/forma de pagamento/],[{commitmentId:c.id,amountCents:100,paymentMethod:'boleto'},/forma de pagamento/],
  [{commitmentId:c.id,amountCents:100,categoryId:102},/já possui categoria/],[{commitmentId:free.id,amountCents:100,categoryId:110},/categoria de despesa/],[{commitmentId:free.id,amountCents:100,categoryId:201},/categoria de despesa/],
  [{commitmentId:c.id,amountCents:100,person:'Carla'},/integrante/],[{commitmentId:c.id,amountCents:100,person:''},/integrante/],
  [{commitmentId:rec.id,amountCents:100,paymentMethod:'pix'},/não usam forma de pagamento/],[{commitmentId:'1',amountCents:100},/Compromisso inválido/],
 ];
 for(const [body,message]of cases)await assert.rejects(pay(db,1,body),e=>e.status===400&&message.test(e.message),JSON.stringify(body));
 const uncategorized=await pay(db,1,{commitmentId:free.id,amountCents:100});assert.equal(uncategorized.settlement.entry.categoryId,null,'conta a pagar sem categoria gera despesa sem categoria, como lançamentos manuais');
 const chosen=await pay(db,1,{commitmentId:free.id,amountCents:100,categoryId:102});assert.equal(chosen.settlement.entry.categoryId,102);
 assert.equal(count('expenses'),2);
});

test('lançamentos gerados entram no Extrato, nos orçamentos e nos alertas pela data efetiva; recebimentos não consomem orçamento',async()=>{
 const {db,count}=fixture();
 const c=await commitment(db,1,{amountCents:20000,categoryId:101,dueDate:'2026-12-10'});
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,0);
 const r=await pay(db,1,{commitmentId:c.id,amountCents:8500,settledOn:'2026-11-20'});assert.deepEqual(r.affectedMonths,['2026-11']);
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,8500,'competência = mês da data efetiva');
 assert.equal((await readBudgets(db,1,'2026-12')).budgets[0].consumedCents,0,'vencimento não define a competência');
 assert.deepEqual((await registerBudgetAlerts(db,1,'2026-11')).alerts.map(a=>[a.threshold,a.consumedCents]),[[80,8500]]);
 const statement=await readStatement(db,1,parseStatementQuery(new URLSearchParams('month=2026-11')));
 const row=statement.rows.find(i=>i.type==='expense'&&i.record.id===r.settlement.expenseId);assert.ok(row,'despesa da baixa aparece no Extrato');assert.equal(row.record.amountCents,8500);assert.equal(row.competence,'2026-11');
 const rec=await commitment(db,1,{kind:'receivable',amountCents:70000,categoryId:110});await pay(db,1,{commitmentId:rec.id,amountCents:70000,paymentMethod:undefined});
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,8500);
 const after=await readStatement(db,1,parseStatementQuery(new URLSearchParams('month=2026-11')));assert.ok(after.rows.some(i=>i.type==='income'&&i.record.amountCents===70000));
 assert.equal(count('expenses'),1);assert.equal(count('incomes'),1);
});

test('histórico: parâmetros estritos, isolamento e recebíveis ocultos sem entradas',async()=>{
 const {db,sqlite}=fixture();const c=await commitment(db,1,{});await pay(db,1,{commitmentId:c.id,amountCents:100});
 for(const q of ['','commitmentId=abc','commitmentId=1&commitmentId=2','commitmentId=1&x=1','id=1'])await assert.rejects(readSettlements(db,1,new URLSearchParams(q),TODAY),e=>e.status===400,q);
 await assert.rejects(readSettlements(db,2,new URLSearchParams('commitmentId='+c.id),TODAY),e=>e.status===404);
 const rec=await commitment(db,1,{kind:'receivable',categoryId:110});sqlite.exec('UPDATE households SET allow_income=0 WHERE id=1');
 await assert.rejects(readSettlements(db,1,new URLSearchParams('commitmentId='+rec.id),TODAY),e=>e.status===404);
 assert.equal((await readSettlements(db,1,new URLSearchParams('commitmentId='+c.id),TODAY)).settlements.length,1);
});
