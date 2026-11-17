import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
const require=createRequire(import.meta.url);
const compiled=buildSync({entryPoints:["app/lib/server/recent-transactions.ts"],bundle:true,write:false,platform:"node",format:"cjs",packages:"external"});
const mod={exports:{}};new Function("require","module","exports",compiled.outputFiles[0].text)(require,mod,mod.exports);
const {recentTransactionQueries}=mod.exports;
const {drizzle}=require("drizzle-orm/sqlite-proxy");

test("recent SQL crosses months, includes today, excludes future/undated rows, limits to three and isolates families",()=>{
 const sqlite=new DatabaseSync(":memory:");
 try {
 sqlite.exec("CREATE TABLE categories(id INTEGER,household_id INTEGER,name TEXT); CREATE TABLE expenses(id INTEGER,household_id INTEGER,category_id INTEGER,occurred_at TEXT,description TEXT,amount_cents INTEGER,payment_method TEXT); CREATE TABLE incomes(id INTEGER,household_id INTEGER,category_id INTEGER,occurred_at TEXT,description TEXT,amount_cents INTEGER);");
 const expense=sqlite.prepare("INSERT INTO expenses VALUES(?,?,NULL,?,'Synthetic',100,'pix')");
 for(const [id,family,date] of [[1,1,'2026-09-30'],[2,1,'2026-10-31'],[3,1,'2026-11-17'],[4,1,'2026-11-18'],[5,2,'2026-11-17'],[6,1,null],[7,1,'2026-11-17']]) expense.run(id,family,date);
 sqlite.exec("INSERT INTO incomes VALUES(1,1,NULL,'2026-10-01','Synthetic',100),(2,2,NULL,'2026-11-17','Other',200),(3,1,NULL,'2026-11-18','Future',100)");
 const db=drizzle(async()=>{throw new Error('Unexpected transport')});
 const read=query=>{const {sql,params}=query.toSQL();return sqlite.prepare(sql).all(...params)};
 const [expenses,incomes]=recentTransactionQueries(db,1,'2026-11-17',true).map(read);
 assert.deepEqual(expenses.map(row=>row.id),[7,3,2]);
 assert.deepEqual(incomes.map(row=>row.id),[1]);
 assert.equal(recentTransactionQueries(db,1,'2026-11-17',false).map(read)[1].length,0);
 assert.deepEqual(recentTransactionQueries(db,1,'2026-09-01',true).map(read),[[],[]]);
 } finally {sqlite.close()}
});
