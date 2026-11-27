import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {initializeLocalBackupSchema} from '../../scripts/lib/backup-local-schema.mjs';
import {backupHash,createBackup,validateBackup,restoreIntoEmptyLocalDatabase} from '../../app/lib/server/backup.ts';
const engines=[];
after(async()=>{await Promise.all(engines.map(m=>m.dispose()));});
async function database(version=12){
 const name='sites-v71-disposable',mf=new Miniflare(convertV4MiniflareOptions({workers:[{name,modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-09-01',d1Databases:{DB:randomUUID()},outboundService:()=>new Response(null,{status:403})}]}));
 engines.push(mf);const db=await mf.getD1Database('DB',name);await initializeLocalBackupSchema(db,version);return db;
}
async function seed(db){await db.batch([
 db.prepare("INSERT INTO households(id,name,slug) VALUES(1,'Sintética A','a'),(2,'Sintética B','b')"),
 db.prepare("INSERT INTO categories(id,household_id,name,kind,icon,color) VALUES(5,1,'Personalizada','expense','dining','plum'),(8,2,'Outra família','income','book','blue')"),
 db.prepare("INSERT INTO expenses(id,household_id,category_id,amount_cents,description) VALUES(20,1,5,1234,'Sintético')")
]);}
async function rehash(backup){backup.schemaHash=await backupHash([backup.snapshot.definitions,backup.snapshot.info]);for(const [name,rows] of Object.entries(backup.snapshot.rows))backup.tableHashes[name]=await backupHash(rows);const {integrity:unused,...body}=backup;void unused;backup.integrity=await backupHash(body);return backup;}

test('D1 versão 71 exporta/restaura aparência e 0009–0012 preservam todas as linhas antigas',async()=>{
 const source=await database(8);await seed(source);const before=await createBackup(source);assert.equal(before.schemaVersion,8);
 const target=await database();assert.equal((await restoreIntoEmptyLocalDatabase(target,JSON.stringify(before))).verified,true);
 for(const file of ['0009_monthly_budgets.sql','0010_commitments.sql','0011_settlement_reversals.sql','0012_request_idempotency.sql']){
  const statements=readFileSync(new URL('../../drizzle/'+file,import.meta.url),'utf8').replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
  await source.batch(statements.map(sql=>source.prepare(sql)));
  assert.equal((await source.prepare('PRAGMA quick_check').first()).quick_check,'ok');
  assert.deepEqual((await source.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }
 const upgraded=await createBackup(source),restored=await createBackup(target);assert.equal(upgraded.schemaVersion,12);
 for(const [table,rows] of Object.entries(before.snapshot.rows)){assert.deepEqual(upgraded.snapshot.rows[table],rows);assert.deepEqual(restored.snapshot.rows[table],rows);}
 assert.deepEqual(upgraded.snapshot.sequences,before.snapshot.sequences);
 assert.deepEqual(upgraded.snapshot.rows.categories.map(r=>r.slice(-2)),[['dining','plum'],['book','blue']]);
 assert.deepEqual((await source.prepare('PRAGMA table_info(categories)').all()).results.map(c=>c.name),['id','name','household_id','kind','icon','color']);
});

test('backups anteriores com icon_key/color_key continuam válidos e restauram sem perder aparência',async()=>{
 for(const version of [8,9,10,11,12]) {
 const source=await database(version);await seed(source);await source.prepare("UPDATE categories SET icon='home',color='green'").run();
 const backup=await createBackup(source);
 backup.snapshot.columnOrder.categories=backup.snapshot.columnOrder.categories.map(n=>n==='icon'?'icon_key':n==='color'?'color_key':n);
 backup.snapshot.info.categories=backup.snapshot.info.categories.map(row=>[row[0]==='icon'?'icon_key':row[0]==='color'?'color_key':row[0],...row.slice(1)]);
 backup.snapshot.definitions=backup.snapshot.definitions.map(row=>row[0]==='table'&&row[1]==='categories'?[...row.slice(0,3),row[3].replace(/, icon text, color text(?=\))/,', `icon_key` text, `color_key` text')]:row);
 await rehash(backup);assert.equal((await validateBackup(JSON.stringify(backup))).integrity,backup.integrity);
 const target=await database();assert.equal((await restoreIntoEmptyLocalDatabase(target,JSON.stringify(backup))).verified,true);
 assert.deepEqual((await createBackup(target)).snapshot.rows.categories,backup.snapshot.rows.categories);
 }
});

test('schema desconhecido e valores de aparência arbitrários continuam rejeitados',async()=>{
 const source=await database();await seed(source);const backup=await createBackup(source);
 backup.snapshot.rows.categories[0][backup.snapshot.columnOrder.categories.indexOf('icon')]='<svg/>';await rehash(backup);
 await assert.rejects(validateBackup(JSON.stringify(backup)),/categoria/i);
 await source.prepare('ALTER TABLE categories ADD unexpected text').run();await assert.rejects(createBackup(source),/incompatív/i);
});
