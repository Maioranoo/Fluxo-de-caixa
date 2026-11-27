import test from 'node:test';
import assert from 'node:assert/strict';
import {CATEGORY_ICONS,CATEGORY_COLORS,parseCategoryAppearance,resolveCategoryAppearance} from '../app/lib/category-appearance.ts';

test('catálogo controlado usa chaves únicas, 15 ícones sem dependência de UI e cores do tema atual',()=>{
 assert.ok(CATEGORY_ICONS.length>=15);
 for(const catalog of [CATEGORY_ICONS,CATEGORY_COLORS])assert.equal(new Set(catalog.map(i=>i.key)).size,catalog.length);
 assert.ok(CATEGORY_COLORS.some(c=>c.value==='#176a52'));
 assert.ok(CATEGORY_COLORS.every(c=>/^#[0-9a-f]{6}$/i.test(c.value)));
});

test('valores persistidos pela versão 71 continuam editáveis e conservam cores',()=>{
 for(const iconKey of ['categories','dining','book','sun','income','users','wallet','report']) {
  const appearance=parseCategoryAppearance({iconKey,colorKey:'blue'});
  assert.equal(resolveCategoryAppearance(appearance).iconKey,iconKey);
  assert.equal(resolveCategoryAppearance(appearance).color,'#3e587a');
 }
 for(const [colorKey,color] of [['sage','#176a52'],['gold','#795e29'],['plum','#715178']]) {
  assert.equal(resolveCategoryAppearance(parseCategoryAppearance({iconKey:'home',colorKey})).color,color);
 }
});
test('criação aceita omissão/nulo; atualização omitida preserva valores e nulo limpa',()=>{
 assert.deepEqual(parseCategoryAppearance({}),{iconKey:null,colorKey:null});
 assert.deepEqual(parseCategoryAppearance({},true),{});
 assert.deepEqual(parseCategoryAppearance({iconKey:null,colorKey:null},true),{iconKey:null,colorKey:null});
 assert.deepEqual(parseCategoryAppearance({iconKey:'home'},true),{iconKey:'home'});
 assert.deepEqual(parseCategoryAppearance({iconKey:'home',colorKey:'green'}),{iconKey:'home',colorKey:'green'});
});
test('servidor rejeita chaves desconhecidas e tipos inválidos sem normalizar silenciosamente',()=>{
 for(const value of ['',undefined,3,{},[],true,'HOME',' home ','<svg/>','https://example.invalid/icon'])assert.throws(()=>parseCategoryAppearance({iconKey:value}));
 for(const value of ['',3,'#176a52','url(x)','unknown'])assert.throws(()=>parseCategoryAppearance({colorKey:value}));
});
test('categorias antigas e chaves desconhecidas têm fallback sem modificar os dados',()=>{
 assert.deepEqual(resolveCategoryAppearance(null),resolveCategoryAppearance({iconKey:null,colorKey:null}));
 assert.deepEqual(resolveCategoryAppearance({iconKey:'old-unknown',colorKey:'old-unknown'}),resolveCategoryAppearance(null));
 const category={iconKey:'home',colorKey:'green'};const copy={...category};assert.equal(resolveCategoryAppearance(category).iconKey,'home');assert.equal(resolveCategoryAppearance(category).color,'#176a52');assert.deepEqual(category,copy);
});
