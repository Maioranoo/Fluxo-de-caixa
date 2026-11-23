import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {buildSync} from 'esbuild';
const require=createRequire(import.meta.url),compiled={exports:{}};const bundle=buildSync({stdin:{contents:'export * from "./app/components/report-mobile-presentation";export {MobileReportDistribution} from "./app/components/mobile-report-distribution";export {MobilePrivacyContext} from "./app/components/mobile-value-privacy";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {mobileReportDistribution,roundedReportPercent}=compiled.exports;
const slice=(id,total)=>({key:`expense:${id}`,categoryId:id,name:'Mesmo nome',total,ratio:0,category:{id,kind:'expense',name:'Mesmo nome',colorKey:'light-green'},color:'#e1f0e8'});
const slices=amounts=>{const total=amounts.reduce((a,b)=>a+b,0);return amounts.map((amount,i)=>({...slice(i+1,amount),ratio:total?amount/total:0}));};
test('cinco maiores e Outras preservam IDs, centavos, razões e cores sem mutar a fonte',()=>{
 const input=slices([1,20,3,40,5,60,7,80]),before=structuredClone(input),model=mobileReportDistribution(input);
 assert.equal(model.chart.length,6);assert.deepEqual(model.leading.map(x=>x.categoryId),[8,6,4,2,7]);assert.deepEqual(model.others.children.map(x=>x.categoryId),[5,3,1]);assert.equal(model.others.total,9);assert.equal(model.others.displayKind,'others');assert.equal(Object.hasOwn(model.others,'categoryId'),false);assert.equal(model.others.children[0].color,'#e1f0e8');assert.deepEqual(input,before);
 assert.equal(model.chart.reduce((s,x)=>s+x.total,0),216);assert.ok(Math.abs(model.chart.reduce((s,x)=>s+x.ratio,0)-1)<1e-12);
});
test('maiores restos fecham 100% com empate determinístico por identidade',()=>{
 const a=slices([1,1,1]),b=[...a].reverse();const m=mobileReportDistribution(a),n=mobileReportDistribution(b);
 assert.deepEqual(m.all.map(x=>[x.key,x.percentUnits]),n.all.map(x=>[x.key,x.percentUnits]));assert.deepEqual(m.all.map(x=>x.percentUnits),[334,333,333]);assert.equal(roundedReportPercent(334),'33,4%');assert.equal(roundedReportPercent(1000),'100%');
});
test('lista fechada e folhas expandidas somam os mesmos 100%, incluindo caudas minúsculas',()=>{
 for(const amounts of [[1],[1,1,1,1,1,1,1],[99999999999,1,1,1,1,1,1,1],Array(31).fill(99999999999)]){const m=mobileReportDistribution(slices(amounts));assert.equal(m.chart.reduce((s,x)=>s+x.percentUnits,0),1000);assert.equal(m.all.reduce((s,x)=>s+x.percentUnits,0),1000);if(m.others)assert.equal(m.others.percentUnits,m.others.children.reduce((s,x)=>s+x.percentUnits,0));}
});
test('vazio e valores zero não inventam proporções ou agrupamentos',()=>{
 assert.deepEqual(mobileReportDistribution([]),{all:[],leading:[],others:null,chart:[]});assert.equal(mobileReportDistribution(slices([0,0])).chart.length,0);assert.equal(mobileReportDistribution(slices([9,8,7,6,5])).others,null);
});
test('categoria real chamada Outras continua sendo uma categoria distinta do agrupamento',()=>{
 const input=slices([100,90,80,70,60,50,40]);input[0].name='Outras';input[0].category.name='Outras';const model=mobileReportDistribution(input);assert.equal(model.leading[0].displayKind,'category');assert.equal(model.leading[0].categoryId,1);assert.notEqual(model.leading[0].key,model.others.key);
});
test('distribuição determinística conserva 100% e limita cada arredondamento a um décimo',()=>{
 let seed=12345;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
 for(let run=0;run<150;run++){const amounts=Array.from({length:1+next()%60},()=>1+next()%99999999),m=mobileReportDistribution(slices(amounts)),total=amounts.reduce((s,x)=>s+x,0);assert.equal(m.all.reduce((s,x)=>s+x.percentUnits,0),1000);for(const item of m.all)assert.ok(Math.abs(item.percentUnits-item.total/total*1000)<1);}
});
test('agrupamento acessível não revela dinheiro oculto em rótulos nem nos filhos recolhidos',()=>{
 const {createElement:h}=require('react'),{renderToStaticMarkup}=require('react-dom/server'),{MobilePrivacyContext,MobileReportDistribution}=compiled.exports;
 const input=slices(Array(12).fill(987654321)),html=renderToStaticMarkup(h(MobilePrivacyContext.Provider,{value:{hidden:true,toggle(){}}},h(MobileReportDistribution,{slices:input,total:12*987654321,selected:null,onSelect(){},onOpenCategory(){}})));
 assert.doesNotMatch(html,/9\.876\.543,21|data-cents=|data-total=/);assert.match(html,/valor oculto/);assert.match(html,/data-category-key="visual:others"/);assert.match(html,/aria-expanded="false"/);assert.match(html,/Categorias agrupadas em Outras/);assert.equal((html.match(/role="button"/g)||[]).length,6);
});
