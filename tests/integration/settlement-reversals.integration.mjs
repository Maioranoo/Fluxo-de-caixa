// Real D1 (Miniflare/workerd), disposable in-memory databases only. Proves reversal atomicity, concurrency and idempotency.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {initializeLocalBackupSchema} from '../../scripts/lib/backup-local-schema.mjs';
import {settleCommitment} from '../../app/lib/server/commitment-settlements.ts';
import {reverseSettlement} from '../../app/lib/server/settlement-reversals.ts';
import {createCommitment,readCommitments} from '../../app/lib/server/commitments.ts';
import {readBudgets} from '../../app/lib/server/budgets.ts';
import {createBackup,restoreIntoEmptyLocalDatabase} from '../../app/lib/server/backup.ts';

const TODAY='2026-11-24';
let mf,db,target;
before(async()=>{
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'reversals-local-only',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-09-01',d1Databases:{DB:randomUUID(),TARGET:randomUUID()},outboundService:()=>new Response(null,{status:403})}]}));
 db=await mf.getD1Database('DB','reversals-local-only');target=await mf.getD1Database('TARGET','reversals-local-only');
 for(const d of [db,target])await initializeLocalBackupSchema(d);
 await db.batch([
  "INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0)",
  "INSERT INTO household_members(id,household_id,email,display_name) VALUES(1,1,'ana@a.test','Ana'),(2,2,'carla@i.test','Carla')",
  "INSERT INTO payment_methods(household_id,key,name) VALUES(1,'pix','Pix'),(2,'pix','Pix')",
  "INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Moradia','expense'),(110,1,'Salário','income'),(201,2,'Moradia','expense')",
  "INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(1,1,'2026-11',101,1000000)",
 ].map(s=>db.prepare(s)));
});
after(async()=>{if(mf)await mf.dispose();});
let n=0;const key=p=>`${p}-${Date.now()}-${++n}`.slice(0,64);
const commitment=(family,body)=>createCommitment(db,family,{kind:'payable',description:'Concorrência',amountCents:100000,dueDate:'2026-11-30',categoryId:family===1?101:201,...body},TODAY);
const pay=(family,body)=>settleCommitment(db,family,{idempotencyKey:key('baixa'),settledOn:'2026-11-20',person:family===1?'Ana':'Carla',paymentMethod:'pix',...body},TODAY);
const attempt=(family,body,actor='Ana')=>reverseSettlement(db,family,actor,{idempotencyKey:key('estorno'),reason:'Correção auditável',...body},TODAY).then(r=>({ok:true,r}),e=>({ok:false,status:e.status,message:e.message}));
const reversalsOf=async id=>(await db.prepare('SELECT count(*) n FROM settlement_reversals WHERE settlement_id=?').bind(id).first()).n;
const state=async id=>(await readCommitments(db,1,new URLSearchParams('id='+id),TODAY)).commitment;

test('D1: dez estornos simultâneos da mesma baixa (chaves diferentes) — exatamente um confirmado',async()=>{
 const c=await commitment(1,{});const paid=await pay(1,{commitmentId:c.id,amountCents:40000});
 const results=await Promise.all(Array.from({length:10},()=>attempt(1,{settlementId:paid.settlement.id})));
 assert.equal(results.filter(r=>r.ok).length,1);assert.ok(results.filter(r=>!r.ok).every(r=>r.status===409&&/já foi estornada/.test(r.message)));
 assert.equal(await reversalsOf(paid.settlement.id),1);const s=await state(c.id);assert.equal(s.remainingCents,100000);assert.equal(s.reversalCount,1);
});

test('D1: a mesma requisição de estorno repetida em paralelo cria um único estorno',async()=>{
 const c=await commitment(1,{});const paid=await pay(1,{commitmentId:c.id,amountCents:25000});
 const body={settlementId:paid.settlement.id,idempotencyKey:'estorno-paralelo-mesma-01',reason:'Valor errado'};
 const results=await Promise.all(Array.from({length:12},()=>reverseSettlement(db,1,'Ana',{...body},TODAY).then(r=>({ok:true,r}),e=>({ok:false,e}))));
 assert.ok(results.every(r=>r.ok));assert.equal(results.filter(r=>!r.r.replayed).length,1);assert.equal(new Set(results.map(r=>r.r.reversal.id)).size,1);
 assert.equal(await reversalsOf(paid.settlement.id),1);
});

