import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
import {desktopActiveDestination,desktopNavigationItems,mobileActiveDestination,mobileNavigationItems} from '../app/lib/mobile-navigation.ts';
import {COMMITMENT_DUE_SOON_DAYS,commitmentShortcutCounts,commitmentShortcutLine} from '../app/lib/commitment-shortcut.ts';

const require=createRequire(import.meta.url),compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export {summaryCategoryRows,summaryCategoryColor} from "./app/components/summary-category-appearance";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const source=path=>readFileSync(path,'utf8');
const summary=(payable,receivable)=>({today:'2026-11-25',allowIncome:receivable!==undefined,commitments:[],nextCursor:null,summary:{payable,...(receivable!==undefined?{receivable}:{})}});
const group=(openCount,overdueCount=0)=>({total:openCount,openCount,openRemainingCents:0,overdueCount,overdueRemainingCents:0,partialCount:0,pendingCount:openCount,settledCount:0,canceledCount:0});

test('rodapé mobile: cinco destinos na ordem pedida, Lançar central e Metas ativa na própria aba',()=>{
 assert.deepEqual(mobileNavigationItems.map(i=>i.label),['Resumo','Extrato','Lançar','Metas','Mais']);
 assert.equal(mobileNavigationItems[2].id,'lancar');
 assert.equal(mobileActiveDestination('metas'),'metas');assert.equal(mobileActiveDestination('contas'),'mais');assert.equal(mobileActiveDestination('nova-entrada'),'lancar');
});

test('sidebar desktop: um Extrato no lugar de Gastos e Entradas; Lançar respeita allowIncome; destaque coerente',()=>{
 for(const allowIncome of [true,false]){
  const items=desktopNavigationItems(allowIncome);
  assert.deepEqual(items.map(i=>i.label),['Resumo','Lançar','Extrato','Categorias','Relatório','Metas e Limites','Contas a pagar e receber']);
  assert.ok(!items.some(i=>/^(Gastos|Entradas)$/.test(i.label)));
  assert.equal(items[1].id,allowIncome?'lancar':'novo','sem entradas, Lançar vai direto ao gasto');
 }
 assert.equal(desktopActiveDestination('entradas',true),'gastos');assert.equal(desktopActiveDestination('nova-entrada',true),'lancar');assert.equal(desktopActiveDestination('novo',false),'novo');assert.equal(desktopActiveDestination('relatorio',true),'relatorio');
});

