import test from 'node:test';import assert from 'node:assert/strict';
import {readReports} from '../app/lib/reports-client.ts';
const scope={householdId:'2',month:'2026-11',months:12,allowIncome:false};
const payload={household:{id:2,name:'Ipê',allowIncome:false},period:{endMonth:'2026-11',months:12}};
test('consulta envia família autorizada, mês final, duração e cancelamento sem cache persistente',async()=>{const controller=new AbortController();let captured;const body=await readReports(scope,controller.signal,async(url,init)=>{captured={url,init};return Response.json(payload);});assert.deepEqual(body,payload);assert.equal(captured.url,'/api/reports?month=2026-11&months=12');assert.equal(captured.init.headers['x-household-id'],'2');assert.equal(captured.init.cache,'no-store');assert.equal(captured.init.signal,controller.signal);});
test('rejeita resposta de outra família, período ou permissão sem publicar valores',async()=>{for(const body of [{...payload,household:{...payload.household,id:1}},{...payload,household:{...payload.household,allowIncome:true}},{...payload,period:{...payload.period,months:3}},{...payload,period:{...payload.period,endMonth:'2026-10'}}])await assert.rejects(readReports(scope,undefined,async()=>Response.json(body)),/consulta mudou/);});
test('erros de rede, respostas inválidas e falhas de API são mensagens legíveis',async()=>{await assert.rejects(readReports(scope,undefined,async()=>{throw new TypeError('Failed to fetch');}),/Não foi possível/);await assert.rejects(readReports(scope,undefined,async()=>new Response('<html>failure</html>',{status:500})),/Não foi possível/);await assert.rejects(readReports(scope,undefined,async()=>Response.json({error:'Família não encontrada.'},{status:404})),/Família não encontrada/);});

test('comparação é optativa no cliente e não aceita resposta antiga como comparação válida',async()=>{
 const controller=new AbortController();let url;
 const compared={...payload,comparison:{status:'unavailable',reason:'period_before_supported_range'}};
 assert.deepEqual(await readReports({...scope,comparePrevious:true},controller.signal,async(value)=>{url=value;return Response.json(compared);}),compared);
 assert.equal(url,'/api/reports?month=2026-11&months=12&compare=previous');
 await assert.rejects(readReports({...scope,comparePrevious:true},undefined,async()=>Response.json(payload)),/comparação/);
});
