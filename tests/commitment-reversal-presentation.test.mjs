import test from 'node:test';
import assert from 'node:assert/strict';
import {commitmentActions,canReverse,isSettlementHistory,newReversalKey,normalizeReversalReason,parsePendingReversals,pendingReversalStorageKey,reversalReasonError,reversalResolvesPending,serializePendingReversals,submitReversal,pendingReversalBody,isPendingViewer} from '../app/lib/commitment-presentation.ts';

const commitment={id:7,householdId:1,kind:'payable',description:'Aluguel',amountCents:100000,dueDate:'2026-11-05',categoryId:101,categoryName:'Moradia',iconKey:null,colorKey:null,canceledAt:null,createdAt:'',updatedAt:'',settledCents:0,remainingCents:100000,settlementCount:0,reversalCount:1,status:'pending',overdue:true};
const reversal={id:5,reason:'Pagamento em duplicidade',reversedBy:'Ana',reversedOn:'2026-11-24',createdAt:''};
const settlement={id:3,commitmentId:7,kind:'payable',amountCents:40000,settledOn:'2026-11-10',expenseId:55,incomeId:null,createdAt:'',idempotencyKey:'baixa-x-00000000000001',reversal,entry:{type:'expense',id:55,amountCents:40000,occurredAt:'2026-11-10',categoryId:101,paymentMethod:'pix',person:'Ana'}};
const payload=replayed=>({reversal,settlement,commitment,affectedMonths:['2026-11'],replayed});
const respond=(status,body)=>async(url,init)=>{respond.calls.push({url,init});return new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'content-type':'application/json'}});};respond.calls=[];
const body={settlementId:3,idempotencyKey:'estorno-teste-0000000001',reason:'Pagamento em duplicidade'};

test('envio do estorno: 201 confirmado, 200 repetido, 4xx recusado e todo resultado desconhecido é incerto',async()=>{
 const ok=await submitReversal(respond(201,payload(false)),'1',body,settlement);assert.equal(ok.kind,'confirmed');assert.deepEqual(ok.affectedMonths,['2026-11']);
 const sent=respond.calls.at(-1);assert.equal(sent.url,'/api/commitments/settlements/reversals');assert.deepEqual(JSON.parse(sent.init.body),body);assert.equal(sent.init.headers['x-household-id'],'1');
 assert.equal((await submitReversal(respond(200,payload(true)),'1',body,settlement)).kind,'replayed');
 const already=await submitReversal(respond(409,{error:'Esta baixa já foi estornada.'}),'1',body,settlement);assert.deepEqual([already.kind,already.alreadyReversed,already.keyConflict],['rejected',true,false]);
 assert.equal((await submitReversal(respond(409,{error:'Esta chave de idempotência já foi usada em outro estorno com dados diferentes.'}),'1',body,settlement)).keyConflict,true);
 for(const status of [400,403,404])assert.equal((await submitReversal(respond(status,{error:'x'}),'1',body,settlement)).kind,'rejected');
 const wrongSettlement={...payload(false),settlement:{...settlement,id:4}},noReversal={...payload(false),settlement:{...settlement,reversal:null}},otherFamily={...payload(false),commitment:{...commitment,householdId:2}};
 for(const fetcher of [respond(500,{error:'x'}),respond(502,'<html>'),respond(201,'{'),respond(201,payload(true)),respond(200,payload(false)),respond(201,wrongSettlement),respond(201,noReversal),respond(201,otherFamily),async()=>{throw new TypeError('network');}])
  assert.equal((await submitReversal(fetcher,'1',body,settlement)).kind,'uncertain');
 const keepAlive=setInterval(()=>{},10);
 const slow=(url,init)=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason)));
 const timedOut=await submitReversal(slow,'1',body,settlement,30).finally(()=>clearInterval(keepAlive));assert.equal(timedOut.kind,'uncertain');assert.match(timedOut.message,/nunca é registrado duas vezes/);
});

test('pendência de estorno: "não encontrado" nunca encerra; 409 "já estornada" e 404 são definitivos por haver um estorno por baixa',()=>{
 const rejected=(status,message='x')=>({kind:'rejected',status,message,keyConflict:false,alreadyReversed:/já foi estornada/.test(message)});
 assert.equal(reversalResolvesPending({kind:'confirmed'},true),true);assert.equal(reversalResolvesPending({kind:'replayed'},true),true);
 assert.equal(reversalResolvesPending({kind:'uncertain',message:''},true),false);
 for(const status of [400,403])assert.equal(reversalResolvesPending(rejected(status),true),false,`${status} num reenvio mantém a pendência`);
 assert.equal(reversalResolvesPending(rejected(409,'Esta baixa já foi estornada.'),true),true);assert.equal(reversalResolvesPending(rejected(409,'Esta chave de idempotência já foi usada'),true),false);
 assert.equal(reversalResolvesPending(rejected(404),true),true);assert.equal(reversalResolvesPending(rejected(400),false),true,'recusa da única tentativa é definitiva');
});