test('D1: estorno concorrente com nova baixa nunca deixa as baixas válidas excederem o compromisso',async()=>{
 for(let round=0;round<5;round++){
  const c=await commitment(1,{});const paid=await pay(1,{commitmentId:c.id,amountCents:100000});
  const [rev,newPay,extra]=await Promise.all([attempt(1,{settlementId:paid.settlement.id}),pay(1,{commitmentId:c.id,amountCents:100000}).then(r=>({ok:true,r}),e=>({ok:false,status:e.status})),pay(1,{commitmentId:c.id,amountCents:60000}).then(r=>({ok:true,r}),e=>({ok:false,status:e.status}))]);
  assert.equal(rev.ok,true,'o estorno sempre é aceito');
  const s=await state(c.id);assert.ok(s.settledCents<=100000,`rodada ${round}: válidas ${s.settledCents}`);
  assert.equal(s.settledCents,(newPay.ok?100000:0)+(extra.ok?60000:0));assert.ok(!(newPay.ok&&extra.ok),'nunca as duas novas baixas juntas');
  assert.ok([newPay,extra].filter(x=>!x.ok).every(x=>x.status===409));
 }
});

test('D1: falha dentro do lote não grava estorno; isolamento entre Aurora e Ipê; recebível sem entradas recusado',async()=>{
 const c=await commitment(1,{});const paid=await pay(1,{commitmentId:c.id,amountCents:10000});
 const broken={prepare:sql=>db.prepare(sql),batch:list=>db.batch([list[0],db.prepare("SELECT json('invariante forçada') AS ok")])};
 await assert.rejects(reverseSettlement(broken,1,'Ana',{settlementId:paid.settlement.id,idempotencyKey:'estorno-falha-d1-0001',reason:'Teste de rollback'},TODAY));
 assert.equal(await reversalsOf(paid.settlement.id),0);assert.equal((await state(c.id)).settledCents,10000);
 assert.equal((await attempt(2,{settlementId:paid.settlement.id},'Carla')).status,404,'Ipê não estorna baixa da Aurora');
 const ipe=await commitment(2,{});const ipePaid=await pay(2,{commitmentId:ipe.id,amountCents:5000});
 assert.equal((await attempt(1,{settlementId:ipePaid.settlement.id})).status,404,'Aurora não estorna baixa da Ipê');
 assert.equal((await attempt(2,{settlementId:ipePaid.settlement.id},'Carla')).ok,true,'Ipê estorna a própria baixa a pagar');
 const rec=await createCommitment(db,1,{kind:'receivable',description:'Freela',amountCents:30000,dueDate:'2026-11-30',categoryId:110},TODAY);
 const got=await pay(1,{commitmentId:rec.id,amountCents:30000,paymentMethod:undefined});
 await db.prepare('UPDATE households SET allow_income=0 WHERE id=1').run();
 assert.equal((await attempt(1,{settlementId:got.settlement.id})).status,403);
 await db.prepare('UPDATE households SET allow_income=1 WHERE id=1').run();
 assert.equal((await attempt(1,{settlementId:got.settlement.id})).ok,true);
});

test('D1: integridade final, orçamento só com lançamentos efetivos e backup 11 restaura estornos',async()=>{
 const over=await db.prepare(`SELECT count(*) n FROM commitments c WHERE (SELECT COALESCE(SUM(s.amount_cents),0) FROM commitment_settlements s WHERE s.commitment_id=c.id AND NOT EXISTS(SELECT 1 FROM settlement_reversals r WHERE r.settlement_id=s.id))>c.amount_cents`).first();
 assert.equal(over.n,0,'nenhum compromisso com baixas válidas acima do valor');
 assert.equal((await db.prepare('SELECT count(*) n FROM (SELECT settlement_id FROM settlement_reversals GROUP BY settlement_id HAVING count(*)>1)').first()).n,0);
 const effective=(await db.prepare(`SELECT COALESCE(SUM(e.amount_cents),0) n FROM expenses e WHERE e.household_id=1 AND e.category_id=101 AND substr(e.occurred_at,1,7)='2026-11' AND NOT EXISTS(SELECT 1 FROM commitment_settlements s JOIN settlement_reversals r ON r.settlement_id=s.id WHERE s.expense_id=e.id)`).first()).n;
 assert.equal((await readBudgets(db,1,'2026-11')).budgets[0].consumedCents,effective);
 assert.equal((await db.prepare('PRAGMA quick_check').first()).quick_check,'ok');assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 const backup=await createBackup(db);assert.equal(backup.schemaVersion,12);assert.equal(backup.counts.settlement_reversals,(await db.prepare('SELECT count(*) n FROM settlement_reversals').first()).n);
 assert.equal((await restoreIntoEmptyLocalDatabase(target,JSON.stringify(backup))).verified,true);assert.deepEqual((await createBackup(target)).snapshot,backup.snapshot);
});
