import test from "node:test";
import assert from "node:assert/strict";
import { reportMonths, collectReportRows, expenseDistribution, sumCents } from "../app/lib/reports.ts";
import { createFinanceClient } from "../app/lib/finance-client.ts";
import { parseFinanceMonths } from "../app/lib/finance-months.ts";

const expense = (id, month, amountCents, categoryId = 1) => ({ id, occurredAt: `${month}-10`, referenceMonth: null, amountCents, categoryId, category: "Sintética", description: "Fixture", person: null, paymentMethod: null, importBatchId: null });
test("periods are chronological, anchored to the selected month and bounded", () => {
  assert.deepEqual(reportMonths("2026-01", "quarter"), ["2025-11", "2025-12", "2026-01"]);
  assert.equal(reportMonths("2026-11", "year").length, 12);
  assert.equal(reportMonths("2026-11", "year")[0], "2026-01");
  assert.equal(reportMonths("2026-11", "year").at(-1), "2026-12");
  assert.deepEqual(reportMonths("2000-01", "quarter"), ["2000-01"]);
  assert.throws(() => reportMonths("2026-13", "year"));
});
test("reference month wins; duplicated, unconfirmed and out-of-period rows are not counted", () => {
  const row = expense(1, "2026-01", 105);
  const imported = { ...expense(2,"2026-01",250), referenceMonth:"2026-02" };
  const result = collectReportRows(["2026-01","2026-02"], {"2026-01":{expenses:[row,row,imported,expense(-1,"2026-01",900)],incomes:[]},"2026-02":{expenses:[imported,imported],incomes:[]}},false);
  assert.deepEqual(result.series.map(s=>s.expenses),[105,250]);
  assert.equal(result.expenseTotal,355);
  assert.equal(result.expenses.length,2);
});
test("expense-only reports suppress historical income; empty months remain real zeroes", () => {
  const bucket={expenses:[],incomes:[{id:1,amountCents:999,occurredAt:"2026-01-01"}]};
  assert.equal(collectReportRows(["2026-01"],{"2026-01":bucket},false).incomeTotal,0);
  assert.equal(collectReportRows(["2026-01"],{"2026-01":bucket},true).incomeTotal,999);
  assert.throws(()=>collectReportRows(["2026-01"],{},false),/incompletos/);
});
test("category totals preserve all cents, IDs, customized colors and rounded percentages", () => {
  const rows=[expense(1,"2026-01",1,1),expense(2,"2026-01",1,2),expense(3,"2026-01",1,null)];
  const categories=[{id:1,name:"A",kind:"expense",color:"plum"},{id:2,name:"B",kind:"expense"}];
  const result=expenseDistribution(rows,categories);
  assert.equal(result.find(r=>r.id===1).color,"#715178");
  assert.equal(result.find(r=>r.id===null).name,"Sintética");
  assert.equal(result.reduce((s,r)=>s+Math.round(r.percent*10),0),1000);
  assert.equal(result.reduce((s,r)=>s+r.total,0),3);
  const many=expenseDistribution(Array.from({length:30},(_,i)=>expense(i+1,"2026-01",i+1,i+1)),[]);
  assert.equal(many.length,30);
  assert.equal(many.reduce((s,r)=>s+r.total,0),465);
});
test("large exact cents are preserved and unsafe totals fail explicitly", () => {
  assert.equal(sumCents([{amountCents:99999999999},{amountCents:1}]),100000000000);
  assert.throws(()=>sumCents([{amountCents:Number.MAX_SAFE_INTEGER},{amountCents:1}]),/precisão/);
  assert.throws(()=>sumCents([{amountCents:1.5}]),/precisão/);
});

test("annual reports use four authorized triplets, deduplicate reads, expire and isolate families", async () => {
  let calls=0, clock=0;
  const client=createFinanceClient(async (url,options) => {
    calls++;
    const query=new URL(url,"https://fixture.invalid").searchParams;
    const primary=query.get("month"),months=query.get("months").split(",");
    assert.ok(parseFinanceMonths(primary,query.get("months")));
    return Response.json({household:{id:Number(options.headers["x-household-id"]),allowIncome:false},expenses:[],incomes:[],prefetchedMonths:Object.fromEntries(months.filter(m=>m!==primary).map(m=>[m,{expenses:[],incomes:[]}]))});
  },()=>clock);
  const months=reportMonths("2026-11","year");
  const [a,b]=await Promise.all([client.readReportMonths(months,"1"),client.readReportMonths(months,"1")]);
  assert.deepEqual(a,b); assert.equal(Object.keys(a).length,12); assert.equal(calls,4);
  await client.readReportMonths(months,"1"); assert.equal(calls,4);
  await client.readReportMonths(months,"2"); assert.equal(calls,8);
  clock=300001;await client.readReportMonths(months,"1");assert.equal(calls,12);
});
test("incomplete data and late responses cannot become a definitive report", async () => {
  const bad=createFinanceClient(async()=>Response.json({household:{id:1,allowIncome:false},expenses:[],incomes:[]}));
  await assert.rejects(bad.readReportMonths(["2026-01","2026-02"],"1"),/incompletos/);
  let resolve;
  const late=createFinanceClient(()=>new Promise(r=>{resolve=r}));
  const pending=late.readReportMonths(["2026-01"],"1");late.invalidate();
  resolve(Response.json({household:{id:1,allowIncome:false},expenses:[],incomes:[]}));
  await assert.rejects(pending,{name:"AbortError"});
});


test("a changed family income configuration cannot silently produce stale consolidated totals",async()=>{
 const client=createFinanceClient(async()=>Response.json({household:{id:1,allowIncome:false},expenses:[],incomes:[]}));
 await assert.rejects(client.readReportMonths(["2026-01"],"1",true),/configuração/);
});
