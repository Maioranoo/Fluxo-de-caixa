# Alertas internos — Fase 3.3

## Fluxo explícito

- POST `/api/budgets/alerts`, JSON `{ "month": "2026-11" }`. É o único comando que registra novos alertas.
- A tela Metas oferece **Verificar alertas**. Salvar/criar um limite também verifica os orçamentos do mês, como parte desse fluxo explícito de gravação.
- Operações financeiras confirmadas no aplicativo também verificam automaticamente os meses afetados: criação/edição/exclusão de despesas, recategorização, confirmação de importação e exclusão de lote. Avisos dispensáveis aparecem em uma região global não modal, mesmo fora de Metas.
- Abrir telas ou consultar GET `/api/budgets` não registra recibos. Não há polling, notificações externas ou vibração. A verificação ocorre em uma fila independente, depois do sucesso financeiro; falhas não bloqueiam nem desfazem a operação confirmada e são informadas separadamente.
- A competência e a família são as selecionadas em Metas. O servidor determina a família pela autorização existente, nunca por um ID fornecido no corpo.
- Nenhum limite bloqueia lançamentos. Orçamento geral e limites por categoria continuam independentes.

## Registro e concorrência

A estrutura existente da 0009 se chama `budget_alert_receipts`. Não há nova migração ou alteração de schema. O índice único `(budget_id, threshold)` é a garantia persistente de deduplicação.

O comando valida a competência e a precisão financeira e executa um único INSERT/SELECT atômico. O consumo é reavaliado nesse comando usando a mesma expressão da consulta de orçamentos: `reference_month` quando preenchido, ou mês de `occurred_at`. A comparação de limiares usa aritmética inteira; não recebe valores calculados pelo navegador. O servidor captura os valores do aviso no mesmo comando que insere os recibos.

Todos os patamares alcançados ainda não registrados são inseridos, com ON CONFLICT DO NOTHING. RETURNING informa somente o que aquela requisição efetivamente registrou. Os retornos são consolidados no maior patamar novo por orçamento. Assim, um salto acima de 100% grava 80/90/100, mas produz um único aviso. Requisições concorrentes e outros dispositivos não recebem novamente os mesmos eventos.

Editar limites ou reduzir o consumo não apaga recibos. Uma verificação posterior só anuncia patamares inéditos. Recibos históricos parciais não fazem anunciar um patamar inferior ao maior já registrado. A exclusão do orçamento segue o CASCADE existente da 0009; recriação é uma nova identidade.

## Apresentação e dispensa

Os avisos ficam em Metas e são dispensados por botão acessível. A dispensa remove apenas a apresentação local, sem apagar recibos ou alterar finanças. Novos eventos do mesmo orçamento substituem o aviso anterior. Se o consumo cair abaixo do patamar ou o orçamento for excluído, a atualização dos dados remove o aviso transitório obsoleto. Mudar mês/família ou sair da tela também encerra essa apresentação; eventos já registrados não são reemitidos.

Nos fluxos financeiros, o aviso global identifica a competência afetada e utiliza a mesma linguagem privada. Um aviso é exibido por vez; os demais ficam disponíveis na sequência de dispensa. O componente é vinculado à família ativa, cancela requisições e limpa a apresentação ao trocar de família. Uma mudança apenas do mês da tela não descarta verificações de operações já confirmadas na mesma família.

As respostas de gravação acrescentam somente `affectedMonths`, mantendo os campos anteriores. Criação de parcelas informa todos os meses criados; edição captura competência anterior/posterior no batch da alteração; exclusões derivam os meses das despesas realmente excluídas por RETURNING. Na exclusão de lote, isso inclui despesas movidas para competências diferentes da referência original. Categorias criadas pelo lote são preservadas enquanto houver limites vinculados, conforme a proteção existente da 0009.

A fila coalesce meses pendentes e reavalia alterações ocorridas durante uma requisição. Versões por mês impedem apresentar snapshots obsoletos. Se uma resposta antiga já ganhou recibos, os eventos são retidos temporariamente e reconciliados por uma consulta GET com o consumo atual, sem emitir novamente ou perder silenciosamente o recibo ganho. A fila não recalcula totais financeiros no navegador.

No mobile privado, mensagens e atributos acessíveis não expõem quantias, percentuais ou severidade. O desktop mantém a política existente de valores visíveis. Avisos usam regiões de status, teclado e botões de pelo menos 44 px. Novos avisos são trazidos para a área visível, com espaço para a barra inferior, sem movimento animado nem roubo de foco. Uma verificação acionada por salvamento durante outra em andamento fica na fila, sem perder os novos patamares.

## Limite de entrega

O registro persistente precede a apresentação, como na referência FINORA. Se o servidor confirmar o recibo e a resposta se perder, ou o usuário sair antes de recebê-la, o aviso não é reenviado. Isso privilegia não duplicar alertas entre dispositivos; não é uma fila de entrega garantida. A interface informa quando não consegue confirmar a verificação. Não são feitas tentativas automáticas do mesmo comando por falha de rede.

## Verificação local

- `npm test`: build e testes determinísticos de limiares, precisão, autorização, privacidade, consumos e deduplicação.
- `npm run lint`.
- `node tests/integration/budget-alerts-local.integration.mjs`: execução explícita com gravações somente no D1 fictício guardado da worktree. Valida concorrência real, imports e alterações de despesas. Cria e valida backup antes, remove só seus registros temporários e compara a massa anterior.
- `node --experimental-strip-types tests/integration/automatic-budget-alerts-local.integration.mjs`: valida acionamento a partir de metadados confirmados, fila, parcelas, competências importadas, exclusão de lotes com meses diferentes e preservação de categorias vinculadas a limites em Aurora/Ipê. Gera backup e remove exclusivamente suas fixtures.
- Validação no navegador local: mobile/desktop, dispensa sem repetição, salvamento automático, estados privados, meses/famílias e corrida entre verificação e edição.

O backup/restauração do schema 9 já inclui os recibos. Nenhuma tabela de consumo, valor calculado persistido ou estado de UI foi acrescentado.
