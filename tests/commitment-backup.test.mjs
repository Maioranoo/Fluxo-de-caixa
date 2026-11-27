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
const SEED=`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);
 INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense'),(110,1,'Salário','income'),(201,2,'Casa','expense');
 INSERT INTO expenses(id,household_id,category_id,amount_cents,occurred_at) VALUES(11,1,101,4000,'2026-11-10'),(12,2,201,100,'2026-11-11');
 INSERT INTO incomes(id,household_id,category_id,amount_cents,description,person,occurred_at) VALUES(21,1,110,30000,'Freela','Ana','2026-11-12');
 INSERT INTO commitments(id,household_id,kind,description,amount_cents,due_date,category_id) VALUES(31,1,'payable','Aluguel',10000,'2026-11-05',101),(32,1,'receivable','Freela',50000,'2026-11-30',110),(33,2,'payable','Condomínio',99999999999,'2026-12-01',NULL);
 UPDATE commitments SET canceled_at='2026-11-20 10:00:00' WHERE id=33;
 INSERT INTO commitment_settlements(id,commitment_id,household_id,kind,idempotency_key,amount_cents,settled_on,expense_id,income_id) VALUES(41,31,1,'payable','baixa-aluguel-00001',4000,'2026-11-10',11,NULL),(42,32,1,'receivable','baixa-freela-000001',30000,'2026-11-12',NULL,21);`;
async function resign(backup){
 for(const t of Object.keys(backup.snapshot.rows))backup.tableHashes[t]=await backupHash(backup.snapshot.rows[t]);
 const {integrity:unused,...body}=backup;void unused;backup.integrity=await backupHash(body);return backup;
}

