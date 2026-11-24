import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetAlertMessage,isBudgetAlertResponse} from '../app/lib/budget-alerts.ts';
const alert={receiptId:1,budgetId:2,householdId:1,month:'2026-11',categoryId:null,categoryName:null,threshold:100,consumedCents:12345,limitCents:10000,remainingCents:-2345};
test('mensagens distinguem 80, 90, 100 e excedido com valores inteiros do servidor',()=>{
 assert.match(budgetAlertMessage({...alert,threshold:80},false).title,/Aproximando/);assert.match(budgetAlertMessage({...alert,threshold:90},false).title,/quase/);assert.equal(budgetAlertMessage({...alert,remainingCents:0,consumedCents:10000},false).title,'Limite atingido');const m=budgetAlertMessage(alert,false);assert.equal(m.title,'Limite excedido');assert.match(m.message,/123,45/);assert.match(m.message,/23,45/);
});
test('privacidade não revela quantias, percentuais ou severidade',()=>{
 const m=budgetAlertMessage(alert,true);assert.doesNotMatch(JSON.stringify(m),/123|100|23[.,]45|excedido/i);assert.match(m.message,/ocultos/);
});
test('respostas incompatíveis ou fracionárias são rejeitadas',()=>{
 const data={month:'2026-11',registeredThresholdCount:3,alerts:[alert]};assert.equal(isBudgetAlertResponse(data,'1','2026-11'),true);assert.equal(isBudgetAlertResponse(data,'2','2026-11'),false);assert.equal(isBudgetAlertResponse(data,'1','2026-10'),false);assert.equal(isBudgetAlertResponse({...data,alerts:[{...alert,threshold:85}]},'1','2026-11'),false);assert.equal(isBudgetAlertResponse({...data,alerts:[{...alert,consumedCents:1.5}]},'1','2026-11'),false);
});
