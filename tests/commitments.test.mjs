import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {commitmentToday,createCommitment,deleteCommitment,readCommitments,updateCommitment} from '../app/lib/server/commitments.ts';
import {readBudgets} from '../app/lib/server/budgets.ts';
import {registerBudgetAlerts} from '../app/lib/server/budget-alerts.ts';

const TODAY='2026-11-24';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
 sqlite.exec(`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);
  INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Moradia','expense'),(110,1,'Salário','income'),(201,2,'Moradia','expense'),(210,2,'Antiga receita','income');
  INSERT INTO expenses(id,household_id,category_id,amount_cents,occurred_at) VALUES(1,1,101,8000,'2026-11-05'),(2,2,201,5000,'2026-11-06');
  INSERT INTO incomes(id,household_id,category_id,amount_cents,description,person,occurred_at) VALUES(1,1,110,500000,'Salário','Ana','2026-11-05');
  INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(1,1,'2026-11',101,10000),(2,2,'2026-11',NULL,10000);`);
 const db={prepare(sql){let values=[];return {bind(...v){values=v;return this;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async first(){return sqlite.prepare(sql).get(...values)??null;}};}};
 const count=()=>sqlite.prepare('SELECT count(*) n FROM commitments').get().n;
 return {db,sqlite,count};
}
const create=(db,family,body)=>createCommitment(db,family,{kind:'payable',description:'Conta de luz',amountCents:15000,dueDate:TODAY,...body},TODAY);
const list=(db,family,query='')=>readCommitments(db,family,new URLSearchParams(query),TODAY);
const settle=(sqlite,commitment,cents,key,entry)=>{const c=sqlite.prepare('SELECT household_id,kind FROM commitments WHERE id=?').get(commitment);
 sqlite.prepare(`INSERT INTO commitment_settlements(commitment_id,household_id,kind,idempotency_key,amount_cents,settled_on,${c.kind==='payable'?'expense_id':'income_id'}) VALUES(?,?,?,?,?,?,?)`).run(commitment,c.household_id,c.kind,key,cents,TODAY,entry);};

test('Aurora registra contas a pagar e a receber com categorias compatíveis; Ipê só a pagar',async()=>{
 const {db,count}=fixture();
 const payable=await create(db,1,{categoryId:101});assert.equal(payable.kind,'payable');assert.equal(payable.categoryName,'Moradia');assert.equal(payable.status,'pending');assert.equal(payable.settledCents,0);assert.equal(payable.remainingCents,15000);
 const receivable=await create(db,1,{kind:'receivable',description:'Freela',amountCents:250000,categoryId:110});assert.equal(receivable.kind,'receivable');assert.equal(receivable.categoryName,'Salário');
 const ipe=await create(db,2,{categoryId:201});assert.equal(ipe.householdId,2);
 const noCategory=await create(db,2,{categoryId:null});assert.equal(noCategory.categoryId,null);
 await assert.rejects(create(db,2,{kind:'receivable'}),e=>e.status===403&&/receber não estão habilitadas/.test(e.message));
 await assert.rejects(create(db,2,{kind:'receivable',categoryId:210}),e=>e.status===403);
 assert.equal(count(),4);
});

test('valores, datas, descrições, tipos e propriedades inválidas são rejeitados sem gravar',async()=>{
 const {db,count}=fixture();
 for(const amountCents of [0,-1,1.5,'1500',99999999999+1,Number.NaN,null,Number.MAX_SAFE_INTEGER+1])await assert.rejects(create(db,1,{amountCents}),e=>e.status===400,String(amountCents));
 for(const dueDate of ['2026-02-30','2026-13-01','1999-12-31','2201-01-01','24/11/2026','2026-11-24T00:00:00Z','',null,20261124])await assert.rejects(create(db,1,{dueDate}),e=>e.status===400,String(dueDate));
 for(const description of ['','   ','a'.repeat(161),'Conta‮',123,null])await assert.rejects(create(db,1,{description}),e=>e.status===400);
 for(const kind of ['expense','PAYABLE',null,1])await assert.rejects(create(db,1,{kind}),e=>e.status===400);
 await assert.rejects(create(db,1,{householdId:2}),e=>e.status===400);await assert.rejects(create(db,1,{status:'settled'}),e=>e.status===400);await assert.rejects(create(db,1,{settledCents:100}),e=>e.status===400);
 assert.equal((await create(db,1,{amountCents:99999999999,description:'  Conta   anual  '})).description,'Conta anual');
 assert.equal(count(),1);
});