test('backup 10 inclui compromissos e baixas e restaura exatamente IDs, vínculos, valores e sequências',async()=>{
 const source=fixture(),target=fixture();source.sqlite.exec(SEED);
 const before=await createBackup(source.db);assert.equal(before.schemaVersion,11);assert.equal(before.counts.commitments,3);assert.equal(before.counts.commitment_settlements,2);
 assert.match(JSON.stringify(before),/99999999999/);
 assert.equal((await restoreIntoEmptyLocalDatabase(target.db,JSON.stringify(before))).verified,true);
 const after=await createBackup(target.db);assert.deepEqual(after.snapshot,before.snapshot);assert.deepEqual(target.sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.deepEqual(target.sqlite.prepare('SELECT * FROM commitment_settlements ORDER BY id').all().map(r=>({...r})),source.sqlite.prepare('SELECT * FROM commitment_settlements ORDER BY id').all().map(r=>({...r})));
});

test('backup 9 legado restaura no schema 10 com compromissos vazios; destino alterado é recusado',async()=>{
 const source=fixture(9),target=fixture();source.sqlite.exec("INSERT INTO households(id,name,slug) VALUES(1,'Aurora','aurora');INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense');INSERT INTO monthly_budgets(id,household_id,month,category_id,limit_cents) VALUES(7,1,'2026-11',101,5000);INSERT INTO budget_alert_receipts(id,budget_id,threshold) VALUES(8,7,80)");
 const snapshot=JSON.parse((await source.db.prepare(backupSnapshotSql(9)).first()).payload),tables=BACKUP_TABLES.filter(t=>t.name in snapshot.rows);
 assert.ok(!('commitments' in snapshot.rows));
 const body={format:'financas-familia-backup',version:1,schemaVersion:9,createdAt:'2026-11-24T12:00:00Z',snapshot,counts:Object.fromEntries(tables.map(t=>[t.name,snapshot.rows[t.name].length])),tableHashes:Object.fromEntries(await Promise.all(tables.map(async t=>[t.name,await backupHash(snapshot.rows[t.name])]))),schemaHash:await backupHash([snapshot.definitions,snapshot.info])};
 const old=JSON.stringify({...body,integrity:await backupHash(body)});
 assert.equal((await validateBackup(old)).schemaVersion,9);assert.equal((await restoreIntoEmptyLocalDatabase(target.db,old)).verified,true);
 const restored=await createBackup(target.db);assert.equal(restored.schemaVersion,11);assert.deepEqual(restored.snapshot.rows.monthly_budgets,snapshot.rows.monthly_budgets);assert.deepEqual(restored.snapshot.rows.budget_alert_receipts,snapshot.rows.budget_alert_receipts);assert.deepEqual(restored.snapshot.rows.commitments,[]);assert.deepEqual(restored.snapshot.rows.commitment_settlements,[]);
 // Older backups verify the tables of their own schema; newer tables come empty from trusted migrations.
 const altered=fixture();altered.sqlite.exec('CREATE INDEX unexpected ON monthly_budgets(limit_cents)');await assert.rejects(restoreIntoEmptyLocalDatabase(altered.db,old),/incompatível/);
 const partial=fixture(9);await assert.rejects(createBackup(partial.db),/no such table/);
});

test('backup 10 rejeita compromissos e baixas adulterados mesmo com hashes refeitos',async()=>{
 const {sqlite,db}=fixture();sqlite.exec(SEED);
 const cases=[
  ['commitments',0,'kind','expense'],['commitments',0,'category_id','110'],['commitments',1,'category_id','101'],['commitments',0,'category_id','201'],['commitments',0,'amount_cents','0'],['commitments',0,'amount_cents','100000000000'],
  ['commitments',0,'due_date','2026-02-30'],['commitments',0,'description','   '],['commitments',0,'household_id','2'],
  ['commitment_settlements',0,'household_id','2'],['commitment_settlements',0,'kind','receivable'],['commitment_settlements',0,'expense_id',null],['commitment_settlements',0,'income_id','21'],
  ['commitment_settlements',0,'amount_cents','10001'],['commitment_settlements',0,'settled_on','2026-13-01'],['commitment_settlements',0,'idempotency_key','curta'],['commitment_settlements',1,'idempotency_key','baixa-aluguel-00001'],
  ['commitment_settlements',0,'commitment_id','999'],['commitment_settlements',0,'expense_id','12'],
  ['expenses',0,'amount_cents','3999'],['expenses',0,'occurred_at','2026-11-09'],['incomes',0,'amount_cents','1'],['commitment_settlements',1,'settled_on','2026-11-11'],
 ];
 for(const [table,row,column,value]of cases){
  const b=await createBackup(db);b.snapshot.rows[table][row][b.snapshot.columnOrder[table].indexOf(column)]=value;await resign(b);
  await assert.rejects(validateBackup(JSON.stringify(b)),undefined,`${table}.${column}=${value}`);
 }
 const duplicate=await createBackup(db),linkIndex=duplicate.snapshot.columnOrder.commitment_settlements.indexOf('expense_id');
 const copy=[...duplicate.snapshot.rows.commitment_settlements[0]];copy[0]='43';copy[duplicate.snapshot.columnOrder.commitment_settlements.indexOf('idempotency_key')]='outra-chave-unica-01';
 duplicate.snapshot.rows.commitment_settlements.push(copy);assert.equal(copy[linkIndex],'11');duplicate.counts.commitment_settlements=3;await resign(duplicate);
 await assert.rejects(validateBackup(JSON.stringify(duplicate)),/duplicada/);
});

const REVERSAL_SEED=`INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Aurora','aurora',1),(2,'Ipê','ipe',0);
 INSERT INTO categories(id,household_id,name,kind) VALUES(101,1,'Casa','expense');
 INSERT INTO expenses(id,household_id,category_id,amount_cents,occurred_at) VALUES(11,1,101,10000,'2026-11-10'),(12,1,101,10000,'2026-11-12');
 INSERT INTO commitments(id,household_id,kind,description,amount_cents,due_date,category_id) VALUES(31,1,'payable','Aluguel',10000,'2026-11-05',101);
 INSERT INTO commitment_settlements(id,commitment_id,household_id,kind,idempotency_key,amount_cents,settled_on,expense_id) VALUES(41,31,1,'payable','baixa-errada-0000001',10000,'2026-11-10',11),(42,31,1,'payable','baixa-correta-000001',10000,'2026-11-12',12);
 INSERT INTO settlement_reversals(id,settlement_id,household_id,idempotency_key,reason,reversed_by,reversed_on) VALUES(51,41,1,'estorno-auditavel-01','Pagamento lançado em duplicidade','Ana','2026-11-11');`;

test('backup 11: estorno e nova baixa correta (soma bruta acima do valor) restauram exatamente; backup 10 restaura no 11',async()=>{
 const source=fixture(),target=fixture();source.sqlite.exec(REVERSAL_SEED);
 const before=await createBackup(source.db);assert.equal(before.schemaVersion,11);assert.equal(before.counts.settlement_reversals,1);
 assert.equal((await restoreIntoEmptyLocalDatabase(target.db,JSON.stringify(before))).verified,true);assert.deepEqual((await createBackup(target.db)).snapshot,before.snapshot);
 const old=fixture(10),dest=fixture();old.sqlite.exec(SEED);
 const snapshot=JSON.parse((await old.db.prepare(backupSnapshotSql(10)).first()).payload),tables=BACKUP_TABLES.filter(t=>t.name in snapshot.rows);assert.ok(!('settlement_reversals' in snapshot.rows));
 const body={format:'financas-familia-backup',version:1,schemaVersion:10,createdAt:'2026-11-24T12:00:00Z',snapshot,counts:Object.fromEntries(tables.map(t=>[t.name,snapshot.rows[t.name].length])),tableHashes:Object.fromEntries(await Promise.all(tables.map(async t=>[t.name,await backupHash(snapshot.rows[t.name])]))),schemaHash:await backupHash([snapshot.definitions,snapshot.info])};
 const legacy=JSON.stringify({...body,integrity:await backupHash(body)});assert.equal((await validateBackup(legacy)).schemaVersion,10);
 assert.equal((await restoreIntoEmptyLocalDatabase(dest.db,legacy)).verified,true);const restored=await createBackup(dest.db);assert.equal(restored.schemaVersion,11);assert.deepEqual(restored.snapshot.rows.settlement_reversals,[]);assert.deepEqual(restored.snapshot.rows.commitment_settlements,snapshot.rows.commitment_settlements);
});

test('backup 11 rejeita estornos adulterados e soma de baixas válidas acima do valor, mesmo com hashes refeitos',async()=>{
 const {sqlite,db}=fixture();sqlite.exec(REVERSAL_SEED);
 for(const [column,value]of [['household_id','2'],['reason','  '],['reason','x'.repeat(301)],['reversed_by',''],['reversed_on','2026-02-30'],['idempotency_key','curta'],['settlement_id','999']]){
  const b=await createBackup(db);b.snapshot.rows.settlement_reversals[0][b.snapshot.columnOrder.settlement_reversals.indexOf(column)]=value;await resign(b);
  await assert.rejects(validateBackup(JSON.stringify(b)),undefined,`${column}=${value}`);
 }
 const removed=await createBackup(db);removed.snapshot.rows.settlement_reversals=[];removed.counts.settlement_reversals=0;await resign(removed);
 await assert.rejects(validateBackup(JSON.stringify(removed)),/excedem/,'sem o estorno, as duas baixas excederiam o compromisso');
 const dup=await createBackup(db),copy=[...dup.snapshot.rows.settlement_reversals[0]];copy[0]='52';copy[dup.snapshot.columnOrder.settlement_reversals.indexOf('idempotency_key')]='estorno-auditavel-02';dup.snapshot.rows.settlement_reversals.push(copy);dup.counts.settlement_reversals=2;await resign(dup);
 await assert.rejects(validateBackup(JSON.stringify(dup)),/duplicado/);
});
