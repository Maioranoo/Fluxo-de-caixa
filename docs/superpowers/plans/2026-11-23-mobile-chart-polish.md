# Fase 1.8 — Acabamentos mobile dos gráficos

**Objetivo:** Cinco maiores categorias + agrupamento visual Outras; arredondamento consistente, contraste, teclado e responsividade, preservando dados, desktop e PDF.
**Arquitetura:** Modelo de apresentação separado dos totais financeiros. Percentuais em décimos distribuídos por maiores restos com aritmética inteira; o subtotal de Outras soma os décimos dos filhos. A lista expandida substitui o subtotal pelos filhos para não contar percentuais duas vezes. Identidades reais continuam por ID/tipo; Outras nunca navega como categoria.
**Referência:** Solicitação Fase 1.8 desta conversa; composição FINORA e tokens atuais em DESIGN.md/PRODUCT.md.

## Restrições
Somente feature/finora-mobile-ui; sem mudanças em APIs, schema, dados financeiros, permissões, desktop ou impressão. Sem commit/push/merge/deploy. Cenários extremos via respostas sintéticas no navegador, sem semear o D1.

## Etapas
- [x] Escrever testes de agrupamento, identidade, soma 100%, imutabilidade e extremos; observar falha inicial.
- [x] Implementar o modelo mobile e a legenda expansível; guardar expansão no contexto mobile existente.
- [x] Acrescentar contornos/separadores, foco e teclado; manter proporções e cores originais.
- [x] Validar Aurora/Ipê reais locais e cenários sintéticos de muitas categorias, nomes iguais/longos, cores repetidas/claras, valores extremos, privacidade e vazio em 320–800px.
- [x] Executar build/testes/lint, comparar desktop/impressão e rever navegação com ID/tipo/mês. Apresentar sem commit.

## Cuidados
Nenhum ID artificial pode chegar ao Extrato. A geometria usa razões exatas, não percentuais arredondados. Zero não fabrica gráfico de 100%. Valores ocultos não aparecem em títulos, descrições ou atributos. Categorias menores continuam com controles equivalentes de ao menos 44px na legenda. Preferência de movimento reduzido não pode ser ignorada.

## Resultado
Build e 216 testes aprovados; lint sem avisos. Mantidos os oito erros preexistentes do TypeScript. Aurora/Ipê: dados reais locais + respostas sintéticas de 13 grupos, homônimas, categoria real chamada Outras, cores repetidas/claras, categorias legadas, valores extremos e vazio. Percentuais fechados/expandidos somam 100%; geometria soma 360 graus com razões originais. Teclado, foco de retorno, áreas equivalentes >=44px, 320/390/600/800px, movimento reduzido e árvore de acessibilidade com valores ocultos verificados. Sete telas desktop e impressão em 390/1440px sem diferença de pixels; handlers financeiros idênticos. Sem alterações de dados financeiros; integridade e chaves estrangeiras locais OK. Nenhum commit ou publicação.
