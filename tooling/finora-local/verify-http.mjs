import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { guardLocalEnvironment, localDirectory } from './settings.mjs';

guardLocalEnvironment();
// Fixed loopback URL: no URL, host or credentials accepted from arguments/env.
const origin = 'http://127.0.0.1:5174';
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
const month = `${parts.find(p => p.type === 'year').value}-${parts.find(p => p.type === 'month').value}`;
const results = [];
for (const [id,allowIncome,name] of [[1,true,'TESTE — Família Aurora'],[2,false,'TESTE — Família Ipê']]) {
  const response = await fetch(`${origin}/api/finance?month=${month}`, { headers: { 'x-household-id': String(id) }, signal: AbortSignal.timeout(60000) });
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  assert.equal(data.household.id, id);
  assert.equal(data.household.name, name);
  assert.equal(data.household.allowIncome, allowIncome);
  assert.equal(data.isAdmin, true);
  assert.ok(data.expenses.length >= 4);
  assert.equal(data.incomes.length, allowIncome ? 2 : 0);
  assert.ok(data.categories.length >= 5);
  assert.equal(data.payments.length, 3);
  assert.equal(data.households.length, 2);
  assert.ok(data.expenses.every(row => row.description.includes('fictíci')));
  results.push({ family: name, allowIncome, expenses: data.expenses.length, incomes: data.incomes.length, members: data.members.length, categories: data.categories.length });
}
const html = await fetch(origin, { signal: AbortSignal.timeout(60000) });
assert.equal(html.status, 200);
assert.match(await html.text(), /Finanças/);
const report = { origin, month, application: 'HTTP 200', families: results, productionAccessed: false };
writeFileSync(path.join(localDirectory, 'http-verification.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