test('categorias incompatíveis, de outra família ou inexistentes são rejeitadas',async()=>{
 const {db,count}=fixture();
 for(const [family,body]of [[1,{categoryId:110}],[1,{kind:'receivable',categoryId:101}],[1,{categoryId:201}],[1,{kind:'receivable',categoryId:210}],[2,{categoryId:101}],[1,{categoryId:999}],[1,{categoryId:0}],[1,{categoryId:'101'}]])
  await assert.rejects(create(db,family,body),e=>e.status===400,JSON.stringify(body));
 assert.equal(count(),0);
});

test('vencimentos passados, atuais e futuros: situação, atraso e filtros',async()=>{
 const {db}=fixture();
 const past=await create(db,1,{description:'Passada',dueDate:'2026-11-23'}),current=await create(db,1,{description:'Hoje',dueDate:TODAY}),future=await create(db,1,{description:'Futura',dueDate:'2026-12-10'});
 const receivable=await create(db,1,{kind:'receivable',description:'A receber atrasado',dueDate:'2026-10-01',categoryId:110});
 assert.equal(past.overdue,true);assert.equal(current.overdue,false);assert.equal(future.overdue,false);
 const all=await list(db,1);assert.deepEqual(all.commitments.map(c=>c.id),[receivable.id,past.id,current.id,future.id]);assert.equal(all.today,TODAY);assert.equal(all.allowIncome,true);assert.equal(all.nextCursor,null);
 assert.deepEqual((await list(db,1,'status=overdue')).commitments.map(c=>c.id),[receivable.id,past.id]);
 assert.deepEqual((await list(db,1,'status=overdue&kind=payable')).commitments.map(c=>c.id),[past.id]);
 assert.deepEqual((await list(db,1,'kind=receivable')).commitments.map(c=>c.id),[receivable.id]);
 assert.deepEqual((await list(db,1,`dueFrom=${TODAY}&dueTo=${TODAY}`)).commitments.map(c=>c.id),[current.id]);
 assert.deepEqual((await list(db,1,'dueFrom=2026-11-24')).commitments.map(c=>c.id),[current.id,future.id]);
 assert.deepEqual((await list(db,1,'status=settled')).commitments,[]);
 assert.equal((await readCommitments(db,1,new URLSearchParams('id='+past.id),'2026-11-01')).commitment.overdue,false);
 for(const query of ['status=paid','kind=x','dueFrom=2026-02-30','dueFrom=2026-12-01&dueTo=2026-11-01','limit=0','limit=101','limit=abc','cursor=x','cursor=2026-11-24.0','month=2026-11','kind=payable&kind=receivable','id=1&kind=payable','id=abc'])
  await assert.rejects(list(db,1,query),e=>e.status===400,query);
 assert.match(commitmentToday(new Date('2026-11-25T02:30:00Z')),/^2026-11-24$/);
});

test('paginação por cursor percorre vencimentos sem repetir nem pular',async()=>{
 const {db}=fixture();const ids=[];
 for(const [n,day]of ['05','05','05','12','12','20','28'].entries())ids.push((await create(db,1,{description:'Conta '+n,dueDate:'2026-12-'+day})).id);
 const seen=[];let cursor=null,pages=0;
 do{const page=await list(db,1,'limit=3'+(cursor?'&cursor='+cursor:''));seen.push(...page.commitments.map(c=>c.id));cursor=page.nextCursor;pages++;}while(cursor);
 assert.deepEqual(seen,ids);assert.equal(pages,3);
});

