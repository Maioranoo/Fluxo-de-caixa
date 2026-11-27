// Fixed synthetic worktree/database only. No Wrangler remote command or arbitrary SQL/path input.
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {guardLocalEnvironment,localDirectory,localRoot,statePath,workerConfig} from './settings.mjs';
import {BACKUP_TABLES,backupHash,backupSnapshotSql,createBackup,validateBackup} from '../../app/lib/server/backup.ts';

guardLocalEnvironment();
const action=process.argv[2];
if(!['apply','verify'].includes(action)||process.argv.length!==3)throw Error('Use apply ou verify.');
const marker=JSON.parse(readFileSync(path.join(localDirectory,'synthetic-database.json'),'utf8'));
assert.equal(marker.worktree,localRoot);assert.equal(marker.databaseId,workerConfig.d1_databases[0].database_id);assert.equal(marker.syntheticOnly,true);
const directory=path.join(localRoot,'outputs','finora-category-persistence'),beforeFile=path.join(directory,'before-v7.json');
mkdirSync(directory,{recursive:true});
const mf=new Miniflare(convertV4MiniflareOptions({resourcePersistencePath:path.join(statePath,'v3'),workers:[{
  name:workerConfig.name,modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',
  compatibilityDate:'2026-09-01',d1Databases:{DB:workerConfig.d1_databases[0].database_id},outboundService:()=>new Response(null,{status:403}),
}]}));
const quote=name=>'"'+name.replaceAll('"','""')+'"';
try{
 const db=await mf.getD1Database('DB',workerConfig.name);
 const families=(await db.prepare('SELECT id,name,allow_income FROM households ORDER BY id').all()).results;
 assert.deepEqual(families.map(f=>[f.id,f.allow_income]),[[1,1],[2,0]]);assert.ok(families.every(f=>f.name.startsWith('TESTE — Família')));
 const columns=(await db.prepare('PRAGMA table_info(categories)').all()).results.map(c=>c.name);
 if(action==='apply')assert.ok(!columns.includes('icon_key')&&!columns.includes('color_key'),'Migração já aplicada ou estado inesperado; nenhuma operação forçada.');
 if(!existsSync(beforeFile)){
  assert.equal(action,'apply','Backup anterior ausente.');
  const snapshot=JSON.parse((await db.prepare(backupSnapshotSql(7)).first()).payload);
  const counts=Object.fromEntries(BACKUP_TABLES.map(t=>[t.name,snapshot.rows[t.name].length]));
  const tableHashes=Object.fromEntries(await Promise.all(BACKUP_TABLES.map(async t=>[t.name,await backupHash(snapshot.rows[t.name])])));
  const body={format:'financas-familia-backup',version:1,schemaVersion:7,createdAt:new Date().toISOString(),snapshot,counts,tableHashes,schemaHash:await backupHash([snapshot.definitions,snapshot.info])};
  writeFileSync(beforeFile,JSON.stringify({...body,integrity:await backupHash(body)},null,2));
 }
 const before=await validateBackup(readFileSync(beforeFile,'utf8'));assert.equal(before.schemaVersion,7);
 const preserved=BACKUP_TABLES.filter(t=>t.name!=='request_rate_limits');
 async function verifyOriginalRows(){for(const table of preserved){const names=before.snapshot.columnOrder[table.name];const cells=names.map(name=>table.columns.find(c=>c.name===name).integer?`CAST(${quote(name)} AS TEXT)`:quote(name));const rows=(await db.prepare(`SELECT json_array(${cells.join(',')}) AS payload FROM ${quote(table.name)} ORDER BY ${names.map(quote).join(',')}`).all()).results.map(row=>JSON.parse(row.payload));assert.deepEqual(rows,before.snapshot.rows[table.name],`${table.name}: registros existentes devem permanecer iguais.`);}}
 await verifyOriginalRows();
 if(action==='apply'){
  const sql=readFileSync(path.join(localRoot,'drizzle','0008_category_appearance.sql'),'utf8').replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean);
  assert.equal(sql.length,2);await db.batch(sql.map(s=>db.prepare(s)));
  await verifyOriginalRows();assert.equal((await db.prepare('SELECT count(*) n FROM categories WHERE icon_key IS NOT NULL OR color_key IS NOT NULL').first()).n,0);
 }
 const after=await createBackup(db);assert.equal(after.schemaVersion,8);
 if(action==='apply')assert.deepEqual(after.snapshot.sequences,before.snapshot.sequences,'Sequências devem ser preservadas pela migração.');
 assert.equal(Object.values(await db.prepare('PRAGMA quick_check').first())[0],'ok');assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
 writeFileSync(path.join(directory,'after-v8.json'),JSON.stringify(after,null,2));
 const report={action,localOnly:true,outboundDenied:true,statePath,families,counts:after.counts,originalBusinessRowsUnchanged:true,foreignKeys:'ok',integrity:'ok',schemaBefore:7,schemaAfter:8,columnsAdded:['icon_key','color_key']};
 writeFileSync(path.join(directory,'migration-verification.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await mf.dispose();}
