# Extrato histórico mobile — Fase 2.4

## Consulta

`GET /api/statement?month=2026-11`
`GET /api/statement?from=2026-09&to=2026-11&type=expense`
`GET /api/statement?all=true&limit=50`

Períodos são meses de competência inclusivos (2000–2200), mutuamente exclusivos. O modo completo inclui registros sem competência em um grupo próprio, sem inventar uma data.

Filtros opcionais: `type=all|expense|income`, `category=all|uncategorized|ID`, `categoryType=expense|income` (obrigatório para ID), `q` (até 160 caracteres; descrição ou categoria, sem diferenciar caixa/acentos portugueses), `payment` (chave), `limit=1..100` (padrão 50), `cursor`. Parâmetros desconhecidos, duplicados, conflitantes e cursores inválidos são rejeitados. Busca contém texto literal; `%` e `_` não viram curingas.

Autenticação e família usam o mecanismo existente, com bootstrap desabilitado nesta rota de leitura. Família é determinada pela autorização e `x-household-id`, nunca pela query. Categoria deve pertencer à família e ao tipo. Receitas não são consultadas/retornadas quando `allowIncome=false`; filtros de receita retornam 403.

Resposta: `household`, `query`, `rows`, `count`, `totals`, `page`. Rows possuem tipo, competência e registro compatível com os cards/detalhes existentes. Totais são calculados sobre o filtro completo: `expensesCents`, `expenseCount` e, quando permitido, `incomeCents`, `incomeCount`, `balanceCents`. Todo cálculo monetário usa soma inteira SQL e BigInt, com rejeição de números inseguros (422). Nenhuma soma de páginas determina o total exibido.

## Paginação e alterações

Ordem keyset: competência DESC, data DESC, tipo DESC (despesas antes de receitas em empate), ID DESC. Identidades são `(tipo, ID)`. Despesas importadas usam `referenceMonth` para competência; a data original continua visível. Não há OFFSET nem carga automática de todo o histórico no navegador.

O cursor versionado transporta a chave composta, hash do escopo autorizado e revisão SHA-256 do conjunto filtrado. É opaco para a UI, não é uma credencial nem substitui autorização. Todas as consultas SQL continuam restritas à família. Validação estrutural, escopo e existência da âncora são obrigatórios. O cursor não precisa de novo segredo ou tabela.

O mesmo batch de SELECTs obtém família/categoria, totais, revisão e página. A revisão usa JSON em blocos de até 64 registros, ordenado deterministicamente, incluindo todos os campos retornados mutáveis; evita um agregado SQLite único de tamanho ilimitado. Alterações relevantes, inclusive remoção, inclusão e edição, retornam 409 antes de devolver outra página da sequência. O cliente descarta as páginas incompatíveis, reinicia no início e apresenta aviso; não concatena conjuntos diferentes. Há cache limitado a oito consultas em memória do painel, cancelamento de leituras substituídas e conferência da família/permissão na resposta. Histórico do navegador guarda apenas período, filtros, seleção e número de páginas, sem registros financeiros.

## Interface e compatibilidade

Extrato mobile: um mês, intervalo de meses ou histórico completo; grupos por competência, carregar mais, totais integrais, busca/filtros, privacidade e estados vazios/erro. Relatórios de 1/3/12 meses abrem diretamente toda a janela com categoria por ID/tipo; o antigo aviso de limite mensal do Extrato foi retirado. Impressão/PDF continuam mensais e identificados.

Detalhes e gravações reutilizam formulários, confirmações e `/api/finance` existentes. Registros carregados historicamente são procurados somente na família/revisão ativa. Ao mover um registro histórico para o mês atual, a reconciliação da UI insere o registro nos dados mensais, sem modificar competência ou regras financeiras. Exclusões de compras parceladas continuam usando a regra existente.

Desktop permanece mensal, sem redesenho nem consulta histórica adicional. `/api/finance`, `/api/reports`, schema, autenticação e regras financeiras não foram modificados.

## Validação

- SQLite em memória: 3.232 movimentações, cursores, totais, categoria homônima, importação, parcela, alterações/removidos e dados de outra família.
- `node tests/integration/statement-read.integration.mjs`: 19 combinações de período/filtros e 45 páginas reais, confrontadas com o D1 local aberto somente para leitura; zero duplicações/perdas, 27 despesas e 6 receitas originais, integridade e chaves estrangeiras válidas.
- Navegador local: período completo/customizado, páginas reduzidas via teste, pesquisa, privacidade, 320–800 px, Aurora/Ipê, Report → Statement → Return e reset409 com aviso.
- Testes de gravação usam apenas registros temporários criados pela API no D1 fictício, após cópia restaurável do estado. Testados edição histórica, migração de data para o mês atual com Resumo correto, receita, exclusão de grupo parcelado e Ipê. Todos temporários removidos; conteúdo dos registros originais comparado antes/depois sem mudanças. Apenas os contadores autoincrementais e técnicos de requisições avançam normalmente.
- Artefatos e backups ficam ignorados em `outputs/finora-historical-statement-review`; não fazem parte do código versionado.
