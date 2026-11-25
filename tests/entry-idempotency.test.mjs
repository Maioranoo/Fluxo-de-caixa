import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ENTRY_MESSAGES,importBatchSummary,importCreatedAfterUncertainMessage,importReplayMessage,classifyEntryResponse,endsIntent,entryIntent,entryStorageKey,isEntryKey,newEntryKey,parseStoredEntry,resetEntryIntents,sendEntry,serializeStoredEntry} from '../app/lib/entry-idempotency.ts';

const ana='a'.repeat(32),bia='b'.repeat(32);
const memoryStore=()=>{const map=new Map();return {map,getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};};

test('chave por intenção: formato aceito pelo servidor, única e com prefixo da operação',()=>{
 const keys=new Set(Array.from({length:50},()=>newEntryKey('expense')));assert.equal(keys.size,50);
 for(const key of keys){assert.match(key,/^despesa-[0-9a-f-]{36}$/);assert.ok(isEntryKey(key));}
 assert.match(newEntryKey('income'),/^receita-/);assert.match(newEntryKey('import'),/^importacao-/);assert.ok(newEntryKey('import').length<=64);
 assert.equal(isEntryKey('curta'),false);assert.equal(isEntryKey('x'.repeat(65)),false);
});

test('respostas: 201 e 200 replayed encerram a intenção; 409/503 só com código; 400 e outros 409 mantêm a chave; rede e 5xx são incertos',()=>{
 const cases=[
  [201,{expenses:[{id:1}]},'created'],[200,{replayed:true,expenses:[]},'replayed'],[200,{expenses:[]},'uncertain'],
  [409,{error:'x',code:'idempotency_conflict'},'conflict'],[409,{error:'Uma categoria mudou durante a conferência.'},'rejected'],
  [503,{error:'x',code:'idempotency_unavailable'},'unavailable'],[503,{error:'outro'},'uncertain'],
  [400,{error:'Descrição inválida.'},'rejected'],[403,{error:'Sem acesso.'},'rejected'],[500,{error:'falha'},'uncertain'],[502,null,'uncertain'],[400,null,'uncertain'],
 ];
 for(const [status,body,kind] of cases)assert.equal(classifyEntryResponse(status,body).kind,kind,`${status} ${JSON.stringify(body)}`);
 assert.deepEqual(['created','replayed','conflict','unavailable','rejected','uncertain'].map(kind=>endsIntent({kind})),[true,true,true,false,false,false]);
 assert.equal(classifyEntryResponse(503,{code:'idempotency_unavailable'}).message,ENTRY_MESSAGES.unavailable);
});

test('envio nunca lança: falha de rede e resposta ilegível viram "incerto" com a mensagem de reenvio',async()=>{
 assert.deepEqual(await sendEntry(async()=>{throw new TypeError('Failed to fetch');}),{kind:'uncertain',message:ENTRY_MESSAGES.uncertain});
 assert.equal((await sendEntry(async()=>new Response('<html>',{status:504}),ENTRY_MESSAGES.uncertainImport)).message,ENTRY_MESSAGES.uncertainImport);
 assert.equal((await sendEntry(async()=>Response.json({replayed:true,income:null},{status:200}))).kind,'replayed');
});

test('a mesma chave sobrevive a timeout, 500, 503 e erro de validação; só sucesso, repetição ou conflito renovam',()=>{
 resetEntryIntents();const store=memoryStore(),intent=entryIntent('1',ana,'expense',store);
 const first=intent.begin();intent.settle(first.key,{kind:'uncertain'},first.wasUncertain);
 for(const kind of ['uncertain','unavailable','rejected']){const next=intent.begin();assert.equal(next.key,first.key,kind);intent.settle(next.key,{kind},next.wasUncertain);}
 assert.equal(intent.recovered(),true,'a incerteza do primeiro envio continua mesmo após recusas posteriores');
 const done=intent.begin();intent.settle(done.key,{kind:'replayed'},done.wasUncertain);
 assert.notEqual(intent.begin().key,first.key,'nova intenção após confirmação');
 const conflict=entryIntent('1',ana,'income',store),a=conflict.begin();conflict.settle(a.key,{kind:'conflict'},a.wasUncertain);assert.notEqual(conflict.begin().key,a.key);
});

test('recarregamento: a chave pendente volta do armazenamento da aba, por família e pessoa, sem conteúdo do lançamento',()=>{
 resetEntryIntents();const store=memoryStore();
 const attempt=entryIntent('1',ana,'expense',store).begin();
 resetEntryIntents(); // reload: memory is gone
 const reloaded=entryIntent('1',ana,'expense',store);assert.equal(reloaded.recovered(),true);assert.equal(reloaded.begin().key,attempt.key);
 assert.notEqual(entryIntent('1',bia,'expense',store).begin().key,attempt.key,'outra pessoa na mesma aba nunca reutiliza a chave');
 assert.notEqual(entryIntent('2',ana,'expense',store).begin().key,attempt.key,'outra família também não');
 assert.notEqual(entryIntent('1',ana,'import',store).begin().key,attempt.key,'operações separadas');
 const raw=store.map.get(entryStorageKey('1',ana,'expense'));
 assert.deepEqual(Object.keys(JSON.parse(raw)).sort(),['createdAt','householdId','key','operation','uncertain','viewer']);
 assert.doesNotMatch([...store.map.values()].join(),/amount|description|person|Padaria|4590|occurredAt|rows/,'nenhum valor, descrição, pessoa, data ou linha importada');
});

