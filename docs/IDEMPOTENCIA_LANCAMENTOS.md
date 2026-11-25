# Idempotência de importações e lançamentos manuais

Situação: **Etapa 1 (infraestrutura e backend) implementada, aguardando aprovação.** A proteção só vale para requisições que enviam `idempotencyKey`. **Os formulários atuais ainda não enviam a chave**, então a correção **não está completa** até a etapa de interface. A migration `0012` foi criada e testada somente em D1 descartável. Ela **não** foi aplicada no D1 da revisão (porta 5174) nem em produção.

## Problema

Repetir uma operação (timeout, resposta perdida, clique duplicado, dois dispositivos) gravava tudo de novo:

| Operação | Sem chave (formulários atuais) | Com chave (Etapa 1) |
|---|---|---|
| Confirmar importação (`POST /api/imports`) | Segundo lote inteiro | Lote original devolvido, nada gravado |
| Criar despesa (`POST /api/finance`, `type: "expense"`) | Segundo gasto | Mesmo gasto devolvido |
| Criar compra parcelada | Todas as parcelas de novo (3 viram 6) | Mesmas parcelas devolvidas |
| Criar receita (`POST /api/finance`, `type: "income"`) | Segunda receita | Mesma receita devolvida |

O caminho sem chave continua coberto pelos três testes `todo` de `tests/idempotency-gap-reproduction.test.mjs`. Eles falham de propósito até a interface enviar a chave.

## Migration 0012 (`drizzle/0012_request_idempotency.sql`)

Uma tabela nova, `request_idempotency`, aditiva:
- nenhuma tabela existente é alterada;
- nenhum registro é criado para operações históricas.

| Coluna | Uso |
|---|---|
| `household_id` | Família (FK). A chave é única **por família**: `UNIQUE(household_id, idempotency_key)`. |
| `idempotency_key` | Escolhida pelo cliente por intenção, formato `[0-9A-Za-z_-]{16,64}`, o mesmo das baixas e estornos. |
| `operation` | `import.commit`, `expense.create` ou `income.create`. |
| `request_hash` | SHA-256 do conteúdo **normalizado** (detecta reuso da chave com outros dados). |
| `import_batch_id` / `expense_id` / `income_id` | Resultado original, com `ON DELETE SET NULL`. |
| `installment_group_id` | Resultado de uma compra parcelada (todas as parcelas). |

Um `CHECK` restringe quais referências cada operação pode ter.

**Por que esta modelagem:**
- É uma tabela só para as três operações, com o mesmo contrato, sem `ALTER` em `expenses`, `incomes` ou `import_batches`.
- O índice único decide as corridas dentro da transação, como já acontece em 0010 e 0011.
- `ON DELETE SET NULL` mantém a chave quando o lançamento ou o lote é excluído depois. Um reenvio tardio responde "já processado" e não recria nada.
- O hash do arquivo **não** é chave: importar o mesmo arquivo de novo, com outra chave ou sem chave, continua permitido.

## Contrato da API (retrocompatível)

- **Sem `idempotencyKey`:** comportamento idêntico ao anterior, sem campos novos na resposta. A tabela nova **não é consultada**, então funciona no schema 11.
- **Chave em formato inválido:** `400`, nada gravado.
- **Primeira vez com a chave:** `201`, com a mesma resposta de antes e mais `replayed: false`.
- **Mesma chave e mesmo conteúdo:** `200` com `replayed: true` e as referências originais (`expenses`, `income` ou `batch`), sem gravar nada.
  - Se o lançamento foi excluído depois: `expenses: []`, `income: null` ou `batch: null`, e nada é recriado.
- **Mesma chave com outro conteúdo ou outra operação:** `409`, nada gravado.
- **Chave enviada a um banco sem a 0012:** `503`, nada gravado. A rota falha fechada: nunca grava sem a proteção pedida.

O hash usa só o conteúdo normalizado, calculado antes das validações que dependem do banco:
- **despesa:** valor em centavos, descrição, categoria, pagamento, integrante, data e parcelas pedidas;
- **receita:** valor em centavos, descrição, categoria, integrante e data;
- **importação:** a prévia validada inteira, antes de resolver as categorias novas (cujos ids mudam a cada tentativa).

## Atomicidade e concorrência

