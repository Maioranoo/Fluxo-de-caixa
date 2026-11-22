import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';

const require=createRequire(import.meta.url),compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export {MobileAdministration} from "./app/components/mobile-administration";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {createElement}=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const data={isAdmin:true,household:{id:1,name:'Aurora',allowIncome:true},households:[{id:1,name:'Aurora',allowIncome:true},{id:2,name:'Ipê',allowIncome:false}],members:[{id:1,name:'Ana Exemplo',email:'ana@example.test',role:'owner'},{id:2,name:'Bruno Exemplo',email:'bruno@example.test',role:'member'}]};
const props={data,selectedHousehold:'1',adminForm:{name:'',allowIncome:false,members:[{name:'',email:''}]},memberForm:{name:'',email:''},isPending:()=>false,onSelectHousehold(){},onBack(){},onAdminFormChange(){},onMemberFormChange(){},onCreateHousehold(){},onSaveMember(){},onEditMember(){},onRemoveMember(){},onSetIncome(){}};
const render=overrides=>renderToStaticMarkup(createElement(compiled.exports.MobileAdministration,{...props,...overrides}));

test('família ativa, permissões e integrantes são identificados sem misturar famílias',()=>{
 const html=render();assert.match(html,/Família ativa/);assert.match(html,/Família selecionada/);assert.match(html,/Aurora/);assert.match(html,/Ipê/);assert.match(html,/ana@example.test/);assert.match(html,/bruno@example.test/);assert.match(html,/Editar Ana Exemplo/);assert.match(html,/Remover Bruno Exemplo/);assert.match(html,/Somente despesas/);assert.match(html,/Receitas e despesas/);
});
test('integrante comum não recebe formulários nem lista administrativa',()=>{
 assert.equal(render({data:{...data,isAdmin:false}}),'');
});
test('formulários mantêm limites, e-mail obrigatório, receitas e integrantes iniciais',()=>{
 const html=render();assert.match(html,/maxLength="80"/);assert.match(html,/maxLength="254"/);assert.match(html,/type="email"/);assert.match(html,/Nome do integrante 1/);assert.match(html,/E-mail do integrante 1/);assert.match(html,/Criar família/);assert.match(html,/Adicionar integrante/);assert.match(html,/Backup de todas as famílias/);assert.doesNotMatch(html,/Excluir família|Renomear família/);
});
test('operações pendentes desabilitam controles e expõem o carregamento',()=>{
 const html=render({isPending:()=>true});assert.match(html,/aria-busy="true"/);assert.match(html,/Criando família…/);assert.match(html,/Adicionando…/);assert.match(html,/disabled=""/);
});
test('ausência de integrantes orienta adicionar acesso e preserva texto literal seguro',()=>{
 const html=render({data:{...data,members:[],household:{...data.household,name:'<Família>'}}});assert.match(html,/Nenhum integrante/);assert.match(html,/&lt;Família&gt;/);assert.doesNotMatch(html,/<Família>/);
});
