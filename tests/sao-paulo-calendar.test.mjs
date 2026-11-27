import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {saoPauloMonth} from '../app/lib/server/sao-paulo-calendar.ts';

test('mês padrão segue o fuso de São Paulo, não UTC (problema anterior: 21h–24h do último dia virava o mês seguinte)',()=>{
 const lastEvening=new Date('2026-12-01T02:30:00Z'); // 30/11/2026 23:30 em São Paulo
 assert.equal(lastEvening.toISOString().slice(0,7),'2026-12','regra anterior (UTC) adiantava a competência');
 assert.equal(saoPauloMonth(lastEvening),'2026-11');
 assert.equal(saoPauloMonth(new Date('2026-12-01T03:00:00Z')),'2026-12','à meia-noite local muda o mês');
 assert.equal(saoPauloMonth(new Date('2027-01-01T02:59:59Z')),'2026-12','virada de ano também no horário local');
 assert.equal(saoPauloMonth(new Date('2026-11-15T12:00:00Z')),'2026-11');
});

test('API e página usam a mesma competência padrão',async()=>{
 const route=await readFile('app/api/finance/route.ts','utf8'),page=await readFile('app/page.tsx','utf8');
 assert.match(route,/searchParams\.get\("month"\) \?\? saoPauloMonth\(\)/);assert.doesNotMatch(route,/toISOString\(\)\.slice\(0, 7\)/);
 assert.match(page,/const month = saoPauloMonth\(\);/);assert.match(page,/from "\.\/lib\/server\/sao-paulo-calendar"/);
});
