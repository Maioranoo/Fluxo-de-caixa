# Idempotência de importações e lançamentos manuais (proposta)

Situação: **proposta para aprovação**. Nada desta proposta foi implementado. Nenhuma migration foi criada ou aplicada, e o código atual não consulta tabelas novas.

## Problema confirmado

Os testes `tests/idempotency-gap-reproduction.test.mjs`, marcados como `todo`, reproduzem o problema num banco SQLite descartável em memória. Eles falham hoje, documentando a falha, sem quebrar a suíte.

| Operação | O que acontece num retry com o mesmo conteúdo |
|---|---|
| Confirmar importação (`POST /api/imports`) | Um segundo lote inteiro é gravado: `import_batches` mais todas as despesas, somando em dobro na competência. |
| Criar despesa (`POST /api/finance`, `type: "expense"`) | Um segundo gasto é gravado. |
| Criar compra parcelada | Todas as parcelas são gravadas de novo (3 viram 6). |
| Criar receita (`POST /api/finance`, `type: "income"`) | Mesmo comportamento da despesa. Foi verificado no código; não há teste próprio. |

**Causas:**
- A importação gera o identificador do lote no servidor (`randomSafeId()`) a cada requisição. Nada liga um retry à requisição original.
- `idx_import_batches_household_hash` (`0005`) e `idx_expenses_household_fingerprint` não são UNIQUE. São heurísticas de aviso na prévia, não garantias. Também não poderiam virar UNIQUE: o mesmo arquivo pode ser importado de propósito em outra competência, e duas compras iguais no mesmo dia são legítimas.
- Criar lançamento manual não tem chave alguma. Hoje a única proteção é o botão desabilitado no navegador, que não cobre resposta perdida, timeout, recarregamento nem dois dispositivos.

Uma correção feita só no navegador seria uma falsa garantia, por isso não foi feita.

## Menor solução robusta

O modelo é o mesmo já aprovado para as baixas (0010) e os estornos (0011): uma **chave de idempotência escolhida pelo cliente por intenção**, reutilizada em todas as tentativas e **persistida no servidor na mesma transação** que os lançamentos.

### Migration 0012 (aditiva; só criar após aprovação)

```sql
-- Proposta. Não aplicar sem aprovação.
CREATE TABLE `request_idempotency` (
 `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
 `household_id` integer NOT NULL REFERENCES `households`(`id`),
 `idempotency_key` text NOT NULL CHECK (length(`idempotency_key`) BETWEEN 16 AND 64 AND `idempotency_key` NOT GLOB '*[^0-9A-Za-z_-]*'),
 `operation` text NOT NULL CHECK (`operation` IN ('import.commit','expense.create','income.create')),
 `request_hash` text NOT NULL CHECK (length(`request_hash`)=64),
 `import_batch_id` integer REFERENCES `import_batches`(`id`) ON DELETE SET NULL,
 `expense_id` integer REFERENCES `expenses`(`id`) ON DELETE SET NULL,
 `income_id` integer REFERENCES `incomes`(`id`) ON DELETE SET NULL,
 `installment_group_id` text,
 `created_at` text NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX `idx_request_idempotency_key` ON `request_idempotency` (`household_id`,`idempotency_key`);
