// Real D1 (Miniflare/workerd), disposable in-memory databases only. Proves atomicity, concurrency and idempotency.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {initializeLocalBackupSchema} from '../../scripts/lib/backup-local-schema.mjs';
import {settleCommitment} from '../../app/lib/server/commitment-settlements.ts';
import {createCommitment,updateCommitment} from '../../app/lib/server/commitments.ts';
import {readBudgets} from '../../app/lib/server/budgets.ts';
import {registerBudgetAlerts} from '../../app/lib/server/budget-alerts.ts';
import {createBackup,restoreIntoEmptyLocalDatabase} from '../../app/lib/server/backup.ts';

const TODAY='2026-11-24';
let mf,db,target;
before(async()=>{
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'settlements-local-only',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-09-01',d1Databases:{DB:randomUUID(),TARGET:randomUUID()},outboundService:()=>new Response(null,{status:403})}]}));
 db=await mf.getD1Database('DB','settlements-local-only');target=await mf.getD1Database('TARGET','settlements-local-only');
 for(const d of [db,target])await initializeLocalBackupSchema(d);
 await db.batch([
  "INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0)",
  "INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'ana@a.test','Ana'),(2,2,'carla@i.test','Carla')",
  "INSERT INTO payment_methods(household_id,key,name) VALUES(1,'pix','Pix'),(2,'pix','Pix')",
  "INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Moradia','expense'),(110,1,'Salário','income'),(201,2,'Moradia','expense')",
  "INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(1,1,'2026-11',101,100000)",
 ].map(s=>db.prepare(s)));
});
after(async()=>{if(mf)await mf.dispose();});
const counts=async()=>db.prepare('SELECT (SELECT count(*) FROM expenses) expenses,(SELECT count(*) FROM incomes) incomes,(SELECT count(*) FROM commitment_settlements) settlements').first();
const settled=async id=>(await db.prepare('SELECT COALESCE(SUM(amount_cents),0) n FROM commitment_settlements WHERE commitment_id=?').bind(id).first()).n;
const attempt=(family,body)=>settleCommitment(db,family,{settledOn:'2026-11-20',person:family===1?'Ana':'Carla',paymentMethod:'pix',...body},TODAY).then(r=>({ok:true,r}),e=>({ok:false,status:e.status,message:e.message}));
const commitment=(family,body)=>createCommitment(db,family,{kind:'payable',description:'Concorrência',amountCents:10000,dueDate:'2026-11-30',...body},TODAY);

test('D1: dez baixas simultâneas de 40% — exatamente duas confirmadas, saldo nunca excedido',async()=>{
 const c=await commitment(1,{categoryId:101}),start=await counts();
 const results=await Promise.all(Array.from({length:10},(_,n)=>attempt(1,{commitmentId:c.id,idempotencyKey:`concorrencia-a-${String(n).padStart(6,'0')}`,amountCents:4000})));
 const ok=results.filter(r=>r.ok),refused=results.filter(r=>!r.ok);
 assert.equal(ok.length,2);assert.equal(refused.length,8);assert.ok(refused.every(r=>r.status===409),JSON.stringify(refused.map(r=>r.message)));
 assert.equal(await settled(c.id),8000);const end=await counts();assert.equal(end.expenses-start.expenses,2);assert.equal(end.settlements-start.settlements,2);
});

test('D1: vinte baixas simultâneas de valores mistos preenchem o saldo exatamente, sem exceder',async()=>{
 const c=await commitment(1,{amountCents:10000}),start=await counts();
 const amounts=[3000,2500,2500,2000,1500,1000,1000,1000,700,500,300,300,200,100,100,100,50,50,50,50];
 const results=await Promise.all(amounts.map((amountCents,n)=>attempt(1,{commitmentId:c.id,idempotencyKey:`concorrencia-b-${String(n).padStart(6,'0')}`,amountCents})));
 const total=results.filter(r=>r.ok).reduce((s,r)=>s+r.r.settlement.amountCents,0);
 assert.ok(total<=10000);assert.equal(await settled(c.id),total);
 const end=await counts();assert.equal(end.expenses-start.expenses,results.filter(r=>r.ok).length);
 assert.ok(results.filter(r=>!r.ok).every(r=>r.status===409));
});

test('D1: a mesma requisição repetida em paralelo cria uma única baixa e uma única despesa',async()=>{
 const c=await commitment(1,{categoryId:101}),start=await counts();
 const body={commitmentId:c.id,idempotencyKey:'mesma-chave-paralela-01',amountCents:2500};
 const results=await Promise.all(Array.from({length:12},()=>attempt(1,body)));
 assert.ok(results.every(r=>r.ok));assert.equal(results.filter(r=>!r.r.replayed).length,1);assert.equal(new Set(results.map(r=>r.r.settlement.id)).size,1);
 const end=await counts();assert.equal(end.expenses-start.expenses,1);assert.equal(end.settlements-start.settlements,1);
 // Same key, different payloads in parallel: one wins, the rest are replays or 409 conflicts.
 const c2=await commitment(1,{});const mixed=await Promise.all([2000,2000,3000,4000].map(amountCents=>attempt(1,{commitmentId:c2.id,idempotencyKey:'mesma-chave-divergente1',amountCents})));
 assert.equal(mixed.filter(r=>r.ok&&!r.r.replayed).length,1);assert.ok(mixed.filter(r=>!r.ok).every(r=>r.status===409));assert.equal(await settled(c2.id),mixed.find(r=>r.ok&&!r.r.replayed).r.settlement.amountCents);
});