test('isolamento: outra família não lê, edita nem exclui; receitas ocultas quando a família não permite',async()=>{
 const {db,sqlite}=fixture();const aurora=await create(db,1,{categoryId:101});
 assert.deepEqual((await list(db,2)).commitments,[]);
 await assert.rejects(readCommitments(db,2,new URLSearchParams('id='+aurora.id),TODAY),e=>e.status===404);
 await assert.rejects(updateCommitment(db,2,{id:aurora.id,amountCents:1},TODAY),e=>e.status===404);
 await assert.rejects(deleteCommitment(db,2,aurora.id),e=>e.status===404);
 await assert.rejects(updateCommitment(db,1,{id:aurora.id,categoryId:201},TODAY),e=>e.status===400);
 const receivable=await create(db,1,{kind:'receivable',categoryId:110});
 sqlite.exec('UPDATE households SET allow_income=0 WHERE id=1');
 assert.deepEqual((await list(db,1)).commitments.map(c=>c.id),[aurora.id]);assert.equal((await list(db,1)).allowIncome,false);
 await assert.rejects(list(db,1,'kind=receivable'),e=>e.status===403);
 await assert.rejects(readCommitments(db,1,new URLSearchParams('id='+receivable.id),TODAY),e=>e.status===404);
 await assert.rejects(updateCommitment(db,1,{id:receivable.id,description:'x'},TODAY),e=>e.status===403);
 await assert.rejects(deleteCommitment(db,1,receivable.id),e=>e.status===403);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM commitments WHERE id=?').get(receivable.id).n,1);
});

test('edição parcial, cancelamento e tipo imutável',async()=>{
 const {db}=fixture();const c=await create(db,1,{categoryId:101});
 const edited=await updateCommitment(db,1,{id:c.id,description:'Luz de dezembro',dueDate:'2026-12-10',amountCents:16000},TODAY);
 assert.equal(edited.description,'Luz de dezembro');assert.equal(edited.dueDate,'2026-12-10');assert.equal(edited.amountCents,16000);assert.equal(edited.categoryId,101);
 assert.equal((await updateCommitment(db,1,{id:c.id,categoryId:null},TODAY)).categoryId,null);
 const canceled=await updateCommitment(db,1,{id:c.id,canceled:true},TODAY);assert.equal(canceled.status,'canceled');assert.ok(canceled.canceledAt);
 assert.equal((await updateCommitment(db,1,{id:c.id,canceled:true},TODAY)).canceledAt,canceled.canceledAt);
 assert.deepEqual((await list(db,1,'status=canceled')).commitments.map(x=>x.id),[c.id]);assert.deepEqual((await list(db,1,'status=open')).commitments,[]);
 assert.equal((await updateCommitment(db,1,{id:c.id,canceled:false},TODAY)).status,'pending');
 await assert.rejects(updateCommitment(db,1,{id:c.id,kind:'receivable'},TODAY),e=>e.status===400&&/tipo/.test(e.message));
 for(const body of [{id:c.id},{id:c.id,canceled:'sim'},{id:c.id,amountCents:0},{id:c.id,dueDate:'2026-02-29'},{id:c.id,householdId:2},{id:'1',description:'x'},{description:'x'}])await assert.rejects(updateCommitment(db,1,body,TODAY),e=>e.status===400,JSON.stringify(body));
 await assert.rejects(updateCommitment(db,1,{id:9999,description:'x'},TODAY),e=>e.status===404);
 assert.deepEqual((await deleteCommitment(db,1,c.id)),{ok:true});await assert.rejects(deleteCommitment(db,1,c.id),e=>e.status===404);
 for(const id of [null,0,-1,'1',1.5])await assert.rejects(deleteCommitment(db,1,id),e=>e.status===400);
});

