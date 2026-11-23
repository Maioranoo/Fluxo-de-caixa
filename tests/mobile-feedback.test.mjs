import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {buildSync} from 'esbuild';
const require=createRequire(import.meta.url);
const {createElement:h}=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const compiled={exports:{}};
const bundle=buildSync({stdin:{contents:'export * from "./app/components/mobile-feedback";',resolveDir:process.cwd()},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',packages:'external'});
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {feedbackFieldForMessage,nativeFeedbackMessage,FeedbackForm}=compiled.exports;
test('mensagens existentes apontam para campos sem atribuir falhas gerais a um campo',()=>{
 for(const [message,field] of [['Informe um valor entre R$ 0,01 e R$ 999.999.999,99.','amount'],['A descrição deve ter entre 1 e 160 caracteres.','description'],['Selecione uma categoria de entrada válida.','category'],['Selecione um integrante válido.','person'],['Selecione uma forma de pagamento válida.','payment'],['Selecione uma data válida entre 2000 e 2200.','date'],['O número de parcelas deve ser um inteiro entre 1 e 60.','installments'],['Informe um nome com letras e até 60 caracteres.','name']])assert.equal(feedbackFieldForMessage(message),field);
 for(const message of ['Falha de conexão. A operação não foi confirmada.','Não foi possível salvar a categoria.','Categoria com lançamentos vinculados não pode ser excluída.'])assert.equal(feedbackFieldForMessage(message),null);
});
test('validade nativa preserva restrições e produz orientação em português',()=>{
 assert.equal(nativeFeedbackMessage({valueMissing:true},'Descrição'),'Preencha Descrição.');
 assert.equal(nativeFeedbackMessage({valueMissing:true},'Categoria',true),'Selecione Categoria.');
 assert.equal(nativeFeedbackMessage({typeMismatch:true},'E-mail'),'Informe E-mail em um formato válido.');
 assert.equal(nativeFeedbackMessage({rangeUnderflow:true},'Data',false,'Data fora do limite.'),'Data fora do limite.');
});
test('feedback não modifica controles, atributos ou estrutura desktop/SSR',()=>{
 const props={className:'form','aria-busy':true,onSubmit:()=>{}};
 const child=h('label',null,'Descrição',h('input',{required:true,value:'',onChange:()=>{}}));
 assert.equal(renderToStaticMarkup(h(FeedbackForm,{...props,feedback:{message:'A descrição deve ter entre 1 e 160 caracteres.',tone:'error'}},child)),renderToStaticMarkup(h('form',props,child)));
});
const mobileCompiled={exports:{}};
new Function('require','module','exports',bundle.outputFiles[0].text)(name=>name==='react'?{...require('react'),useSyncExternalStore:()=>true}:require(name),mobileCompiled,mobileCompiled.exports);
test('mobile preserva inputs de arquivo, radio e checkbox sem filhos e bloqueia ações durante espera',()=>{
 const {MobileFeedbackFields}=mobileCompiled.exports;
 const html=renderToStaticMarkup(h(MobileFeedbackFields,{busy:true},h('fieldset',null,...['file','radio','checkbox','hidden'].map(type=>h('input',{key:type,type})),h('button',null,'Salvar'))));
 assert.equal((html.match(/disabled=""/g)||[]).length,5);
 assert.match(html,/role="status"/);
});
test('erro de regra existente associa mensagem ao campo e ao leitor de tela',()=>{
 const {MobileFeedbackFields}=mobileCompiled.exports;
 const html=renderToStaticMarkup(h(MobileFeedbackFields,{feedback:{message:'A descrição deve ter entre 1 e 160 caracteres.',tone:'error'}},h('label',null,'Descrição',h('input',{value:'123',onChange:()=>{}}))));
 assert.match(html,/aria-invalid="true"/);assert.match(html,/aria-describedby="([^"]+)-error"/);
 assert.match(html,/A descrição deve ter entre 1 e 160 caracteres/);
});
