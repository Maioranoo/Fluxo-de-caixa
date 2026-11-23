import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync} from 'node:fs';
import path from 'node:path';
import {guardLocalEnvironment,statePath} from '../../tooling/finora-local/settings.mjs';
guardLocalEnvironment();
const directory=path.join(statePath,'v3/d1/miniflare-D1DatabaseObject');
const files=readdirSync(directory).filter(x=>/^[a-f0-9]{64}\.sqlite$/.test(x));assert.equal(files.length,1);
const db=new DatabaseSync(path.join(directory,files[0]),{readOnly:true});
const tables=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all();
const snapshot=()=>tables.filter(x=>!['request_rate_limits','_cf_METADATA'].includes(x.name)).map(x=>[x.name,db.prepare(`SELECT * FROM "${x.name}" ORDER BY rowid`).all()]);
const before=snapshot();let checked=0;
try{
 for(const family of db.prepare('SELECT id,allow_income FROM households ORDER BY id').all())for(const month of ['2026-11','2026-10','2020-01'])for(const months of [1,3,12]){
  const response=await fetch(`http://127.0.0.1:5174/api/reports?month=${month}&months=${months}`,{headers:{'x-household-id':String(family.id)},redirect:'error'});assert.equal(response.status,200);const body=await response.json();
  const keys=body.series.map(x=>x.month);assert.equal(keys.length,months);assert.equal(keys.at(-1),month);
  const expenses=db.prepare('SELECT * FROM expenses WHERE household_id=?').all(family.id).filter(x=>keys.includes(x.reference_month??x.occurred_at?.slice(0,7)));
  const incomes=family.allow_income?db.prepare('SELECT * FROM incomes WHERE household_id=?').all(family.id).filter(x=>keys.includes(x.occurred_at.slice(0,7))):[];
  const sum=rows=>rows.reduce((n,x)=>n+x.amount_cents,0);
  assert.equal(body.totals.expensesCents,sum(expenses));assert.equal(body.totals.expenseCount,expenses.length);
  if(family.allow_income){assert.equal(body.totals.incomeCents,sum(incomes));assert.equal(body.totals.balanceCents,sum(incomes)-sum(expenses));}else{assert.equal('incomeCents' in body.totals,false);assert.equal('balanceCents' in body.totals,false);}
  for(const series of body.series){assert.equal(series.expensesCents,sum(expenses.filter(x=>(x.reference_month??x.occurred_at?.slice(0,7))===series.month)));if(family.allow_income)assert.equal(series.incomeCents,sum(incomes.filter(x=>x.occurred_at.slice(0,7)===series.month)));}
  for(const category of body.categoryDistribution){const rows=category.kind==='expense'?expenses:incomes;assert.equal(category.totalCents,sum(rows.filter(x=>x.category_id===category.categoryId)));assert.equal(category.transactionCount,rows.filter(x=>x.category_id===category.categoryId).length);}
  const finance=await(await fetch(`http://127.0.0.1:5174/api/finance?month=${month}`,{headers:{'x-household-id':String(family.id)},redirect:'error'})).json();assert.ok(Array.isArray(finance.expenses));assert.ok(Array.isArray(finance.incomes));
  if(months===1){assert.equal(sum(finance.expenses.map(x=>({amount_cents:x.amountCents}))),body.totals.expensesCents);console.log(JSON.stringify({family:family.id,month,totals:body.totals}));}
  checked++;
 }
 assert.deepEqual(snapshot(),before);assert.deepEqual(db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all(),tables);assert.equal(Object.values(db.prepare('PRAGMA quick_check').get())[0],'ok');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log(JSON.stringify({checked,domainDataUnchanged:true,schemaUnchanged:true,integrity:'ok'}));
}finally{db.close();}