test('D1: falha dentro do lote (após inserir o lançamento) não deixa despesa nem baixa',async()=>{
 const c=await commitment(1,{}),start=await counts();
 const failing={prepare:sql=>db.prepare(sql),batch:list=>db.batch([list[0],db.prepare('INSERT INTO commitment_settlements(commitment_id) VALUES(NULL)'),list[2]])};
 await assert.rejects(settleCommitment(failing,1,{commitmentId:c.id,idempotencyKey:'falha-no-meio-000001',amountCents:5000,settledOn:'2026-11-20',person:'Ana',paymentMethod:'pix'},TODAY));
 const broken={prepare:sql=>db.prepare(sql),batch:list=>db.batch([list[0],list[1],db.prepare("SELECT json('invariante forçada') AS ok")])};
 await assert.rejects(settleCommitment(broken,1,{commitmentId:c.id,idempotencyKey:'falha-no-fim-0000001',amountCents:5000,settledOn:'2026-11-20',person:'Ana',paymentMethod:'pix'},TODAY));
 assert.deepEqual(await counts(),start);assert.equal(await settled(c.id),0);
 const retry=await attempt(1,{commitmentId:c.id,idempotencyKey:'falha-no-meio-000001',amountCents:5000});assert.ok(retry.ok);assert.equal(retry.r.replayed,false,'repetir após falha registra uma única vez');
});

test('D1: baixas concorrentes com cancelamento e entre famílias permanecem consistentes e isoladas',async()=>{
 const c=await commitment(1,{});const ipe=await commitment(2,{categoryId:201});
 const [cancel,...rest]=await Promise.all([updateCommitment(db,1,{id:c.id,canceled:true},TODAY),
  ...Array.from({length:4},(_,n)=>attempt(1,{commitmentId:c.id,idempotencyKey:`cancelamento-${String(n).padStart(8,'0')}`,amountCents:1000})),
  ...Array.from({length:4},(_,n)=>attempt(2,{commitmentId:ipe.id,idempotencyKey:`familia-ipe-${String(n).padStart(8,'0')}`,amountCents:2500})),
  attempt(2,{commitmentId:c.id,idempotencyKey:'familia-errada-000001',amountCents:1})]);
 assert.equal(cancel.status,'canceled');
 const aurora=rest.slice(0,4),ipeResults=rest.slice(4,8),cross=rest[8];
 assert.ok(aurora.every(r=>r.ok||r.status===409));assert.equal(await settled(c.id),aurora.filter(r=>r.ok).length*1000);
 assert.equal(ipeResults.filter(r=>r.ok).length,4);assert.equal(await settled(ipe.id),10000);
 assert.equal(cross.ok,false);assert.equal(cross.status,404);
 assert.equal((await attempt(1,{commitmentId:c.id,idempotencyKey:'apos-cancelar-000001',amountCents:1})).status,409);
 const rec=await createCommitment(db,1,{kind:'receivable',description:'Freela',amountCents:9000,dueDate:'2026-11-30',categoryId:110},TODAY);
 const received=await Promise.all(Array.from({length:5},(_,n)=>attempt(1,{commitmentId:rec.id,idempotencyKey:`recebimento-${String(n).padStart(8,'0')}`,amountCents:3000,paymentMethod:undefined})));
 assert.equal(received.filter(r=>r.ok).length,3);assert.equal((await db.prepare('SELECT COALESCE(SUM(amount_cents),0) n FROM incomes WHERE household_id=1').first()).n,9000);
});

test('D1: integridade final, orçamentos/alertas refletem pagamentos e backup 11 restaura as baixas',async()=>{
 const orphans=await db.prepare(`SELECT
   (SELECT count(*) FROM expenses e WHERE NOT EXISTS(SELECT 1 FROM commitment_settlements s WHERE s.expense_id=e.id)) expenses,
   (SELECT count(*) FROM incomes i WHERE NOT EXISTS(SELECT 1 FROM commitment_settlements s WHERE s.income_id=i.id)) incomes,
   (SELECT count(*) FROM commitments c WHERE (SELECT COALESCE(SUM(amount_cents),0) FROM commitment_settlements s WHERE s.commitment_id=c.id)>c.amount_cents) over`).first();
 assert.deepEqual(orphans,{expenses:0,incomes:0,over:0},'todo lançamento desta base veio de uma baixa; nenhuma baixa excede o compromisso');
 assert.equal((await db.prepare('PRAGMA quick_check').first()).quick_check,'ok');assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 const consumed=(await db.prepare("SELECT COALESCE(SUM(amount_cents),0) n FROM expenses WHERE household_id=1 AND category_id=101 AND substr(occurred_at,1,7)='2026-11'").first()).n;
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,consumed);
 const alerts=await registerBudgetAlerts(db,1,'2026-11');assert.ok(Array.isArray(alerts.alerts));
 const backup=await createBackup(db);assert.equal(backup.schemaVersion,12);assert.equal(backup.counts.commitment_settlements,(await counts()).settlements);assert.equal(backup.counts.expenses,(await counts()).expenses);
 assert.equal((await restoreIntoEmptyLocalDatabase(target,JSON.stringify(backup))).verified,true);
 assert.deepEqual((await createBackup(target)).snapshot,backup.snapshot);
});