test('modelo preparado para baixas parciais: saldo derivado, exclusão bloqueada e valor nunca abaixo do baixado',async()=>{
 const {db,sqlite}=fixture();const c=await create(db,1,{amountCents:10000,categoryId:101,dueDate:'2026-11-01'});
 sqlite.exec("INSERT INTO expenses(id,household_id,category_id,amount_cents,occurred_at) VALUES(50,1,101,4000,'2026-11-10'),(51,1,101,6000,'2026-11-20')");
 settle(sqlite,c.id,4000,'baixa-parcial-0001',50);
 let current=(await list(db,1)).commitments[0];assert.equal(current.status,'partial');assert.equal(current.settledCents,4000);assert.equal(current.remainingCents,6000);assert.equal(current.settlementCount,1);assert.equal(current.overdue,true);
 assert.deepEqual((await list(db,1,'status=partial')).commitments.map(x=>x.id),[c.id]);assert.deepEqual((await list(db,1,'status=open')).commitments.map(x=>x.id),[c.id]);
 await assert.rejects(updateCommitment(db,1,{id:c.id,amountCents:3999},TODAY),e=>e.status===409);
 assert.equal((await updateCommitment(db,1,{id:c.id,amountCents:4000},TODAY)).status,'settled');
 assert.equal((await updateCommitment(db,1,{id:c.id,amountCents:10000},TODAY)).status,'partial');
 settle(sqlite,c.id,6000,'baixa-parcial-0002',51);current=(await list(db,1)).commitments[0];assert.equal(current.status,'settled');assert.equal(current.remainingCents,0);assert.equal(current.overdue,false);
 await assert.rejects(deleteCommitment(db,1,c.id),e=>e.status===409&&/Cancele/.test(e.message));
 assert.throws(()=>sqlite.exec(`UPDATE commitments SET kind='receivable' WHERE id=${c.id}`),/FOREIGN KEY/);
 assert.throws(()=>sqlite.exec(`UPDATE commitments SET household_id=2 WHERE id=${c.id}`),/FOREIGN KEY/);
 assert.throws(()=>sqlite.exec('DELETE FROM expenses WHERE id=50'),/FOREIGN KEY/);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM commitments').get().n,1);
});

test('restrições do schema impedem contabilização duplicada e vínculos incompatíveis',async()=>{
 const {db,sqlite}=fixture();const payable=await create(db,1,{amountCents:10000}),receivable=await create(db,1,{kind:'receivable',categoryId:110});
 sqlite.exec("INSERT INTO expenses(id,household_id,amount_cents,occurred_at) VALUES(60,1,1000,'2026-11-10'),(61,1,1000,'2026-11-10')");settle(sqlite,payable.id,1000,'idempotente-0000001',60);
 const insert=(values)=>()=>sqlite.exec(`INSERT INTO commitment_settlements(commitment_id,household_id,kind,idempotency_key,amount_cents,settled_on,expense_id,income_id) VALUES(${values})`);
 assert.throws(insert(`${payable.id},1,'payable','idempotente-0000001',1000,'${TODAY}',61,NULL`),/UNIQUE/,'mesma chave idempotente');
 assert.throws(insert(`${payable.id},1,'payable','outra-chave-000001',1000,'${TODAY}',60,NULL`),/UNIQUE/,'mesma despesa em duas baixas');
 assert.throws(insert(`${payable.id},2,'payable','outra-chave-000002',1000,'${TODAY}',61,NULL`),/FOREIGN KEY/,'família divergente');
 assert.throws(insert(`${payable.id},1,'receivable','outra-chave-000003',1000,'${TODAY}',NULL,1`),/FOREIGN KEY/,'tipo divergente');
 assert.throws(insert(`${receivable.id},1,'receivable','outra-chave-000004',1000,'${TODAY}',61,NULL`),/CHECK/,'recebível ligado a despesa');
 assert.throws(insert(`${payable.id},1,'payable','outra-chave-000005',1000,'${TODAY}',NULL,NULL`),/CHECK/,'baixa sem lançamento');
 assert.throws(insert(`${payable.id},1,'payable','curta',1000,'${TODAY}',61,NULL`),/CHECK/,'chave curta');
 assert.throws(insert(`${payable.id},1,'payable','chave com espaço 0001',1000,'${TODAY}',61,NULL`),/CHECK/,'chave inválida');
 assert.throws(insert(`${payable.id},1,'payable','outra-chave-000006',0,'${TODAY}',61,NULL`),/CHECK/,'valor zero');
 assert.throws(insert(`${payable.id},1,'payable','outra-chave-000007',1000,'2026-02-30',61,NULL`),/CHECK/,'data inválida');
 assert.throws(()=>sqlite.exec("INSERT INTO commitments(household_id,kind,description,amount_cents,due_date) VALUES(1,'payable','x',1.5,'2026-11-24')"),/CHECK/);
 assert.throws(()=>sqlite.exec("INSERT INTO commitments(household_id,kind,description,amount_cents,due_date) VALUES(1,'payable','x',100,'2026-02-29')"),/CHECK/);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM commitment_settlements').get().n,1);
});