test('armazenamento da pendência por família e pessoa, sem a justificativa, com validação estrita',()=>{
 const ana='a'.repeat(32),bia='b'.repeat(32);
 const op={settlementId:3,commitmentId:7,key:body.idempotencyKey,reason:body.reason,createdAt:'2026-11-24T12:00:00Z'};
 const stored={settlementId:3,commitmentId:7,key:body.idempotencyKey,createdAt:op.createdAt};
 assert.equal(pendingReversalStorageKey('1',ana),'ff-reversal-pending:1:'+ana);
 const raw=serializePendingReversals('1',ana,{3:op});
 assert.doesNotMatch(raw,/duplicidade|reason/,'a justificativa nunca vai para o armazenamento do navegador');
 assert.deepEqual(parsePendingReversals(raw,'1',ana),{3:stored},'só identificadores e a chave voltam após recarregar');
 assert.equal(pendingReversalBody(op).reason,body.reason,'em memória o reenvio usa a justificativa exata');
 assert.equal(pendingReversalBody(stored),null,'após recarregar, a justificativa precisa ser digitada de novo');
 assert.deepEqual(parsePendingReversals(raw,'2',ana),{});assert.deepEqual(parsePendingReversals(raw,'1',bia),{},'outra pessoa não vê o estorno pendente');
 assert.deepEqual(parsePendingReversals(raw,'1',''),{});
 const legacy=JSON.stringify({householdId:'1',viewer:ana,pending:{3:{...stored,body:{...body}}}});
 for(const bad of [null,'{',legacy,JSON.stringify({householdId:'1',pending:{3:stored}}),JSON.stringify({householdId:'1',viewer:ana,pending:{3:{...stored,reason:'texto'}}}),serializePendingReversals('1',ana,{3:{...op,key:'curta'}}),serializePendingReversals('1',ana,{4:op})])
  assert.deepEqual(parsePendingReversals(bad,'1',ana),{},String(bad).slice(0,60));
 const keys=new Set(Array.from({length:30},()=>newReversalKey()));assert.equal(keys.size,30);for(const k of keys)assert.match(k,/^[0-9A-Za-z_-]{16,64}$/);
});

test('justificativa segue o contrato do servidor; elegibilidade exclui estornadas e recebíveis sem entradas',()=>{
 assert.equal(normalizeReversalReason('  Pagamento   em  duplicidade '),'Pagamento em duplicidade');
 assert.match(reversalReasonError('ab'),/mínimo de 3/);assert.equal(reversalReasonError('  a  b '),'','"a b" normalizado tem 3 caracteres, como no servidor');assert.match(reversalReasonError('x'.repeat(301)),/máximo 300/);assert.match(reversalReasonError('ok‮motivo'),/não permitidos/);
 assert.equal(reversalReasonError('Pagamento em duplicidade'),'');assert.equal(reversalReasonError('linha 1\nlinha 2'),'');
 assert.equal(canReverse({kind:'payable',reversal:null},false),true);assert.equal(canReverse({kind:'payable',reversal},true),false,'sem estorno de estorno');
 assert.equal(canReverse({kind:'receivable',reversal:null},false),false);assert.equal(canReverse({kind:'receivable',reversal:null},true),true);
});

test('histórico com baixa estornada: totais do compromisso somam só as válidas',()=>{
 const valid={...settlement,id:4,amountCents:20000,reversal:null,expenseId:56,entry:{...settlement.entry,id:56,amountCents:20000}};
 assert.equal(isSettlementHistory({commitment:{...commitment,settledCents:20000,remainingCents:80000,settlementCount:1,status:'partial'},settlements:[settlement,valid]},'1',7),true);
 assert.equal(isSettlementHistory({commitment:{...commitment,settledCents:60000,remainingCents:40000,settlementCount:2,status:'partial'},settlements:[settlement,valid]},'1',7),false,'estornada não pode compor o pago');
});

test('conta só com baixas estornadas não oferece exclusão (o backend preserva o histórico)',()=>{
 assert.equal(commitmentActions({...commitment,settlementCount:0,reversalCount:1},true).remove,false);
 assert.equal(commitmentActions({...commitment,settlementCount:0,reversalCount:0},true).remove,true);
 assert.equal(commitmentActions({...commitment,settlementCount:0,reversalCount:1},true).settle,true,'nova baixa correta continua disponível');
});

test('identificação opaca por pessoa: estável, distinta entre e-mails, sem revelar o e-mail e aceita pelo armazenamento',async()=>{
 const {viewerKey}=await import('../app/lib/server/viewer-key.ts');
 const ana=await viewerKey('ana@example.test'),again=await viewerKey(' ANA@example.test '),bia=await viewerKey('bia@example.test');
 assert.equal(ana,again);assert.notEqual(ana,bia);assert.match(ana,/^[0-9a-f]{32}$/);assert.doesNotMatch(ana,/ana|example/);
 assert.equal(isPendingViewer(ana),true);assert.equal(isPendingViewer('ana@example.test'),false);
});
