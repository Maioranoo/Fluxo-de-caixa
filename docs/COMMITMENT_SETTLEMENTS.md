# Baixas e pagamentos parciais — Fase 4.2

Somente backend. Sem migração nova: a 0010 já contém as restrições necessárias. Nenhuma interface foi alterada.

## Regras

- Cada baixa de conta a pagar gera exatamente uma despesa; cada baixa de conta a receber gera exatamente uma receita, somente em família com `allowIncome=true`.
- Baixas totais ou parciais, em centavos inteiros. Nenhuma baixa pode exceder o saldo restante. Pago/recebido, restante e situação (`pending`, `partial`, `settled`, `canceled`, `overdue`) continuam derivados das baixas registradas.
- Compromissos cancelados (inclusive após baixas parciais), quitados ou de outra família não aceitam baixas.
- O lançamento usa a **data efetiva** da baixa (`occurred_at`), sem `reference_month`: a competência no Extrato, nos Relatórios e nos orçamentos é o mês do pagamento, nunca o do vencimento. Datas futuras são recusadas.
- Descrição e categoria vêm do compromisso. Se o compromisso não tem categoria, a requisição pode informar uma categoria compatível (de despesa para pagar, de entrada para receber). Recebimentos exigem categoria de entrada, como as receitas manuais; pagamentos sem categoria geram despesa sem categoria, como as despesas manuais.
- Pagamentos exigem forma de pagamento da família; recebimentos não aceitam forma de pagamento. O integrante precisa pertencer à família.
- Saldos, valores pagos e família nunca são aceitos do navegador.

## Estratégia de atomicidade e concorrência

O D1 executa um `batch` como uma única transação (tudo ou nada) e serializa os gravadores: dois lotes nunca se intercalam. A baixa é **um lote com três instruções**:

1. `INSERT INTO expenses|incomes ... SELECT ... FROM commitments WHERE <guarda>`
2. `INSERT INTO commitment_settlements ... last_insert_rowid() WHERE changes()=1 AND <mesma guarda> AND <o lançamento recém-criado tem a mesma família, valor e data e ainda não está vinculado>`
3. Asserção: soma das baixas ≤ valor do compromisso e cada baixa com lançamento de mesmo valor, data e família. Violação lança erro e reverte o lote inteiro.

A guarda verifica, dentro da própria gravação: compromisso da família e do tipo, não cancelado, saldo restante ≥ valor, chave idempotente ainda não usada, integrante, forma de pagamento, categoria compatível e `allowIncome`. Uma consulta anterior serve apenas para escolher o tipo de lançamento e para explicar recusas; ela nunca autoriza a gravação.

Como a guarda é idêntica nas instruções 1 e 2 e nada entre elas altera as tabelas que ela lê, a baixa é gravada se e somente se o lançamento foi gravado. `changes()=1` e a conferência do lançamento impedem vincular uma despesa preexistente.

## Idempotência

`idempotencyKey` (16–64 caracteres `[0-9A-Za-z_-]`, gerada pelo cliente por tentativa lógica) é única por família (`UNIQUE(household_id, idempotency_key)`, 0010).

- Mesma chave e mesmos dados: devolve a baixa original com `replayed: true` (HTTP 200), mesmo que o compromisso já esteja quitado. Nenhuma movimentação nova.
- Mesma chave com dados diferentes: 409.
- Resposta perdida, timeout ou erro 500: repetir com a mesma chave grava uma única vez ou devolve a baixa já gravada.

## API `/api/commitments/settlements`

Autenticação e autorização por família existentes, sem provisionamento automático; POST exige JSON (máx. 4 KB) e mesma origem; respostas `private, no-store`.

| Método | Entrada | Resposta |
| --- | --- | --- |
| POST | `{commitmentId, idempotencyKey, amountCents, settledOn, person, paymentMethod?, categoryId?}` | 201 (nova) ou 200 (repetição): `{settlement, commitment, affectedMonths, replayed}` |
| GET | `?commitmentId=` | `{commitment, settlements}` em ordem de data efetiva |

Erros: 400 entrada inválida; 403 recebíveis sem `allowIncome`; 404 compromisso ausente ou de outra família; 409 saldo excedido, quitado, cancelado ou chave reutilizada com outros dados. Não há PATCH nem DELETE.

## Orçamentos e alertas

A despesa gerada entra no consumo do orçamento pela competência da data efetiva. O orçamento continua orientativo: nunca bloqueia pagamentos. A resposta traz `affectedMonths` (mês da data efetiva para pagamentos; vazio para recebimentos), no mesmo contrato de `/api/finance` e `/api/imports`. A interface deve repassá-lo a `createAutomaticBudgetAlertQueue().afterMutation()` depois do sucesso (Fase 3.3). Os alertas são verificados fora da transação financeira: uma falha neles não desfaz o pagamento confirmado. O servidor não registra recibos de alerta por conta própria, para não consumir avisos que o usuário ainda não viu.

## Política de vínculos

- Despesa ou receita gerada por baixa é **somente leitura** nos fluxos comuns: `PATCH`/`DELETE` em `/api/finance` retornam 409. Há uma checagem prévia para a mensagem e uma guarda `NOT EXISTS` no próprio UPDATE/DELETE; a FK `ON DELETE RESTRICT` é a última barreira no banco.
- Categoria e forma de pagamento usadas por esses lançamentos continuam protegidas pelas regras existentes (não podem ser apagadas nem mudar de tipo).
- Lançamentos de baixa nunca são importados nem parcelados; exclusão de lote e de série de parcelas não os alcança.
- Baixas são preservadas: sem edição ou exclusão. Estorno exigirá uma operação própria, auditável e atômica (baixa de reversão e lançamento compensatório), a ser definida antes de qualquer remoção. Decisão aprovada: estornos não fazem parte da Fase 4.2 e precisam existir antes de o módulo ser disponibilizado em produção.
- Editar a descrição ou a categoria do compromisso não reescreve lançamentos já gerados. O valor do compromisso não pode ficar abaixo do total baixado, e o cancelamento encerra o saldo restante preservando o histórico.

## Backup

Schema inalterado (10). O validador passa a exigir que valor e data de cada baixa coincidam com os do lançamento vinculado, além das regras da Fase 4.1.

## Verificação

- `tests/commitment-settlements.test.mjs`: regras, parciais, recebimentos, `allowIncome`, recusas, idempotência, falha injetada no lote, vínculo correto, Extrato, orçamentos e alertas.
- `tests/commitment-settlements-api.test.mjs`: rota, autenticação, CSRF, isolamento e política de vínculos em `/api/finance`.
- `tests/integration/commitment-settlements.integration.mjs` (via `node scripts/test-backup-local.mjs`, D1 real descartável): rajadas simultâneas, mesma chave em paralelo, cancelamento concorrente, isolamento entre famílias, falha no meio do lote, ausência de órfãos e ida e volta do backup.
