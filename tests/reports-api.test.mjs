import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import ts from 'typescript';
import {drizzle} from 'drizzle-orm/sqlite-proxy';
import * as schema from '../db/schema.ts';
import * as period from '../app/lib/report-period.ts';
import * as aggregation from '../app/lib/server/reports-aggregation.ts';
import * as comparison from '../app/lib/server/report-comparison.ts';
import * as validation from '../app/lib/validation.ts';
import {AccessError} from '../app/lib/server/http-security.ts';
import {resolveTrustedIdentity} from '../app/lib/server/trusted-identity.ts';
import * as effectiveEntries from '../app/lib/server/effective-entries.ts';
const require=createRequire(import.meta.url);
function load(path,bindings){const output=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const fixtureModule={exports:{}};new Function('require','module','exports',output)(name=>{if(name in bindings)return bindings[name];if(name==='drizzle-orm')return require(name);throw Error(name);},fixtureModule,fixtureModule.exports);return fixtureModule.exports;}
async function fixture(run){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec(`CREATE TABLE households(id INTEGER PRIMARY KEY,name TEXT,allow_income INTEGER);CREATE TABLE commitment_settlements(id INTEGER PRIMARY KEY,expense_id INTEGER,income_id INTEGER);CREATE TABLE settlement_reversals(id INTEGER PRIMARY KEY,settlement_id INTEGER);CREATE TABLE household_members(id INTEGER PRIMARY KEY,household_id INTEGER,email TEXT,display_name TEXT);CREATE TABLE categories(id INTEGER PRIMARY KEY,household_id INTEGER,name TEXT,kind TEXT,icon TEXT,color TEXT);CREATE TABLE expenses(id INTEGER PRIMARY KEY,household_id INTEGER,category_id INTEGER,amount_cents INTEGER,occurred_at TEXT,reference_month TEXT);CREATE TABLE incomes(id INTEGER PRIMARY KEY,household_id INTEGER,category_id INTEGER,amount_cents INTEGER,occurred_at TEXT);
 INSERT INTO households VALUES(1,'Aurora',1),(2,'Ipê',0);INSERT INTO household_members VALUES(1,1,'admin@example.test','Admin'),(2,1,'member@example.test','Member'),(3,2,'ipe@example.test','Ipê');
 INSERT INTO categories VALUES(11,1,'Mesmo nome','expense','home','light-green'),(12,1,'Mesmo nome','income',NULL,NULL),(21,2,'Mesmo nome','expense',NULL,NULL);
 INSERT INTO expenses VALUES(1,1,11,100,'2026-09-01',NULL),(2,1,11,201,'2026-10-01','2026-11'),(3,1,11,303,NULL,'2026-10'),(4,1,NULL,404,'2026-11-01',NULL),(5,1,11,999,'2026-11-01','2025-12'),(6,2,21,8888,'2026-11-01',NULL),(7,1,21,1,'2026-11-02',NULL);
 INSERT INTO incomes VALUES(1,1,12,2000,'2026-11-01'),(2,2,21,7777,'2026-11-01');`);
 const queries=[];const db=drizzle(async(sql,params,method)=>{assert.match(sql,/^select /i);queries.push(sql);const stmt=sqlite.prepare(sql);stmt.setReturnArrays(true);return {rows:method==='get'?stmt.get(...params):stmt.all(...params)};},{schema});
 db.batch=async statements=>{const result=[];for(const statement of statements)result.push(await statement);return result;};
 const logger={debug(){},warn(){}};
 const tenancy=load('../db/tenancy.ts',{'server-only':{},'cloudflare:workers':{env:{NODE_ENV:'production',SITE_HOST:'fixture.example.test',ADMIN_EMAIL:'admin@example.test',HOUSEHOLD_ADMIN_EMAILS:'admin@example.test',INITIAL_HOUSEHOLD_MEMBERS:'Founder|founder@example.test'}},'.':{getDb:()=>db},'./schema':schema,'../app/lib/validation':validation,'../app/lib/server/http-security.ts':{AccessError},'../app/lib/server/trusted-identity.ts':{resolveTrustedIdentity},'../app/lib/server/observability/config.ts':{getObservabilityConfig:()=>({slowAuthMs:Infinity})},'../app/lib/server/observability/logger.ts':{createLogger:()=>logger},'../app/lib/server/observability/request-context.ts':{createRequestContext:()=>({})}});
 const data=load('../app/lib/server/reports-data.ts',{'./effective-entries.ts':effectiveEntries,'server-only':{},'../../../db':{getDb:()=>db},'../../../db/tenancy':tenancy,'../../../db/schema':schema,'../report-period.ts':period,'./reports-aggregation.ts':aggregation,'./report-comparison.ts':comparison});
 const route=load('../app/api/reports/route.ts',{'../../../db/tenancy':tenancy,'../../lib/report-period.ts':period,'../../lib/server/reports-aggregation.ts':aggregation,'../../lib/server/reports-data.ts':data});
 const request=(query='month=2026-11&months=3',email='admin@example.test',family='1')=>new Request('https://fixture.example.test/api/reports?'+query,{headers:{...(email?{'oai-authenticated-user-email':email}:{}),'x-household-id':family}});
 try{await run({sqlite,route,request,queries});}finally{sqlite.close();}
}
test('SQL real respeita referência importada, ID/tipo, meses vazios e isolamento sem gravações',async()=>fixture(async({sqlite,route,request})=>{
 const before=sqlite.prepare('select total_changes() n').get().n;
 const response=await route.GET(request());assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');const body=await response.json();assert.deepEqual(body.totals,{expensesCents:1009,expenseCount:5,incomeCents:2000,incomeCount:1,balanceCents:991});assert.deepEqual(body.series.map(x=>x.expensesCents),[100,303,606]);assert.equal(body.categoryDistribution.find(x=>x.categoryId===21).name,'Categoria indisponível');assert.equal(body.categoryDistribution.filter(x=>x.name==='Mesmo nome').length,2);
 const annual=await(await route.GET(request('month=2026-11&months=12'))).json();assert.equal(annual.series.length,12);assert.equal(annual.totals.expensesCents,2008);assert.equal(annual.series[1].expensesCents,0);
 const empty=await(await route.GET(request('month=2020-01'))).json();assert.equal(empty.totals.expensesCents,0);assert.equal(empty.series.length,1);
 const ipe=await(await route.GET(request(undefined,'ipe@example.test','2'))).json();assert.deepEqual(ipe.totals,{expensesCents:8888,expenseCount:1});assert.equal(JSON.stringify(ipe).includes('income'),false);assert.equal(sqlite.prepare('select total_changes() n').get().n,before);
}));
test('autorização, parâmetros estritos e fundador ausente nunca provisionam dados',async()=>fixture(async({route,request,sqlite})=>{
 for(const [req,status] of [[request(undefined,null),401],[request(undefined,'member@example.test','2'),403],[request(undefined,'founder@example.test'),403],[request(undefined,'admin@example.test','999'),404],[request('month=2026-11&months=2'),400],[request('month=2026-11&householdId=2'),400],[request('month=2026-11&months=3&months=12'),400]]){const res=await route.GET(req);assert.equal(res.status,status);assert.equal(res.headers.get('cache-control'),'private, no-store');}
 assert.equal(sqlite.prepare('select count(*) n from households').get().n,2);assert.deepEqual(Object.keys(route),['GET']);
}));


