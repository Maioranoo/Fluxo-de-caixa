import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {BACKUP_TABLES,backupSnapshotSql,backupHash,createBackup,validateBackup,restoreIntoEmptyLocalDatabase} from '../app/lib/server/backup.ts';

function fixture(version=11){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');
 for(const name of readdirSync('drizzle').filter(n=>n.endsWith('.sql')&&Number(n.split('_')[0])<=version).sort())sqlite.exec(readFileSync('drizzle/'+name,'utf8'));
 const db={prepare(sql){let values=[];return {bind(...v){values=v;return this;},async first(){return sqlite.prepare(sql).get(...values)??null;},async run(){return sqlite.prepare(sql).run(...values);}};},async batch(statements){sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 return {sqlite,db};
}
async function legacy(db,version){
 const snapshot=JSON.parse((await db.prepare(backupSnapshotSql(version)).first()).payload),tables=BACKUP_TABLES.filter(t=>t.name in snapshot.rows);
 const body={format:'financas-familia-backup',version:1,schemaVersion:version,createdAt:'2026-11-23T12:00:00Z',snapshot,counts:Object.fromEntries(tables.map(t=>[t.name,snapshot.rows[t.name].length])),tableHashes:Object.fromEntries(await Promise.all(tables.map(async t=>[t.name,await backupHash(snapshot.rows[t.name])]))),schemaHash:await backupHash([snapshot.definitions,snapshot.info])};
 return {...body,integrity:await backupHash(body)};
}
test('backups 7, 8 e 9 restauram no schema atual (11) vazio preservando IDs e lançamentos',async()=>{
 for(const version of [7,8,9]){
  const source=fixture(version),target=fixture();source.sqlite.exec("INSERT INTO households(id,name,slug) VALUES(1,'Aurora','aurora');INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense');INSERT INTO expenses(id,household_id,amount_cents,category_id,occurred_at) VALUES(12,1,10500,101,'2026-11-16')");
  const old=await legacy(source.db,version);assert.equal((await validateBackup(JSON.stringify(old))).schemaVersion,version);
  assert.equal((await restoreIntoEmptyLocalDatabase(target.db,JSON.stringify(old))).verified,true);
  const restored=await createBackup(target.db);assert.equal(restored.schemaVersion,11);assert.deepEqual(restored.snapshot.rows.commitments,[]);assert.deepEqual(restored.snapshot.rows.commitment_settlements,[]);assert.deepEqual(restored.snapshot.rows.expenses,old.snapshot.rows.expenses);assert.deepEqual(restored.snapshot.rows.monthly_budgets,[]);assert.deepEqual(restored.snapshot.rows.budget_alert_receipts,[]);
  const altered=fixture();altered.sqlite.exec('CREATE INDEX unexpected ON categories(name)');await assert.rejects(restoreIntoEmptyLocalDatabase(altered.db,JSON.stringify(old)),/incompatível/);
 }
});
test('backup 9 inclui limites e recibos e restaura exatamente vínculos, valores e sequências',async()=>{
 const source=fixture(),target=fixture();source.sqlite.exec("INSERT INTO households(id,name,slug) VALUES(1,'Aurora','aurora');INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense');INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(7,1,'2026-11',NULL,100000),(8,1,'2026-11',101,50000);INSERT INTO budget_alert_receipts(id,budget_id,threshold) VALUES(9,8,80)");
 const before=await createBackup(source.db);assert.equal(before.counts.monthly_budgets,2);assert.equal(before.counts.budget_alert_receipts,1);assert.equal((await restoreIntoEmptyLocalDatabase(target.db,JSON.stringify(before))).verified,true);
 const after=await createBackup(target.db);assert.deepEqual(after.snapshot,before.snapshot);assert.deepEqual(target.sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('backup rejeita categorias de receita/outra família e limites adulterados mesmo com hashes refeitos',async()=>{
 const {sqlite,db}=fixture();sqlite.exec("INSERT INTO households(id,name,slug) VALUES(1,'Aurora','aurora'),(2,'Ipê','ipe');INSERT INTO categories(id,household_id,name,kind) VALUES(1,1,'Receita','income'),(2,2,'Casa','expense');INSERT INTO monthly_budgets(household_id,month,limit_cents) VALUES(1,'2026-11',10000)");
 for(const [column,value]of [['category_id','1'],['category_id','2'],['limit_cents','-1'],['month','2026-13']]){
  const b=await createBackup(db);b.snapshot.rows.monthly_budgets[0][b.snapshot.columnOrder.monthly_budgets.indexOf(column)]=value;b.tableHashes.monthly_budgets=await backupHash(b.snapshot.rows.monthly_budgets);const {integrity:unused,...body}=b;void unused;b.integrity=await backupHash(body);await assert.rejects(validateBackup(JSON.stringify(b)));
 }
});