test('criar, editar, cancelar e excluir compromissos não altera lançamentos, saldos, orçamentos nem alertas',async()=>{
 const {db,sqlite}=fixture();
 const tables=['expenses','incomes','monthly_budgets','budget_alert_receipts','categories','households'];
 const snapshot=()=>Object.fromEntries(tables.map(t=>[t,sqlite.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all().map(r=>({...r}))]));
 const totals=()=>sqlite.prepare("SELECT (SELECT SUM(amount_cents) FROM expenses) expenses,(SELECT SUM(amount_cents) FROM incomes) incomes").get();
 const before=snapshot(),beforeTotals={...totals()},beforeBudgets=[await readBudgets(db,1,'2026-11'),await readBudgets(db,2,'2026-11')];
 // A pending payable that alone would exceed the budget must not count as consumption.
 const big=await create(db,1,{amountCents:999999,categoryId:101,dueDate:'2026-11-30'});const receivable=await create(db,1,{kind:'receivable',amountCents:777777,categoryId:110});
 const ipe=await create(db,2,{amountCents:50000,dueDate:'2026-11-10'});
 await updateCommitment(db,1,{id:big.id,amountCents:888888},TODAY);await updateCommitment(db,2,{id:ipe.id,canceled:true},TODAY);await deleteCommitment(db,1,receivable.id);
 assert.deepEqual(snapshot(),before);assert.deepEqual({...totals()},beforeTotals);
 assert.deepEqual([await readBudgets(db,1,'2026-11'),await readBudgets(db,2,'2026-11')],beforeBudgets);
 assert.deepEqual((await registerBudgetAlerts(db,1,'2026-11')).alerts.map(a=>[a.threshold,a.consumedCents]),[[80,8000]]);
 assert.deepEqual((await registerBudgetAlerts(db,2,'2026-11')).alerts,[]);
});

test('resumo cobre todo o conjunto filtrado (não só a página) usando saldos restantes, não valores originais',async()=>{
 const {db,sqlite}=fixture();
 const a=await create(db,1,{description:'Vencida parcial',amountCents:10000,dueDate:'2026-11-01'}),b=await create(db,1,{description:'Futura',amountCents:5000,dueDate:'2026-12-01'});
 const c=await create(db,1,{description:'Quitada',amountCents:3000,dueDate:'2026-11-10'}),d=await create(db,1,{description:'Cancelada',amountCents:7000,dueDate:'2026-11-12'});
 await create(db,1,{kind:'receivable',description:'A receber',amountCents:20000,dueDate:'2026-11-20',categoryId:110});
 sqlite.exec("INSERT INTO expenses(id,household_id,amount_cents,occurred_at) VALUES(90,1,4000,'2026-11-05'),(91,1,3000,'2026-11-10')");
 settle(sqlite,a.id,4000,'resumo-parcial-00001',90);settle(sqlite,c.id,3000,'resumo-quitada-00001',91);await updateCommitment(db,1,{id:d.id,canceled:true},TODAY);
 const page=await list(db,1,'kind=payable&limit=1');assert.equal(page.commitments.length,1);assert.ok(page.nextCursor);
 assert.deepEqual(page.summary.payable,{total:4,openCount:2,openRemainingCents:11000,overdueCount:1,overdueRemainingCents:6000,partialCount:1,pendingCount:1,settledCount:1,canceledCount:1});
 assert.equal(page.summary.receivable.total,0,'filtro de tipo respeitado');
 const all=await list(db,1);assert.equal(all.summary.receivable.openRemainingCents,20000);assert.equal(all.summary.receivable.overdueCount,1,'vence em 20/11, antes de hoje');assert.equal(all.summary.receivable.overdueRemainingCents,20000);
 assert.deepEqual((await list(db,1,'status=overdue')).summary.payable.openRemainingCents,6000);
 assert.equal((await list(db,1,'dueFrom=2026-12-01')).summary.payable.openRemainingCents,5000);void b;
 sqlite.exec('UPDATE households SET allow_income=0 WHERE id=1');assert.deepEqual(Object.keys((await list(db,1)).summary),['payable'],'sem entradas, o resumo omite recebíveis');
});
