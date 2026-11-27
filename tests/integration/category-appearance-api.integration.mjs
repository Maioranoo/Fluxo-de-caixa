// Explicit opt-in local integration test: fixed loopback URL + guarded synthetic worktree.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {guardLocalEnvironment} from '../../tooling/finora-local/settings.mjs';
guardLocalEnvironment();
const origin='http://127.0.0.1:5174',created=[];let original;
async function get(family){const r=await fetch(origin+'/api/finance?month=2026-11',{headers:{'x-household-id':String(family)}});assert.equal(r.status,200);const d=await r.json();assert.equal(d.household.id,family);assert.match(d.household.name,/^TESTE — Família/);return d;}
async function write(family,method,body){const r=await fetch(origin+'/api/finance',{method,headers:{'x-household-id':String(family),'content-type':'application/json',origin},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};}
before(async()=>{original=await Promise.all([get(1),get(2)]);assert.deepEqual(original.map(d=>d.household.allowIncome),[true,false]);assert.ok(original.every(d=>d.categories.every(c=>c.iconKey===null&&c.colorKey===null)));});
after(async()=>{
 for(const [family,id] of created){const r=await fetch(`${origin}/api/finance?type=category&id=${id}`,{method:'DELETE',headers:{'x-household-id':String(family),origin}});assert.equal(r.status,200);}
 if(original){const c=original[0].categories.find(c=>c.id===101);if(c){const r=await write(1,'PATCH',{type:'category',id:c.id,name:c.name,kind:c.kind,iconKey:c.iconKey,colorKey:c.colorKey});assert.equal(r.status,200);}const restored=await Promise.all([get(1),get(2)]);for(let i=0;i<2;i++){assert.deepEqual(restored[i].categories,original[i].categories);assert.deepEqual(restored[i].expenses,original[i].expenses);assert.deepEqual(restored[i].incomes,original[i].incomes);}}
});

test('API persiste escolhas próprias por família, ignora householdId do corpo e mantém nomes únicos por família',async()=>{
 const name='Teste infraestrutura visual';
 for(const [family,iconKey,colorKey] of [[1,'home','green'],[2,'food','red']]){const r=await write(family,'POST',{type:'category',name,kind:'expense',iconKey,colorKey,householdId:family===1?2:1});assert.equal(r.status,201);created.push([family,r.body.category.id]);assert.equal(r.body.category.iconKey,iconKey);assert.equal(r.body.category.colorKey,colorKey);const other=await get(family===1?2:1);assert.ok(!other.categories.some(c=>c.id===r.body.category.id));}
 const a=await get(1),b=await get(2);assert.equal(a.categories.find(c=>c.name===name).iconKey,'home');assert.equal(b.categories.find(c=>c.name===name).iconKey,'food');assert.equal((await write(1,'POST',{type:'category',name,kind:'expense',iconKey:'home'})).status,409);
});
test('API rejeita chaves inválidas, sem mutação, e preserva allowIncome e validação de nomes',async()=>{
 const before=await get(1);
 for(const appearance of [{iconKey:'unknown'},{colorKey:'#176a52'},{iconKey:3},{colorKey:'url(evil)'},{iconKey:''}])assert.equal((await write(1,'POST',{type:'category',name:'Teste inválido',kind:'expense',...appearance})).status,400);
 assert.equal((await write(1,'POST',{type:'category',name:'X'.repeat(61),kind:'expense',iconKey:'home'})).status,400);
 assert.equal((await write(2,'POST',{type:'category',name:'Receita não permitida',kind:'income',iconKey:'home',colorKey:'green'})).status,403);
 assert.deepEqual((await get(1)).categories,before.categories);
});
test('PATCH omitido preserva escolhas, null limpa, categorias vinculadas mantêm tipo e outra família não edita',async()=>{
 const c=original[0].categories.find(c=>c.id===101),body={type:'category',id:c.id,name:c.name,kind:c.kind};
 assert.equal((await write(1,'PATCH',{...body,iconKey:'home',colorKey:'green'})).status,200);
 const omitted=await write(1,'PATCH',body);assert.equal(omitted.body.category.iconKey,'home');assert.equal(omitted.body.category.colorKey,'green');
 const invalid=await write(1,'PATCH',{...body,iconKey:'unknown'});assert.equal(invalid.status,400);assert.equal((await get(1)).categories.find(c=>c.id===101).iconKey,'home');
 assert.equal((await write(2,'PATCH',{...body,householdId:1,iconKey:'food'})).status,404);
 assert.equal((await write(1,'PATCH',{...body,kind:'income',iconKey:'gift'})).status,409);
 const cleared=await write(1,'PATCH',{...body,iconKey:null,colorKey:null});assert.equal(cleared.status,200);assert.equal(cleared.body.category.iconKey,null);assert.equal(cleared.body.category.colorKey,null);
});
test('API continua aceitando criação antiga sem campos novos e categoria de receita válida em Aurora',async()=>{
 for(const kind of ['expense','income']){const r=await write(1,'POST',{type:'category',name:kind==='income'?'Receita infraestrutura':'Legado infraestrutura',kind});assert.equal(r.status,201);created.push([1,r.body.category.id]);assert.equal(r.body.category.iconKey,null);assert.equal(r.body.category.colorKey,null);}
});
