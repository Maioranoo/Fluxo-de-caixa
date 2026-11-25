import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import {
 DEFAULT_COMMITMENT_FILTERS,commitmentActions,commitmentQuery,dateSeal,isCommitmentList,isSettlementHistory,longDate,newIdempotencyKey,periodRange,
 settlementPreview,shortDate,statusLabel,statusTone,submitSettlement,findSettlementByKey,parsePendingStore,pendingStorageKey,serializePendingStore,resolvesPending,
} from '../app/lib/commitment-presentation.ts';
import {mobileActiveDestination,mobileNavigationItems} from '../app/lib/mobile-navigation.ts';

const require=createRequire(import.meta.url),mod={exports:{}};
// One bundle so the component and the privacy provider share the same React context instance.
const bundle=buildSync({stdin:{contents:"export * from './app/components/commitment-workspace.tsx';export {MobilePrivacyContext} from './app/components/mobile-value-privacy.tsx';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external',loader:{'.css':'empty'}});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,mod,mod.exports);
const privacy=mod;
const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');

const base={id:7,householdId:1,kind:'payable',description:'Aluguel de novembro',amountCents:150000,dueDate:'2026-11-05',categoryId:101,categoryName:'Moradia',iconKey:'home',colorKey:'green',canceledAt:null,createdAt:'',updatedAt:'',settledCents:40000,remainingCents:110000,settlementCount:1,status:'partial',overdue:true};
const summary={total:3,openCount:2,openRemainingCents:110000,overdueCount:1,overdueRemainingCents:110000,partialCount:1,pendingCount:1,settledCount:1,canceledCount:0};
const render=(element,hidden=false)=>renderToStaticMarkup(createElement(privacy.exports.MobilePrivacyContext.Provider,{value:{hidden,toggle(){}}},element));

test('navegação: Contas fica no menu Mais e o rodapé tem exatamente cinco destinos',()=>{
 assert.deepEqual(mobileNavigationItems.map(i=>i.label),['Resumo','Extrato','Lançar','Metas','Mais']);assert.equal(mobileActiveDestination('contas'),'mais');
});

test('linha segue o FINORA: selo de data, descrição, valor pendente em linha própria, situação e texto para leitor de tela',()=>{
 const html=render(createElement(mod.exports.CommitmentRow,{commitment:base,onOpen(){}}));
 assert.match(html,/<b>05<\/b><span>NOV<\/span>/);assert.match(html,/Aluguel de novembro/);assert.match(html,/1\.100,00/);assert.match(html,/· de R\$\s1\.500,00/);assert.match(html,/Atrasada · parcial/);
 assert.match(html,/commitments-tone-overdue/);assert.match(html,/aria-label="Aluguel de novembro, conta a pagar, vence 5 de novembro de 2026, Moradia, R\$\s1\.100,00 pendente de R\$\s1\.500,00, Atrasada · parcial"/);
 const settled=render(createElement(mod.exports.CommitmentRow,{commitment:{...base,status:'settled',overdue:false,settledCents:150000,remainingCents:0,settlementCount:2},onOpen(){}}));
 assert.match(settled,/commitments-muted[^>]*>R\$\s1\.500,00/,'encerrada mostra o valor original em cinza');assert.match(settled,/Quitada/);
});

test('modo privado não expõe valores no texto nem nos atributos acessíveis',()=>{
 const row=render(createElement(mod.exports.CommitmentRow,{commitment:base,onOpen(){}}),true),card=render(createElement(mod.exports.SummaryCard,{kind:'payable',summary}),true);
 for(const html of [row,card]){assert.doesNotMatch(html,/1\.100|1\.500|R\$\s\d/);assert.match(html,/•••|valor oculto/);}
 assert.match(card,/aria-label="a pagar: valor oculto pendente/i);
});

test('resumo usa o saldo restante do servidor e identifica atrasos',()=>{
 const html=render(createElement(mod.exports.SummaryCard,{kind:'receivable',summary}));
 assert.match(html,/A RECEBER/);assert.match(html,/commitments-summary-receivable/);assert.match(html,/1\.100,00/);assert.match(html,/2 em aberto · 1 atrasada · 1 parcial/);assert.match(html,/atrasado<\/span>/);
 assert.doesNotMatch(html,/background:var\(--green2\)/);
});

test('validação estrita das respostas: família, saldo coerente e recebíveis ocultos',()=>{
 const list={today:'2026-11-24',allowIncome:true,commitments:[base],nextCursor:null,summary:{payable:summary,receivable:summary}};
 assert.equal(isCommitmentList(list,'1'),true);assert.equal(isCommitmentList(list,'2'),false,'outra família');
 assert.equal(isCommitmentList({...list,commitments:[{...base,remainingCents:1}]},'1'),false,'restante incoerente');
 assert.equal(isCommitmentList({...list,allowIncome:false,summary:{payable:summary}},'1'),true);
 assert.equal(isCommitmentList({...list,allowIncome:false,summary:{payable:summary},commitments:[{...base,kind:'receivable'}]},'1'),false,'sem entradas não pode haver recebível');
 const settlement={id:3,commitmentId:7,kind:'payable',amountCents:40000,settledOn:'2026-11-10',expenseId:55,incomeId:null,createdAt:'',entry:{type:'expense',id:55,amountCents:40000,occurredAt:'2026-11-10',categoryId:101,paymentMethod:'pix',person:'Ana'}};
 assert.equal(isSettlementHistory({commitment:base,settlements:[settlement]},'1',7),true);
 assert.equal(isSettlementHistory({commitment:base,settlements:[settlement,{...settlement,id:4}]},'1',7),false,'histórico precisa somar o total baixado');
 assert.equal(isSettlementHistory({commitment:base,settlements:[{...settlement,entry:{...settlement.entry,type:'income'}}]},'1',7),false);
});

test('filtros geram a consulta da API: tipo, situação, período e cursor',()=>{
 assert.equal(commitmentQuery(DEFAULT_COMMITMENT_FILTERS,'2026-11-24'),'status=open');
 assert.equal(commitmentQuery({kind:'payable',status:'overdue',period:'month',dueFrom:'',dueTo:''},'2026-02-10','2026-02-01.9'),'kind=payable&status=overdue&dueFrom=2026-02-01&dueTo=2026-02-28&cursor=2026-02-01.9');
 assert.deepEqual(periodRange({...DEFAULT_COMMITMENT_FILTERS,period:'next30'},'2026-12-15'),{from:'2026-12-15',to:'2027-01-14'});
 assert.deepEqual(periodRange({...DEFAULT_COMMITMENT_FILTERS,period:'custom',dueFrom:'2026-01-01',dueTo:'x'},'2026-12-15'),{from:'2026-01-01',to:null});
 assert.equal(commitmentQuery({...DEFAULT_COMMITMENT_FILTERS,status:'all'},'2026-11-24'),'');
});

test('datas de calendário sem deslocamento de fuso',()=>{
 assert.deepEqual(dateSeal('2026-01-01'),{day:'01',month:'JAN'});assert.equal(longDate('2026-12-31'),'31 de dezembro de 2026');assert.equal(shortDate('2026-03-09'),'09/03/2026');
});

test('situação e ações oferecidas respeitam exatamente o que o backend permite',()=>{
 assert.equal(statusLabel({status:'pending',overdue:false}),'Pendente');assert.equal(statusLabel({status:'pending',overdue:true}),'Atrasada');assert.equal(statusLabel({status:'canceled',overdue:false}),'Cancelada');assert.equal(statusTone({status:'settled',overdue:false}),'settled');
 assert.deepEqual(commitmentActions(base,true),{settle:true,edit:true,cancel:true,reopen:false,remove:false},'parcial: sem excluir');
 assert.deepEqual(commitmentActions({...base,status:'pending',settledCents:0,remainingCents:150000,settlementCount:0},true),{settle:true,edit:true,cancel:true,reopen:false,remove:true});
 assert.deepEqual(commitmentActions({...base,status:'settled',settledCents:150000,remainingCents:0,settlementCount:2,overdue:false},true),{settle:false,edit:true,cancel:false,reopen:false,remove:false},'quitada: sem baixa nem cancelamento');
 assert.deepEqual(commitmentActions({...base,status:'canceled',overdue:false},true),{settle:false,edit:true,cancel:false,reopen:true,remove:false});
 assert.deepEqual(commitmentActions({...base,kind:'receivable'},false),{settle:false,edit:false,cancel:false,reopen:false,remove:false},'sem entradas: recebível só para consulta');
});

test('prévia da baixa em centavos inteiros: parcial, integral e acima do restante',()=>{
 assert.deepEqual(settlementPreview(110000,40001),{valid:true,amountCents:40001,afterCents:69999,full:false});
 assert.deepEqual(settlementPreview(110000,110000),{valid:true,amountCents:110000,afterCents:0,full:true});
 assert.deepEqual(settlementPreview(110000,110001),{valid:false,reason:'exceeds'});
 for(const v of [null,0,-1,1.5])assert.equal(settlementPreview(110000,v).valid,false);
});

test('chave de idempotência compatível com o servidor e única por tentativa lógica',()=>{
 const keys=new Set(Array.from({length:50},()=>newIdempotencyKey()));assert.equal(keys.size,50);
 for(const key of keys)assert.match(key,/^[0-9A-Za-z_-]{16,64}$/);
});

const settlementPayload=(replayed)=>({replayed,affectedMonths:['2026-11'],commitment:{...base,settledCents:80000,remainingCents:70000,settlementCount:2},settlement:{id:9,commitmentId:7,kind:'payable',amountCents:40000,settledOn:'2026-11-20',expenseId:60,incomeId:null,createdAt:'',entry:{type:'expense',id:60,amountCents:40000,occurredAt:'2026-11-20',categoryId:101,paymentMethod:'pix',person:'Ana'}}});
const respond=(status,body)=>async(url,init)=>{respond.calls.push({url,init});return new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'content-type':'application/json'}});};
respond.calls=[];
test('envio da baixa: confirmada, repetida, recusada, conflito de chave e resultados incertos',async()=>{
 const body={commitmentId:7,idempotencyKey:'baixa-teste-0000000001',amountCents:40000,settledOn:'2026-11-20',person:'Ana',paymentMethod:'pix'};
 const ok=await submitSettlement(respond(201,settlementPayload(false)),'1',body,base);assert.equal(ok.kind,'confirmed');assert.deepEqual(ok.affectedMonths,['2026-11']);
 const sent=respond.calls.at(-1);assert.equal(sent.url,'/api/commitments/settlements');assert.equal(sent.init.headers['x-household-id'],'1');assert.deepEqual(JSON.parse(sent.init.body),body,'o corpo (com a mesma chave) é enviado sem alteração');
 assert.equal((await submitSettlement(respond(200,settlementPayload(true)),'1',body,base)).kind,'replayed');
 const rejected=await submitSettlement(respond(409,{error:'O valor excede o saldo restante deste compromisso (100 centavos).'}),'1',body,base);assert.deepEqual([rejected.kind,rejected.status,rejected.keyConflict],['rejected',409,false]);
 assert.equal((await submitSettlement(respond(409,{error:'Esta chave de idempotência já foi usada em outra baixa com dados diferentes.'}),'1',body,base)).keyConflict,true);
 assert.equal((await submitSettlement(respond(403,{error:'Contas a receber não estão habilitadas para esta família.'}),'1',body,base)).kind,'rejected');
 for(const fetcher of [respond(500,{error:'x'}),respond(502,'<html>'),respond(201,'não é json'),respond(201,settlementPayload(true)),respond(200,settlementPayload(false)),respond(201,{...settlementPayload(false),settlement:{...settlementPayload(false).settlement,commitmentId:8}}),async()=>{throw new TypeError('network');}])
  assert.equal((await submitSettlement(fetcher,'1',body,base)).kind,'uncertain');
 const slow=(url,init)=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason)));
 const keepAlive=setInterval(()=>{},10);// AbortSignal.timeout timers do not keep Node alive on their own.
 const timedOut=await submitSettlement(slow,'1',body,base,30).finally(()=>clearInterval(keepAlive));assert.equal(timedOut.kind,'uncertain','timeout nunca é tratado como falha definitiva');assert.match(timedOut.message,/mesma operação será reaproveitada/);
});

