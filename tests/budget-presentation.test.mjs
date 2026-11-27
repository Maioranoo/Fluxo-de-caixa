import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetProgress,budgetChoices,budgetView} from '../app/lib/budget-presentation.ts';
const row={id:1,householdId:1,month:'2026-11',categoryId:null,limitCents:10000,consumedCents:8000,remainingCents:2000,reachedThresholds:[80],createdAt:'',updatedAt:'',categoryName:null,iconKey:null,colorKey:null};
test('progresso é apresentação dos inteiros do servidor; não altera valores nem soma escopos',()=>{
 for(const [consumed,state,percent]of [[0,'normal','0%'],[7999,'normal','80%'],[8000,'attention','80%'],[9000,'warning','90%'],[10000,'reached','100%'],[12345,'exceeded','123%'],[-100,'normal','-1%']]){
  const b={...row,consumedCents:consumed,remainingCents:10000-consumed};assert.deepEqual(budgetProgress(b),{state,percent,width:Math.min(100,Math.max(0,consumed/100))});
 }
 assert.equal(budgetProgress({...row,consumedCents:Number.MAX_SAFE_INTEGER,limitCents:1}).percent,'900719925474099100%');
});
test('privacidade remove dinheiro, percentuais, limiares e proporções consultáveis',()=>{
 const hidden=budgetView({...row,remainingCents:-2000,consumedCents:12000},true);assert.equal(hidden.percent,'Percentual oculto');assert.equal(hidden.status,'Consumo oculto');assert.equal(hidden.width,0);assert.equal(hidden.state,'normal');assert.doesNotMatch(JSON.stringify(hidden),/12[.,]000|12000|2000|120%/);
 assert.equal(budgetView({...row,remainingCents:-2000,consumedCents:12000},false).status,'Limite excedido');
});
test('opções usam ID/tipo da família atual e excluem limites existentes sem associação por nome',()=>{
 const categories=[{id:1,name:'Casa',kind:'expense'},{id:2,name:'Casa',kind:'income'},{id:3,name:'Casa',kind:'expense'}];
 assert.deepEqual(budgetChoices(categories,[row,{...row,id:2,categoryId:1}]).map(o=>o.value),['3']);
 assert.deepEqual(budgetChoices(categories,[]).map(o=>o.value),['general','1','3']);
});
