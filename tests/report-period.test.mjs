import test from 'node:test';import assert from 'node:assert/strict';
import {parseReportPeriod,InvalidReportPeriodError} from '../app/lib/report-period.ts';
const period=query=>parseReportPeriod(new URLSearchParams(query));
test('1, 3 e 12 meses consecutivos terminam no mês selecionado inclusive',()=>{
 assert.deepEqual(period('month=2026-11').monthKeys,['2026-11']);
 assert.deepEqual(period('month=2026-01&months=3').monthKeys,['2025-11','2025-12','2026-01']);
 const annual=period('month=2026-11&months=12');assert.equal(annual.startMonth,'2025-12');assert.equal(annual.endMonth,'2026-11');assert.equal(annual.monthKeys.length,12);assert.equal(annual.startDate,'2025-12-01');assert.equal(annual.endDateExclusive,'2026-12-01');
});
test('calendário respeita os limites financeiros atuais sem truncar o período',()=>{
 assert.equal(period('month=2000-01&months=1').startMonth,'2000-01');assert.equal(period('month=2200-12&months=12').endDateExclusive,'2201-01-01');
 for(const query of ['month=2000-01&months=3','month=2000-11&months=12','month=1999-12','month=2201-01'])assert.throws(()=>period(query),InvalidReportPeriodError);
});
test('rejeita consultas abertas, parâmetros ambíguos, quantidades arbitrárias e injeção',()=>{
 for(const query of ['', 'months=3','month=2026-00','month=2026-13','month=2026-1','month=2026-11&month=2026-10','month=2026-11&months=3&months=12','month=2026-11&householdId=2','month=2026-11&start=2020-01',...['','0','2','4','13','-1','03','3.0','3e0','1,3','9999999999999999999',"3;DROP TABLE expenses"].map(value=>'month=2026-11&months='+encodeURIComponent(value))])assert.throws(()=>period(query),InvalidReportPeriodError,query);
});