test('atalho de Contas: contagens do servidor, receber só com entradas habilitadas, nunca inventa números',()=>{
 const open=summary(group(3,1),group(2,1)),soon=summary(group(2),group(1));
 assert.deepEqual(commitmentShortcutCounts(open,soon,true),{overdue:2,dueSoon:3,open:5});
 assert.deepEqual(commitmentShortcutCounts(open,soon,false),{overdue:1,dueSoon:2,open:3},'famílias sem entradas: somente a pagar');
 assert.equal(commitmentShortcutLine({overdue:2,dueSoon:3,open:5},true),`2 atrasadas · 3 vencem em ${COMMITMENT_DUE_SOON_DAYS} dias`);
 assert.equal(commitmentShortcutLine({overdue:1,dueSoon:1,open:2},false),'1 atrasada · 1 vence em 7 dias');
 assert.equal(commitmentShortcutLine({overdue:0,dueSoon:0,open:0},true),'Nenhuma conta em aberto');
 assert.equal(commitmentShortcutLine({overdue:0,dueSoon:0,open:0},false),'Nenhuma conta a pagar em aberto');
 assert.equal(commitmentShortcutLine({overdue:0,dueSoon:0,open:4},true),'4 em aberto, sem vencimentos próximos');
 for(const allowIncome of [true,false])assert.doesNotMatch(commitmentShortcutLine(null,allowIncome),/\d/,'carregando ou falha: sem números');
 const card=source('app/components/commitment-shortcut.tsx');
 assert.match(card,/status=open&limit=1/);assert.match(card,/isCommitmentList\(payload, householdId\)/);assert.doesNotMatch(card,/method:\s*"(POST|PATCH|DELETE)"/,'somente leituras');
 assert.doesNotMatch(card,/money\(|formatMoney/,'somente contagens, sem valores');
});

test('Resumo: categoria só abre o Extrato quando o grupo tem uma identidade (id ou Sem categoria)',()=>{
 const categories=[{id:1,name:'Moradia',kind:'expense'},{id:2,name:'Moradia',kind:'expense'}];
 const rows=compiled.exports.summaryCategoryRows([{name:'Moradia',total:300},{name:'Lazer',total:100},{name:'Sem categoria',total:50}],[
  {categoryId:1,category:'Moradia'},{categoryId:2,category:'Moradia'},{categoryId:3,category:'Lazer'},{categoryId:null,category:null}],categories);
 assert.equal('categoryId' in rows[0],false,'nomes iguais com ids diferentes não viram filtro');
 assert.equal(rows[1].categoryId,3);assert.equal(rows[2].categoryId,null);
 const page=source('app/components/mobile-finance-summary.tsx');
 assert.match(page,/<b>\{money\(row\.total\)\}<\/b><\/div>\n    <div className="finora-summary-track"[\s\S]*?\{onSelect && row\.categoryId !== undefined && <button type="button" className="finora-summary-bar-action"/,'botão por último: layout aprovado intacto');
 assert.doesNotMatch(page,/Registrar uma despesa/);
});

test('mesma implementação no desktop: Extrato histórico, Categorias por modal, navegação por categoria e privacidade',()=>{
 assert.doesNotMatch(source('app/components/use-historical-statement.ts'),/matchMedia/,'o Extrato histórico também consulta no desktop');
 assert.doesNotMatch(source('app/components/mobile-categories.tsx'),/if\(!isMobile\)return null/);
 const dashboard=source('app/components/finance-dashboard.tsx');
 assert.doesNotMatch(dashboard,/openReportCategory = \(target:ReportCategoryTarget[^)]*\) => \{\n    if\(!window\.matchMedia/,'categoria do relatório abre o Extrato também no desktop');
 assert.match(dashboard,/const openSummaryCategory = \(categoryId:number\|null\) => openReportCategory\(\{categoryId,kind:"expense",period:\{startMonth:month,endMonth:month,months:1\}\},"resumo"\)/);
 assert.match(dashboard,/const origin=reportStatementLink\.origin\?\?"relatorio";/);
 assert.match(dashboard,/initialPeriod=\{statementLink\?/,'desktop recebe o período do relatório');
 assert.match(dashboard,/statementClient\.find\(selectedHousehold,"expense",id,data\)/,'excluir no histórico também no desktop');
 const privacy=source('app/components/mobile-value-privacy.tsx');
 assert.match(privacy,/const screenDisplay=\(\)=>!window\.matchMedia\("print"\)\.matches;/,'privacidade em qualquer tela; impressão sempre com valores reais');
 assert.match(source('app/components/financial-fields.tsx'),/if \(!mobile && !categoryOptions\) return <select \{\.\.\.props\}\/>;/);
 assert.match(source('app/layout.tsx'),/import "\.\/historical-statement-mobile\.css";\r?\nimport "\.\/finora-desktop\.css";/,'folha do desktop carregada por último');
});

test('CSS: mobile intacto (casca aninhada na mesma posição) e desktop só acima de 800px',()=>{
 for(const file of ['app/finora-summary-mobile.css','app/finora-expenses-mobile.css','app/finora-categories-mobile.css']){
  const css=source(file);assert.match(css,/@media screen \{\r?\n  @media \(max-width: 800px\) \{\r?\n  \.app-shell\[data-[a-z]+-view\] main \{/,file);
  assert.equal((css.match(/\{/g)||[]).length,(css.match(/\}/g)||[]).length,`${file}: chaves balanceadas`);
 }
 const desktop=source('app/finora-desktop.css');assert.match(desktop,/@media screen and \(min-width: 801px\) \{/);
 assert.match(desktop,/\.app-shell\[data-summary-view\] \.summary-desktop \{ display: none; \}/);assert.match(desktop,/\.app-shell\[data-expenses-view\] \.expenses-desktop,/);
 assert.match(source('app/mobile-premium.css'),/grid-template-columns: repeat\(5, minmax\(0, 1fr\)\);/);
});

test('barras do Resumo: preenchimento secundário sem a geometria do botão .secondary e sempre visível sobre a trilha',()=>{
 const css=source('app/finora-summary-mobile.css');
 assert.match(css,/.finora-summary-track i.secondary { display: block; min-height: 0; padding: 0; border: 0; border-radius: inherit; transform: none; transition: none; }/);
 const color=compiled.exports.summaryCategoryColor;
 assert.equal(color({colorKey:'neutral'}),'#68766f','neutro (igual à trilha #dbe3de) vira o cinza do catálogo');
 assert.equal(color(null),'#68766f','sem categoria também fica visível');
 assert.equal(color({colorKey:'light-green'}),'#176a52');assert.equal(color({colorKey:'light-red'}),'#a9453b');
 for(const [key,value] of [['red','#a9453b'],['green','#176a52'],['deep-green','#112c25'],['ink','#17231f'],['muted','#68766f']])assert.equal(color({colorKey:key}),value,'cores fortes inalteradas');
});

test('Voltar/Avançar: o mesmo histórico do navegador vale no mobile e no desktop (falso só no servidor)',()=>{
 const history=source('app/components/mobile-history.tsx');
 assert.match(history,/const useMobile=\(\)=>useSyncExternalStore\(subscribeNever,\(\)=>true,\(\)=>false\);/);
 assert.doesNotMatch(history,/matchMedia/,'nenhuma trava por largura no histórico');
 assert.match(history,/if\(version!==restoration\)return;/,'rolagem e foco restaurados também no desktop');
 const period=source('app/components/use-report-period.ts');
 assert.match(period,/useSyncExternalStore\(subscribe,\(\)=>true,\(\)=>false\)/,'duração do relatório salva na entrada do histórico também no desktop');
 assert.doesNotMatch(period,/matchMedia/);
});