test('erros internos não vazam detalhes e precisão insegura retorna 422 sem cache',async()=>{
 for(const [error,status] of [[new Error('SQL secret fixture'),500],[new aggregation.ReportPrecisionError(),422],[new period.InvalidReportPeriodError(),400]]){
  const route=load('../app/api/reports/route.ts',{'../../../db/tenancy':{AccessError},'../../lib/report-period.ts':period,'../../lib/server/reports-aggregation.ts':aggregation,'../../lib/server/reports-data.ts':{loadReportsData:async()=>{throw error;}}});
  const response=await route.GET(new Request('http://localhost/api/reports'));assert.equal(response.status,status);assert.equal(response.headers.get('cache-control'),'private, no-store');if(status===500)assert.equal(JSON.stringify(await response.json()).includes('SQL secret'),false);
 }
});

test('compare=previous é aditivo, respeita competência importada e não altera o contrato anterior',async()=>fixture(async({route,request,sqlite})=>{
 const before=sqlite.prepare('select total_changes() n').get().n;
 const old=await(await route.GET(request('month=2026-11&months=1'))).json();assert.equal(Object.hasOwn(old,'comparison'),false);
 const response=await route.GET(request('month=2026-11&months=1&compare=previous'));assert.equal(response.status,200);const body=await response.json();const {comparison,...unchanged}=body;assert.deepEqual(unchanged,old);assert.deepEqual(comparison.period,{startMonth:'2026-10',endMonth:'2026-10',months:1});assert.equal(comparison.previousTotals.expensesCents,303);assert.equal(comparison.previousTotals.balanceCents,-303);assert.equal(comparison.changes.expenses.differenceCents,303);assert.equal(comparison.changes.expenses.percentageBasisPoints,'10000');assert.equal(comparison.changes.expenses.outcome,'unfavorable');assert.equal(comparison.changes.income.percentageBasisPoints,null);assert.equal(comparison.changes.balance.differenceCents,1697);
 const january=await(await route.GET(request('month=2026-01&compare=previous'))).json();assert.equal(january.comparison.previousTotals.expensesCents,999);assert.equal(january.comparison.changes.expenses.differenceCents,-999);
 for(const months of [3,12]){const annual=await(await route.GET(request(`month=2026-11&months=${months}&compare=previous`))).json();assert.equal(annual.comparison.period.months,months);assert.equal(annual.comparison.previousTotals.expensesCents,0);assert.equal(annual.comparison.changes.expenses.percentageBasisPoints,null);assert.equal(annual.series.length,months);}
 assert.equal(sqlite.prepare('select total_changes() n').get().n,before);
}));
test('comparação preserva isolamento/allowIncome, limites e rejeita parâmetros ambíguos',async()=>fixture(async({route,request})=>{
 const ipe=await(await route.GET(request('month=2026-11&compare=previous','ipe@example.test','2'))).json();assert.deepEqual(Object.keys(ipe.comparison.changes),['expenses']);assert.equal(JSON.stringify(ipe).includes('income'),false);assert.equal(JSON.stringify(ipe).includes('balance'),false);
 const boundary=await(await route.GET(request('month=2000-01&compare=previous'))).json();assert.deepEqual(boundary.comparison,{status:'unavailable',reason:'period_before_supported_range'});assert.equal(boundary.totals.expensesCents,0);
 for(const query of ['month=2026-11&compare=','month=2026-11&compare=last-year','month=2026-11&compare=previous&compare=previous','month=2026-11&compare=previous&family=2'])assert.equal((await route.GET(request(query))).status,400);
 assert.equal((await route.GET(request('month=2026-11&compare=previous','member@example.test','2'))).status,403);
}));
test('estorno de baixa: lançamentos vinculados saem dos relatórios de 1, 3 e 12 meses e do comparativo, na competência original',async()=>fixture(async({sqlite,route,request})=>{
 const base=await(await route.GET(request())).json();assert.equal(base.totals.expensesCents,1009);
 // Expense 4 (R$ 4,04, Nov) and income 1 (R$ 20,00, Nov) were generated by settlements; only reversed ones stop counting.
 sqlite.exec('INSERT INTO commitment_settlements VALUES(1,4,NULL),(2,NULL,1),(3,2,NULL);INSERT INTO settlement_reversals VALUES(1,1),(2,2)');
 const three=await(await route.GET(request())).json();assert.deepEqual(three.totals,{expensesCents:605,expenseCount:4,incomeCents:0,incomeCount:0,balanceCents:-605});assert.deepEqual(three.series.map(x=>x.expensesCents),[100,303,202]);
 const one=await(await route.GET(request('month=2026-11&months=1'))).json();assert.equal(one.totals.expensesCents,202,'expense 2 (baixa válida) continua; expense 4 estornada sai');
 const annual=await(await route.GET(request('month=2026-11&months=12'))).json();assert.equal(annual.totals.expensesCents,2008-404);
 const compared=await(await route.GET(request('month=2026-11&months=1&compare=previous'))).json();assert.equal(compared.totals.expensesCents,202);assert.equal(compared.comparison.status,'available');
}));