1. Com a chave, o servidor procura a chave na família. Se ela existir, responde `200` (mesmo hash) ou `409` (hash diferente) sem validar nem gravar. Por isso, um timeout seguido de reenvio é reconhecido mesmo se algo mudou depois da primeira gravação.
2. Se a chave não existir, a linha de `request_idempotency` entra **no mesmo `db.batch`** dos lançamentos:
   - **importação:** logo depois do `import_batches`, antes de categorias, despesas e regras;
   - **despesa simples e receita:** depois do lançamento, com `last_insert_rowid()`;
   - **parcelas:** depois de todos os lotes de inserção, com o `installment_group_id`.
3. O `batch` do D1 é uma transação. Em duas requisições simultâneas com a mesma chave, o índice único faz uma falhar **inteira**: nenhuma parcela, categoria ou regra aprendida fica para trás.
4. Depois de uma falha, a rota **consulta a chave**, sem interpretar a mensagem do banco:
   - se encontrar a chave, responde `200` ou `409`;
   - se não encontrar, a falha foi outra, a rota responde `500` e o reenvio com a mesma chave é seguro.

Como verificado em D1 real (Miniflare), detalhes em `tests/integration/request-idempotency.integration.mjs`:
- **rajadas:** 10 requisições simultâneas por operação gravam exatamente uma vez (um `201` e nove `200`): despesa, receita, 12 parcelas e uma importação que cria uma categoria nova;
- **falhas no meio do lote:** uma importação com categoria nova e regra aprendida, e uma compra em 24 parcelas (3 lotes de inserção), não deixam nada gravado, nem a chave, e o reenvio conclui uma vez;
- **mesma chave com conteúdo diferente, em paralelo com a original:** um `201` e um `409`.

## Backup e restauração

- O exportador detecta o schema do banco:
  - com `request_idempotency`, gera **backup 12**, incluindo a tabela;
  - sem ela, gera **backup 11** completo, como antes. Por isso o backup continua funcionando no D1 da revisão, que segue no schema 11.
- A validação aceita backups 7 a 12. A versão 12 confere formato da chave e do hash, forma por operação, chave única por família e vínculos com família, lote, despesa e receita, mesmo se os hashes do arquivo forem recalculados.
- A restauração aceita um backup **igual ou mais antigo** que o destino; as tabelas novas ficam vazias. Um backup 12 num destino 11 é recusado sem gravar.
- **Atenção:** o código antigo (`main`, schema 11) recusa um banco com a tabela nova, que trata como tabela desconhecida. Depois da 0012 aplicada, só o código novo faz backup pelo app (ver `PREPARACAO_PUBLICACAO.md`).

## Clientes antigos

Nada muda para quem não envia a chave: mesmas validações, mesmas respostas, sem campos novos e sem consulta à tabela nova. A garantia de não duplicar **exige** a chave. Hoje, nenhum formulário a envia.

## Pendente para a etapa de interface

- **Gerar a chave por intenção:**
  - **lançamento manual:** ao abrir o formulário;
  - **importação:** ao confirmar a conferência;
  - **renovação:** só depois de um sucesso ou de uma recusa definitiva.
- **Guardar a chave enquanto o resultado for incerto:** em memória e no `sessionStorage` por família e pessoa, no padrão das baixas (`viewerKey`), para sobreviver a fechar, navegar e recarregar.
- **Tratar as respostas:** `replayed: true` como sucesso, `409` como conflito e `503` como "tente mais tarde", sem oferecer descarte enquanto o resultado for incerto.
- **Ao concluir:** converter os três testes `todo` (sem chave) em testes de interface que confirmem o envio da chave.

**Retenção:** as linhas são pequenas e não há limpeza automática nesta etapa. Uma limpeza indexada depois de 90 dias pode ser adicionada depois.

## Ordem segura de implantação

1. Aprovar esta etapa.
2. Ensaiar a 0012 numa cópia do backup (local e de produção), comparando todas as linhas e verificando `integrity_check` e `foreign_key_check`.
3. Aplicar a 0012 **junto com ou depois de** 0008 a 0011, e **antes** de publicar a interface que envia a chave.
   - O servidor desta etapa funciona com ou sem a 0012 enquanto os clientes não enviam a chave.
4. Publicar o servidor desta etapa.
5. Publicar a interface que envia a chave (próxima etapa).
6. Opcional, mais tarde: tornar a chave obrigatória.

**Rollback do código:**
- seguro para os lançamentos;
- o código antigo ignora a tabela, mas não consegue fazer backup com ela presente;
- a tabela não precisa ser removida.
