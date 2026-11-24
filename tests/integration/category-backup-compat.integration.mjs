import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {initializeLocalBackupSchema} from '../../scripts/lib/backup-local-schema.mjs';
import {BACKUP_TABLES,backupSnapshotSql,backupHash,createBackup,validateBackup,restoreIntoEmptyLocalDatabase} from '../../app/lib/server/backup.ts';
const engines=[];
after(async()=>{await Promise.all(engines.map(m=>m.dispose()));});
async function database(version=9){const name='offline-category-backup',mf=new Miniflare(convertV4MiniflareOptions({workers:[{name,modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-09-01',d1Databases:{DB:randomUUID()},outboundService:()=>new Response(null,{status:403})}]}));engines.push(mf);const db=await mf.getD1Database('DB',name);await initializeLocalBackupSchema(db,version);return db;}
async function oldBackup(db){const snapshot=JSON.parse((await db.prepare(backupSnapshotSql(7)).first()).payload);const counts=Object.fromEntries(BACKUP_TABLES.filter(t=>t.name in snapshot.rows).map(t=>[t.name,snapshot.rows[t.name].length]));const tableHashes=Object.fromEntries(await Promise.all(BACKUP_TABLES.filter(t=>t.name in snapshot.rows).map(async t=>[t.name,await backupHash(snapshot.rows[t.name])])));const body={format:'financas-familia-backup',version:1,schemaVersion:7,createdAt:'2026-11-21T12:00:00Z',snapshot,counts,tableHashes,schemaHash:await backupHash([snapshot.definitions,snapshot.info])};return {...body,integrity:await backupHash(body)};}

test('migração aditiva preserva linhas, IDs, vínculos e sequências, com novas colunas nulas',async()=>{
 const db=await database(7);await db.batch([db.prepare("INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Família local','local',1)"),db.prepare("INSERT INTO categories(id,household_id,name,kind) VALUES(5,1,'Categoria antiga','expense')"),db.prepare("INSERT INTO expenses(id,household_id,amount_cents,category_id,description) VALUES(9,1,12345,5,'Registro antigo')")]);const before=await oldBackup(db);
 const {readFileSync}=await import('node:fs');const migration=readFileSync(new URL('../../drizzle/0008_category_appearance.sql',import.meta.url),'utf8').replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);await db.batch(migration.map(s=>db.prepare(s)));
 await db.batch(readFileSync(new URL('../../drizzle/0009_monthly_budgets.sql',import.meta.url),'utf8').replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));const after=await createBackup(db);assert.equal(after.schemaVersion,9);assert.deepEqual(after.snapshot.rows.categories[0].slice(0,-2),before.snapshot.rows.categories[0]);assert.deepEqual(after.snapshot.rows.categories[0].slice(-2),[null,null]);assert.deepEqual(after.snapshot.rows.expenses,before.snapshot.rows.expenses);assert.deepEqual(after.snapshot.sequences,before.snapshot.sequences);
});
test('backup real de schema 7 valida hashes antigos e restaura no schema 9 com nulos',async()=>{
 const source=await database(7),target=await database();await source.batch([source.prepare("INSERT INTO households(id,name,slug,allow_income) VALUES(1,'Família local','local',1)"),source.prepare("INSERT INTO categories(id,household_id,name,kind) VALUES(5,1,'Categoria antiga','income')"),source.prepare("INSERT INTO incomes(id,household_id,amount_cents,category_id,description,person,occurred_at) VALUES(8,1,45678,5,'Receita antiga','Pessoa','2026-11-01')")]);const backup=await oldBackup(source),text=JSON.stringify(backup);
 assert.equal((await validateBackup(text)).integrity,backup.integrity);assert.equal((await restoreIntoEmptyLocalDatabase(target,text)).verified,true);const restored=await createBackup(target);assert.equal(restored.schemaVersion,9);assert.deepEqual(restored.snapshot.rows.incomes,backup.snapshot.rows.incomes);assert.deepEqual(restored.snapshot.rows.categories[0],[...backup.snapshot.rows.categories[0],null,null]);assert.deepEqual(restored.snapshot.sequences,backup.snapshot.sequences);
 const altered=structuredClone(backup);altered.snapshot.rows.categories[0][1]='Adulterado';await assert.rejects(validateBackup(JSON.stringify(altered)),/Integridade/);
});
test('schema 7 não contorna incompatibilidade de schema do destino',async()=>{
 const source=await database(7),target=await database(),backup=await oldBackup(source);await target.prepare('CREATE INDEX unexpected_index ON categories(name)').run();await assert.rejects(restoreIntoEmptyLocalDatabase(target,JSON.stringify(backup)),/incompatível/);
});
test('backup novo não aceita chaves inválidas mesmo com hashes recalculados',async()=>{
 const source=await database();await source.batch([source.prepare("INSERT INTO households(id,name,slug) VALUES(1,'Família local','local')"),source.prepare("INSERT INTO categories(id,household_id,name,kind,icon_key,color_key) VALUES(1,1,'Teste','expense','home','green')")]);const backup=await createBackup(source);const index=backup.snapshot.columnOrder.categories.indexOf('icon_key');backup.snapshot.rows.categories[0][index]='<svg/>';backup.tableHashes.categories=await backupHash(backup.snapshot.rows.categories);const {integrity:unused,...body}=backup;void unused;backup.integrity=await backupHash(body);await assert.rejects(validateBackup(JSON.stringify(backup)),/categoria/i);
});
