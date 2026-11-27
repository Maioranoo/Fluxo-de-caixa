import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import {readFileSync} from 'node:fs';
import {isBudgetResponse} from '../app/lib/budget-presentation.ts';
import {mobileActiveDestination,mobileNavigationItems} from '../app/lib/mobile-navigation.ts';
const require=createRequire(import.meta.url),mod={exports:{}};
const bundle=buildSync({entryPoints:['app/components/budget-workspace.tsx'],bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external',loader:{'.css':'empty'}});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,mod,mod.exports);
const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const budget={id:4,householdId:1,month:'2026-11',categoryId:101,limitCents:12345,consumedCents:15000,remainingCents:-2655,categoryName:'Mesmo nome',iconKey:'home',colorKey:'green',reachedThresholds:[80,90,100],createdAt:'',updatedAt:''};
const card=(hidden=false,data=budget)=>renderToStaticMarkup(createElement(mod.exports.BudgetCard,{budget:data,hidden,onEdit(){}}));
test('card apresenta dados exatos do servidor e personalização sem usar nome como vínculo',()=>{
 const html=card();assert.match(html,/150,00/);assert.match(html,/123,45/);assert.match(html,/26,55/);assert.match(html,/122%/);assert.match(html,/Limite excedido/);assert.match(html,/data-icon-key="home"/);assert.match(html,/aria-describedby=/);
 const old=card(false,{...budget,iconKey:null,colorKey:null});assert.match(old,/category-badge/);
});
test('card privado não expõe quantias, percentuais, severidade ou proporções em atributos acessíveis',()=>{
 const html=card(true);assert.doesNotMatch(html,/150[.,]00|123[.,]45|26[.,]55|122%|excedido|budget-exceeded|width:100%/);assert.match(html,/Valores e consumo ocultos/);assert.match(html,/width:0%/);assert.match(html,/•••••/);
});
test('resposta de família ou mês incompatível é rejeitada antes de renderizar',()=>{
 assert.equal(isBudgetResponse({month:'2026-11',budgets:[budget]},'1','2026-11'),true);
 assert.equal(isBudgetResponse({month:'2026-11',budgets:[budget]},'2','2026-11'),false);
 assert.equal(isBudgetResponse({month:'2026-11',budgets:[budget]},'1','2026-10'),false);
 assert.equal(isBudgetResponse({month:'2026-11',budgets:[{...budget,consumedCents:1.5}]},'1','2026-11'),false);
});
test('Metas é a quarta aba inferior e não se repete no menu Mais',()=>{
 assert.equal(mobileActiveDestination('metas'),'metas');assert.deepEqual(mobileNavigationItems.map(i=>i.id),['resumo','gastos','lancar','metas','mais']);
 assert.doesNotMatch(readFileSync('app/components/mobile-more-menu.tsx','utf8'),/title="Metas e Limites"/);
 assert.match(readFileSync('app/components/finance-dashboard.tsx','utf8'),/key=\{`\$\{selectedHousehold\}:\$\{month\}`\} householdId=\{selectedHousehold\}/);
});
