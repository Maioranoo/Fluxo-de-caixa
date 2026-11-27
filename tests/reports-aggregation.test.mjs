import test from 'node:test';import assert from 'node:assert/strict';
import {aggregateReports,ReportPrecisionError} from '../app/lib/server/reports-aggregation.ts';
import {parseReportPeriod} from '../app/lib/report-period.ts';
const period=parseReportPeriod(new URLSearchParams('month=2026-11&months=3')),household={id:1,name:'TESTE Aurora',allowIncome:true};
const row=(month,categoryId,totalCents,transactionCount='1',name='Mesmo nome')=>({month,categoryId,totalCents:String(totalCents),transactionCount,name,iconKey:null,colorKey:null});
test('agrega centavos e contagens por ID/tipo, incluindo meses vazios sem mudar a entrada',()=>{
 const expenses=[row('2026-09',101,101),row('2026-11',101,202,'2'),row('2026-11',102,303),row('2026-11',null,1,'1',null)],incomes=[row('2026-11',110,1000)],before=structuredClone({expenses,incomes});const result=aggregateReports(household,period,expenses,incomes);
 assert.deepEqual(result.totals,{expensesCents:607,expenseCount:5,incomeCents:1000,incomeCount:1,balanceCents:393});assert.deepEqual(result.series[1],{month:'2026-10',expensesCents:0,expenseCount:0,incomeCents:0,incomeCount:0,balanceCents:0});
 assert.equal(result.categoryDistribution.length,4);assert.equal(result.categoryDistribution.find(x=>x.categoryId===101).totalCents,303);assert.equal(result.categoryDistribution.find(x=>x.categoryId===102).totalCents,303);assert.equal(result.categoryDistribution.find(x=>x.categoryId===110).kind,'income');assert.equal(result.categoryDistribution.find(x=>x.categoryId===null).name,'Sem categoria');assert.deepEqual({expenses,incomes},before);
 assert.equal(result.series.reduce((s,x)=>s+x.expensesCents,0),result.totals.expensesCents);assert.equal(result.categoryDistribution.filter(x=>x.kind==='expense').reduce((s,x)=>s+x.totalCents,0),result.totals.expensesCents);
});
test('allowIncome=false omite informações de receitas e saldo mesmo diante de linhas indevidas',()=>{
 const result=aggregateReports({...household,allowIncome:false},period,[row('2026-11',201,50)],[row('2026-11',210,999999)]);
 assert.deepEqual(result.totals,{expensesCents:50,expenseCount:1});for(const month of result.series){assert.equal(Object.hasOwn(month,'incomeCents'),false);assert.equal(Object.hasOwn(month,'incomeCount'),false);assert.equal(Object.hasOwn(month,'balanceCents'),false);}assert.deepEqual(result.categoryDistribution.map(x=>x.kind),['expense']);assert.doesNotMatch(JSON.stringify(result),/999999|210/);
});
test('não produz número inseguro, ponto flutuante nem arredondamento silencioso',()=>{
 assert.throws(()=>aggregateReports(household,period,[row('2026-11',101,'9007199254740993')],[]),ReportPrecisionError);
 assert.throws(()=>aggregateReports(household,period,[row('2026-09',101,'9007199254740991'),row('2026-11',102,1)],[]),ReportPrecisionError);
 for(const value of ['1.5','NaN','1e3'])assert.throws(()=>aggregateReports(household,period,[row('2026-11',101,value)],[]),ReportPrecisionError);
 const safe=aggregateReports(household,period,[row('2026-11',101,'9007199254740991')],[]);assert.equal(safe.totals.balanceCents,-Number.MAX_SAFE_INTEGER);
});
test('preserva personalizações e separa metadados ausentes de categoria realmente nula',()=>{
 const customized={...row('2026-11',101,150),iconKey:'home',colorKey:'light-green'};const result=aggregateReports(household,period,[customized,row('2026-11',999,50,'1',null)],[]);assert.equal(result.categoryDistribution[0].iconKey,'home');assert.equal(result.categoryDistribution.find(x=>x.categoryId===999).name,'Categoria indisponível');
});
