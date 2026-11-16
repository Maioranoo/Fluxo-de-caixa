import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { importBatches } from '../db/schema.ts';
import { importBatchTotalsValues } from '../app/lib/server/import-batch-totals.ts';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE import_batches(id INTEGER PRIMARY KEY,household_id INTEGER,item_count INTEGER,total_cents INTEGER);
    CREATE TABLE expenses(id INTEGER PRIMARY KEY,household_id INTEGER,import_batch_id INTEGER,amount_cents INTEGER);
    INSERT INTO import_batches VALUES(1,1,1,100),(2,2,1,900);
    INSERT INTO expenses VALUES(1,1,1,100),(2,2,2,900),(3,2,1,800);`);
  return db;
}
function reconcile(db, batch, household) {
  const values = importBatchTotalsValues(batch, household);
  const query = new SQLiteSyncDialect().sqlToQuery(sql`UPDATE ${importBatches} SET total_cents=${values.totalCents},item_count=${values.itemCount} WHERE id=${batch} AND household_id=${household}`);
  db.prepare(query.sql).run(...query.params);
}

test('legacy stale deltas reproduce the wrong batch total without any real database', () => {
  const db=fixture();
  // Two requests both read the old value 100 before either commits.
  db.exec('UPDATE expenses SET amount_cents=200 WHERE id=1; UPDATE import_batches SET total_cents=total_cents+100 WHERE id=1;');
  db.exec('UPDATE expenses SET amount_cents=300 WHERE id=1; UPDATE import_batches SET total_cents=total_cents+200 WHERE id=1;');
  assert.equal(db.prepare('SELECT total_cents FROM import_batches WHERE id=1').get().total_cents,400);
  assert.equal(db.prepare('SELECT amount_cents FROM expenses WHERE id=1').get().amount_cents,300);
  db.close();
});

test('batch reconciliation uses actual rows after edits and isolates the household', () => {
  const db=fixture();
  for (const amount of [200,300]) {
    db.exec('BEGIN');db.prepare('UPDATE expenses SET amount_cents=? WHERE id=1 AND household_id=1').run(amount);reconcile(db,1,1);db.exec('COMMIT');
    assert.deepEqual({...db.prepare('SELECT item_count,total_cents FROM import_batches WHERE id=1').get()},{item_count:1,total_cents:amount});
  }
  reconcile(db,2,1);
  assert.equal(db.prepare('SELECT total_cents FROM import_batches WHERE id=2').get().total_cents,900);
  db.close();
});

test('repeated deletion cannot decrement batch counters twice', () => {
  const db=fixture();
  for(let request=0;request<2;request++){
    db.exec('BEGIN; DELETE FROM expenses WHERE id=1 AND household_id=1;');reconcile(db,1,1);db.exec('COMMIT');
    assert.deepEqual({...db.prepare('SELECT item_count,total_cents FROM import_batches WHERE id=1').get()},{item_count:0,total_cents:0});
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM expenses WHERE household_id=2').get().count,2);
  db.close();
});
