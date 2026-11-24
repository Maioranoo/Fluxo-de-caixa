# Estornos auditáveis de baixas — Fase 4.4.1

Somente backend. Migração aditiva `drizzle/0011_settlement_reversals.sql`. Nenhuma alteração visual.

## Modelagem escolhida

**Registro de estorno + lançamento efetivo.** Um estorno é uma linha imutável em `settlement_reversals` ligada a uma baixa. A baixa e o lançamento gerado por ela (despesa ou receita) continuam armazenados exatamente como foram gravados. Um lançamento é **efetivo** quando não está vinculado a uma baixa estornada; somente lançamentos efetivos entram em saldo, Resumo, Extrato, Relatórios (1, 3 e 12 meses), comparativos, consumo de orçamentos e alertas.

Alternativas descartadas:

| Alternativa | Problema |
| --- | --- |
| Excluir a despesa/receita | Perde o registro financeiro original e exige quebrar a FK que protege o vínculo. |
| Lançamento negativo compensatório | Telas, gráficos, validadores e o contrato da API assumem valores positivos; apareceria como "despesa de −R$ 400" no Extrato e poderia cair em outra competência, transformando silenciosamente a operação. |
| Coluna de status em `expenses`/`incomes` | Altera tabelas centrais, todos os escritores e a compatibilidade dos backups das versões anteriores. |

A definição de "efetivo" está em um único lugar (`app/lib/server/effective-entries.ts`) e é aplicada nas sete leituras financeiras: Resumo (despesas e receitas), Relatórios/comparativos (despesas e receitas), Extrato (despesas e receitas) e consumo de orçamentos (que também alimenta os alertas). Verificações de vínculo (categoria em uso, forma de pagamento, exclusão de lote) continuam enxergando todo o histórico.

## Competência e histórico

- O estorno anula a baixa **na competência original** do lançamento (correção de erro). Relatórios e orçamentos de meses passados passam a não conter aquele valor; não é criado nenhum lançamento no mês do estorno.
- O estorno registra justificativa, autor (nome do integrante autenticado, nunca enviado pelo navegador), data (`reversed_on`, fuso America/Sao_Paulo) e horário de criação.
- O histórico de baixas (`GET /api/commitments/settlements?commitmentId=`) devolve todas as baixas, cada uma com `reversal: null` ou `{id, reason, reversedBy, reversedOn, createdAt}`.
- O lançamento estornado deixa de aparecer no Extrato e nas listas de lançamentos do mês; continua no banco, vinculado à baixa, e no backup.
- Recibos de alertas de metas já emitidos permanecem (histórico); o consumo recalculado não gera novos alertas para patamares já avisados.

## Efeito no compromisso

`settledCents`, `remainingCents`, `status` e `settlementCount` consideram apenas baixas válidas; `reversalCount` informa quantas foram estornadas. Exemplo: conta de R$ 1.000 com pagamento de R$ 400 estornado volta a R$ 1.000 restantes (pendente). Com várias parciais, estornar uma recalcula apenas o seu valor. Após o estorno, uma nova baixa correta pode ser registrada; a soma bruta de todas as baixas pode passar do valor do compromisso, mas a soma das baixas válidas nunca passa. O compromisso continua sem poder ser excluído (o histórico o mantém); o valor não pode ficar abaixo das baixas válidas.

## API

`POST /api/commitments/settlements/reversals` — autenticação e família existentes, mesma origem, JSON (máx. 4 KB), `private, no-store`.

| Entrada | `{settlementId, idempotencyKey, reason}` (justificativa 3–300 caracteres) |
| --- | --- |
| 201 | `{reversal, settlement, commitment, affectedMonths, replayed:false}` |
| 200 | mesma resposta com `replayed:true` (mesma chave e mesmos dados) |
| 400 | entrada inválida, inclusive campos de valor/autor enviados pelo navegador |
| 403 | recebível em família sem entradas |
| 404 | baixa inexistente ou de outra família (lançamentos comuns não têm baixa e não são estornáveis) |
| 409 | baixa já estornada ou chave reutilizada com outros dados |

`affectedMonths` traz a competência original da despesa estornada (vazio para recebimentos), para a interface acionar a fila de alertas existente. Não há edição nem exclusão de estornos.

## Atomicidade e concorrência

O estorno é um único `INSERT … SELECT` com a guarda inteira (baixa da família, `allowIncome`, ainda não estornada, chave não usada), executado em um lote D1 com uma asserção de invariantes (baixas válidas ≤ valor do compromisso, no máximo um estorno por baixa, lançamento presente). O efeito financeiro é derivado da existência do registro, então não há segunda gravação a sincronizar. `UNIQUE(settlement_id)` garante um estorno por baixa e `UNIQUE(household_id, idempotency_key)` garante idempotência, mesmo com requisições simultâneas. As baixas passaram a calcular saldo restante e invariantes somente com baixas válidas, de modo que um estorno libera o saldo para uma nova baixa sem permitir excesso.

## Vínculos

Lançamentos de baixas (estornadas ou não) continuam somente leitura em `/api/finance`; FKs `ON DELETE RESTRICT` impedem apagar a baixa estornada, seu lançamento e o próprio estorno. Lançamentos comuns não podem ser estornados por esta operação.

## Backup

O exportador passa a gerar o **schema 11**, com `settlement_reversals`. Backups 7–10 continuam restauráveis em destino vazio, com a tabela nova vazia. A validação confere família, unicidade por baixa e por chave, justificativa, autor e data dos estornos, e passa a somar apenas baixas válidas ao verificar o limite do compromisso.

## Verificação

- `tests/settlement-reversals.test.mjs`, `tests/settlement-reversals-api.test.mjs`, `tests/reports-api.test.mjs` (relatórios), `tests/commitment-backup.test.mjs` (schema 11).
- `tests/integration/settlement-reversals.integration.mjs` via `node scripts/test-backup-local.mjs` (D1 real descartável): estornos simultâneos, mesma chave em paralelo, estorno concorrente com nova baixa, falha no lote, isolamento e backup.

## Aplicação ao D1 local

A migração **não** foi aplicada ao D1 da revisão. Enquanto ela não for aplicada (com o procedimento de backup validado usado na 0010), o servidor local da revisão executando este código responde erro nas consultas financeiras, porque as leituras passam a consultar `settlement_reversals`.
