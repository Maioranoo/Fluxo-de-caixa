import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync} from 'node:fs';
import path from 'node:path';
import {guardLocalEnvironment,statePath} from '../../tooling/finora-local/settings.mjs';
guardLocalEnvironment();
const directory=path.join(statePath,'v3/d1/miniflare-D1DatabaseObject');
const files=readdirSync(directory).filter(name=>/^[a-f0-9]{64}\.sqlite$/.test(name));assert.equal(files.length,1);
const db=new DatabaseSync(path.join(directory,files[0]),{readOnly:true});
const schema=db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all();
const snapshot=()=>schema.filter(row=>row.name!=='request_rate_limits'&&!/^_cf_/i.test(row.name)).map(row=>[row.name,db.prepare(`SELECT * FROM "${row.name}" ORDER BY rowid`).all()]);
const before=snapshot();let checked=0;const samples=[];
const key=index=>`${Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}`;
const monthsIn=(last,count)=>Array.from({length:count},(_,i)=>key(last-count+1+i));
const sum=rows=>rows.reduce((total,row)=>total+BigInt(row.amount_cents),0n);
const absolute=n=>n<0n?-n:n;
function checkMetric(actual,current,previous,expense){
 const delta=current-previous;assert.equal(actual.currentCents,Number(current));assert.equal(actual.previousCents,Number(previous));assert.equal(actual.differenceCents,Number(delta));
 const pct=previous===0n?null:((delta<0n?-1n:1n)*((absolute(delta)*20000n+absolute(previous))/(2n*absolute(previous)))).toString();assert.equal(actual.percentageBasisPoints,pct);
 assert.equal(actual.direction,delta>0n?'increase':delta<0n?'decrease':'unchanged');assert.equal(actual.outcome,delta===0n?'neutral':(expense?delta<0n:delta>0n)?'favorable':'unfavorable');
}
try{
 for(const family of db.prepare('SELECT id,allow_income FROM households ORDER BY id').all()){
  const allExpenses=db.prepare('SELECT * FROM expenses WHERE household_id=?').all(family.id),allIncomes=family.allow_income?db.prepare('SELECT * FROM incomes WHERE household_id=?').all(family.id):[];
  for(const month of ['2026-11','2026-12','2027-01','2020-01','2000-12'])for(const months of [1,3,12]){
   const [year,number]=month.split('-').map(Number),last=year*12+number-1,currentKeys=monthsIn(last,months),previousKeys=monthsIn(last-months,months);
   const headers={'x-household-id':String(family.id)};
   const get=async compare=>{const response=await fetch(`http://127.0.0.1:5174/api/reports?month=${month}&months=${months}${compare?'&compare=previous':''}`,{headers,redirect:'error'});assert.equal(response.status,200);return response.json();};
   const compared=await get(true),plain=await get(false),{comparison,...oldContract}=compared;assert.deepEqual(oldContract,plain);assert.equal('comparison' in plain,false);
   const currentExpenses=allExpenses.filter(row=>currentKeys.includes(row.reference_month??row.occurred_at?.slice(0,7))),currentIncomes=allIncomes.filter(row=>currentKeys.includes(row.occurred_at.slice(0,7)));
   assert.equal(compared.totals.expensesCents,Number(sum(currentExpenses)));
   if(previousKeys[0]<'2000-01'){assert.deepEqual(comparison,{status:'unavailable',reason:'period_before_supported_range'});checked++;continue;}
   const previousExpenses=allExpenses.filter(row=>previousKeys.includes(row.reference_month??row.occurred_at?.slice(0,7))),previousIncomes=allIncomes.filter(row=>previousKeys.includes(row.occurred_at.slice(0,7)));
   assert.deepEqual(comparison.period,{startMonth:previousKeys[0],endMonth:previousKeys.at(-1),months});assert.equal(comparison.previousTotals.expenseCount,previousExpenses.length);assert.equal(comparison.previousTotals.expensesCents,Number(sum(previousExpenses)));
   checkMetric(comparison.changes.expenses,sum(currentExpenses),sum(previousExpenses),true);
   if(family.allow_income){assert.equal(comparison.previousTotals.incomeCount,previousIncomes.length);assert.equal(comparison.previousTotals.incomeCents,Number(sum(previousIncomes)));assert.equal(comparison.previousTotals.balanceCents,Number(sum(previousIncomes)-sum(previousExpenses)));checkMetric(comparison.changes.income,sum(currentIncomes),sum(previousIncomes),false);checkMetric(comparison.changes.balance,sum(currentIncomes)-sum(currentExpenses),sum(previousIncomes)-sum(previousExpenses),false);}
   else{assert.deepEqual(Object.keys(comparison.changes),['expenses']);assert.equal(JSON.stringify(comparison).includes('income'),false);assert.equal(JSON.stringify(comparison).includes('balance'),false);}
   if(month==='2026-11')samples.push({family:family.id,months,comparison});checked++;
  }
 }
 assert.deepEqual(snapshot(),before);assert.deepEqual(db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").all(),schema);assert.equal(Object.values(db.prepare('PRAGMA quick_check').get())[0],'ok');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 console.log(JSON.stringify({checked,samples,domainDataUnchanged:true,schemaUnchanged:true,integrity:'ok'}));
}finally{db.close();}