```

**Por que uma tabela única e separada:**
- Não altera `expenses`, `incomes` nem `import_batches`, que são grandes e antigas. É só uma tabela nova, sem `ALTER` nas tabelas existentes.
- Atende as três operações com o mesmo contrato.
- O código antigo ignora a tabela, então funciona com o schema 12.
- `ON DELETE SET NULL` preserva a chave quando o lançamento é excluído depois. Um retry tardio responde "já processado" em vez de recriar o gasto.

### Contrato da API (retrocompatível)

- O campo `idempotencyKey` passa a ser aceito em `POST /api/imports` e em `POST /api/finance` (`expense` e `income`). Formato: `[0-9A-Za-z_-]{16,64}`, o mesmo das baixas.
- **Sem chave:** comportamento atual, para clientes antigos durante a transição. Quando todos os clientes enviarem a chave, ela pode virar obrigatória.
- **Com chave, primeira vez:** `201`.
- **Mesma chave e mesmo conteúdo:** `200` com `replayed: true` e as referências originais, sem gravar nada.
- **Mesma chave com conteúdo diferente:** `409` ("chave já usada com dados diferentes").

### Atomicidade e concorrência

1. O servidor valida o corpo como hoje e calcula `request_hash`: SHA-256 do JSON canônico do corpo **já normalizado**, sem campos voláteis. Na importação, entram as linhas selecionadas com seus valores, datas, categorias, competência e modo.
2. O primeiro comando do `db.batch` existente passa a ser `INSERT INTO request_idempotency (...)`. Os demais (lote, categorias novas, despesas, regras aprendidas) continuam iguais. Para receita e despesa, um `UPDATE request_idempotency SET expense_id/income_id=last_insert_rowid()` fecha o batch. Na compra parcelada, guarda-se o `installment_group_id`.
3. O `db.batch` do D1 é uma transação. Se duas requisições com a mesma chave chegarem juntas, o índice UNIQUE faz uma delas falhar **inteira**, sem nenhum lançamento.
4. Ao falhar, a rota **consulta a chave** (não interpreta a mensagem de erro do banco):
   - linha com o mesmo hash: `200 replayed`;
   - hash diferente: `409`;
   - nenhuma linha: a falha foi outra, então `500`. O cliente reenvia com a mesma chave sem risco.
5. Não há janela entre "verificar" e "gravar": a garantia vem do índice dentro da transação, como em 0010 e 0011.

### Cliente

- **Importação:** a chave é gerada quando a conferência é confirmada (um arquivo e uma prévia formam uma intenção). Fica em memória e em `sessionStorage` por família e pessoa, no mesmo padrão já usado nas baixas (Etapa 4). Em caso de timeout ou resposta perdida, a tela mostra "Importação sem confirmação" com "Verificar" e "Reenviar com a mesma identificação". Não oferece descarte enquanto o resultado for incerto.
- **Lançamento manual:** a chave é gerada ao abrir o formulário e renovada só depois de um sucesso ou de uma recusa definitiva (4xx na primeira tentativa). Um timeout mantém a chave.
- **Verificação:** um `GET` opcional por chave (`/api/requests?key=`) devolve o estado sem efeito colateral. Opcionalmente, porque reenviar a mesma chave já é seguro.

### Retenção

As linhas são pequenas. A sugestão é mantê-las por pelo menos 90 dias, com limpeza indexada no mesmo job probabilístico que já limpa os limites de requisição. Retries depois de 90 dias não são um cenário real.

### Fora do escopo (decisão de produto)

Bloquear a importação do *mesmo conteúdo* com outra chave, ou seja, o mesmo arquivo importado de propósito duas vezes, é uma regra de negócio, não idempotência. A recomendação é manter o aviso atual da prévia e, opcionalmente, reavaliar no servidor os fingerprints já existentes, exigindo confirmação explícita por linha.

## Testes necessários na implementação

1. Converter os três testes `todo` em testes normais: retry de importação, de despesa e de parcelado com a mesma chave sem duplicar, com `200 replayed` e as mesmas referências.
2. Mesma chave com outro conteúdo: `409`, sem nenhuma gravação.
3. Concorrência: duas requisições simultâneas com a mesma chave geram exatamente um lote ou lançamento. Validar no D1 local (Miniflare), onde o `batch` é transacional.
4. Falha no meio do batch (por exemplo, categoria inválida): nada gravado, nem a chave. O reenvio funciona.
5. Lançamento excluído depois: retry com a chave antiga não recria.
6. Isolamento: a mesma chave em famílias diferentes não colide, e uma família não descobre a chave de outra.
7. Sem chave: comportamento idêntico ao atual (regressão).
8. Backup e restauração: incluir `request_idempotency` como tabela da versão 12 em `BACKUP_TABLES` e na validação, aceitando backups 7 a 11 sem a tabela.
9. Interface: timeout com o resultado gravado e com o resultado perdido, recarregamento e duas pessoas na mesma aba, como nas baixas.

## Ordem segura de implantação

1. Aprovar a proposta e o texto da migration.
2. Ensaiar a 0012 numa cópia do backup local e de produção, comparando todas as linhas antes e depois e verificando integridade e chaves estrangeiras.
3. Aplicar a 0012 **antes** do código que a usa. O código antigo continua funcionando com a tabela vazia.
4. Publicar o servidor que aceita a chave sem exigi-la.
5. Publicar o cliente que sempre envia a chave. Pode ser no mesmo deploy, porque o servidor já aceita.
6. Opcional, mais tarde: tornar a chave obrigatória.

**Rollback:** voltar o código é seguro, porque o código antigo ignora a tabela. A tabela não precisa ser removida.