test('operação sem confirmação: armazenamento por família, validação estrita e marca na lista',()=>{
 const body={commitmentId:7,idempotencyKey:'baixa-pendente-000000001',amountCents:40000,settledOn:'2026-11-20',person:'Ana',paymentMethod:'pix'};
 const op={commitmentId:7,kind:'payable',key:body.idempotencyKey,body,createdAt:'2026-11-24T12:00:00Z'};
 const ana='a'.repeat(32),bia='b'.repeat(32);
 assert.equal(pendingStorageKey('1',ana),'ff-commitment-pending:1:'+ana);assert.notEqual(pendingStorageKey('1',ana),pendingStorageKey('1',bia));
 const raw=serializePendingStore('1',ana,{7:op});assert.deepEqual(parsePendingStore(raw,'1',ana),{7:op});
 assert.deepEqual(parsePendingStore(raw,'2',ana),{},'outra família nunca reaproveita a operação');
 assert.deepEqual(parsePendingStore(raw,'1',bia),{},'outra pessoa no mesmo navegador nunca vê nem reenvia a operação');
 for(const viewer of ['','curto','A'.repeat(32),undefined])assert.deepEqual(parsePendingStore(raw,'1',viewer),{},'sem identificação válida, nada é lido do armazenamento');
 for(const bad of [null,'','{',JSON.stringify({householdId:'1',pending:{7:op}}),JSON.stringify({householdId:'1',viewer:ana,pending:{7:{...op,key:'curta'}}}),JSON.stringify({householdId:'1',viewer:ana,pending:{8:op}}),JSON.stringify({householdId:'1',viewer:ana,pending:{7:{...op,body:{...body,idempotencyKey:'outra-chave-0000000001'}}}})])
  assert.deepEqual(parsePendingStore(bad,'1',ana),{},String(bad).slice(0,40));
 const row=render(createElement(mod.exports.CommitmentRow,{commitment:base,pending:true,onOpen(){}}));assert.match(row,/Confirmação pendente/);assert.match(row,/confirmação pendente"/);
 const settlement={id:3,idempotencyKey:body.idempotencyKey};assert.equal(findSettlementByKey([{id:2,idempotencyKey:'x'},settlement],body.idempotencyKey),settlement);assert.equal(findSettlementByKey([{id:2}],body.idempotencyKey),null);
});

test('pendência só termina com resultado inequívoco: "não encontrada" e recusas de reenvio não liberam nova operação',()=>{
 const ok={kind:'confirmed'},replay={kind:'replayed'},uncertain={kind:'uncertain',message:''},rejected=status=>({kind:'rejected',status,message:'x',keyConflict:false});
 assert.equal(resolvesPending(ok,true),true);assert.equal(resolvesPending(replay,true),true);
 assert.equal(resolvesPending(uncertain,false),false);assert.equal(resolvesPending(uncertain,true),false);
 for(const status of [400,403,409])assert.equal(resolvesPending(rejected(status),true),false,`4xx ${status} num reenvio mantém a pendência`);
 assert.equal(resolvesPending(rejected(404),true),true,'compromisso inexistente: a original nunca poderá ser gravada');
 for(const status of [400,403,409])assert.equal(resolvesPending(rejected(status),false),true,'recusa da única requisição com a chave é definitiva');
});