test('sem identificação válida da pessoa nada é persistido; registros adulterados ou de outra pessoa são ignorados',()=>{
 resetEntryIntents();const store=memoryStore();
 entryIntent('1',undefined,'expense',store).begin();entryIntent('1','ana@example.test','income',store).begin();
 assert.equal(store.map.size,0);
 const good=serializeStoredEntry('1',ana,'expense',{key:'despesa-0000000000000001',createdAt:'2026-11-24T10:00:00Z',uncertain:true});
 assert.equal(parseStoredEntry(good,'1',ana,'expense').key,'despesa-0000000000000001');
 for(const [raw,h,v,op] of [[good,'2',ana,'expense'],[good,'1',bia,'expense'],[good,'1',ana,'income'],['{',  '1',ana,'expense'],[JSON.stringify({...JSON.parse(good),key:'curta'}),'1',ana,'expense'],[JSON.stringify({...JSON.parse(good),description:'Padaria'}),'1',ana,'expense'],[good,'1','',  'expense']])
  assert.equal(parseStoredEntry(raw,h,v,op),null);
});

test('os três fluxos de criação enviam idempotencyKey e tratam replayed, conflito e indisponibilidade',()=>{
 const dashboard=readFileSync('app/components/finance-dashboard.tsx','utf8'),imports=readFileSync('app/components/imports/import-workspace.tsx','utf8');
 assert.match(dashboard,/type: "expense", \.\.\.form, idempotencyKey: attempt\.key/);
 assert.match(dashboard,/type: "income", \.\.\.incomeForm, idempotencyKey: attempt\.key/);
 assert.match(imports,/rows, idempotencyKey: attempt\.key/);
 for(const [source,operation] of [[dashboard,'"expense"'],[dashboard,'"income"'],[imports,'"import"']])assert.match(source,new RegExp(`entryIntent\\([^)]*${operation}\\)`));
 assert.equal((dashboard.match(/intent\.settle\(attempt\.key, outcome, attempt\.wasUncertain\)/g)??[]).length,2);assert.match(imports,/intent\.settle\(attempt\.key, outcome, attempt\.wasUncertain\)/);
 assert.doesNotMatch(dashboard,/type: "(expense|income)", \.\.\.(form|incomeForm) \}\)/,'nenhum envio de criação sem chave');
});

test('importação pendente: aviso acessível, verificação sem linhas só ao escolher o arquivo, nada do arquivo no navegador',()=>{
 const imports=readFileSync('app/components/imports/import-workspace.tsx','utf8');
 assert.match(imports,/pendingImport && step === "configure" && <div className="import-alert" role="status"><b>\{ENTRY_MESSAGES\.pendingImportTitle\}<\/b><span>\{ENTRY_MESSAGES\.pendingImport\}<\/span><\/div>/);
 assert.match(imports,/entryIntent\(householdId, data\.viewerKey, "import"\)\.recovered\(\), \[householdId, data\.viewerKey, intentVersion\]/,'pendência por família e pessoa');
 assert.match(imports,/rows: \[\], idempotencyKey: attempt\.key/,'a verificação nunca leva linhas, então nunca importa');
 assert.equal((imports.match(/recoverPendingImport\(/g)??[]).length,2,'definida uma vez e chamada só ao escolher um arquivo (nunca no carregamento)');
 assert.match(imports,/if \(await recoverPendingImport\(nextFile, nextHash, extension\)\) return;/);
 assert.doesNotMatch(imports,/(session|local)Storage|indexedDB/i,'o arquivo, suas linhas e valores nunca são guardados no navegador');
 for(const message of ['pendingImport','importRecoveredDeleted','importOtherFile','importStillPending'])assert.match(imports,new RegExp(`ENTRY_MESSAGES\\.${message}\\b`));
 // A replay is the ORIGINAL operation: server summary + "seleção atual não foi aplicada", never the generic success.
 assert.match(imports,/if \(outcome\.kind === "replayed"\) \{[\s\S]{0,500}importReplayMessage\(original\.itemCount, formatMoney\(original\.totalCents\), true\)[\s\S]{0,40}return;/);
 assert.match(imports,/importReplayMessage\(original\.itemCount, formatMoney\(original\.totalCents\), false\)/,'verificação: resumo do lote original');
 assert.match(imports,/onImported\(attempt\.wasUncertain \? \{ tone: "success", message: importCreatedAfterUncertainMessage\(result\.batch\.itemCount/);
});

test('mensagens de importação: a repetição descreve o lote ORIGINAL com o resumo do servidor; resumo inválido é recusado',()=>{
 const replay=importReplayMessage(10,'R$ 550,00',true);
 assert.match(replay,/importação original/);assert.match(replay,/10 gastos, R\$ 550,00/);assert.match(replay,/a seleção atual não foi aplicada/);
 assert.doesNotMatch(importReplayMessage(1,'R$ 5,00',false),/seleção atual/);assert.match(importReplayMessage(1,'R$ 5,00',false),/1 gasto,/);
 const created=importCreatedAfterUncertainMessage(5,'R$ 150,00');assert.match(created,/esta conferência: 5 gastos, R\$ 150,00/);assert.match(created,/não poderá mais ser/);
 assert.deepEqual(importBatchSummary({id:3,itemCount:10,totalCents:55000}),{id:3,itemCount:10,totalCents:55000});
 for(const bad of [null,{},{id:0,itemCount:1,totalCents:1},{id:1,itemCount:0,totalCents:1},{id:1,itemCount:2,totalCents:'9'},{id:1.5,itemCount:2,totalCents:1}])assert.equal(importBatchSummary(bad),null);
});
