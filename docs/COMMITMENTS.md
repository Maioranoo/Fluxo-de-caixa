# Contas a pagar e receber — infraestrutura da Fase 4.1

Migração aditiva: `drizzle/0010_commitments.sql`. Nenhuma alteração no front-end. A criação de compromissos não gera despesas nem receitas; as baixas estão em [COMMITMENT_SETTLEMENTS.md](COMMITMENT_SETTLEMENTS.md) (Fase 4.2).

## Regras financeiras

- Compromisso é uma obrigação planejada. Criar uma conta a pagar não cria despesa; criar uma conta a receber não cria receita.
- Compromissos pendentes não entram em saldo, extrato, relatórios, orçamentos ou alertas: nenhuma dessas consultas lê as tabelas novas.
- Valores pago/recebido, restante e situação são sempre derivados das baixas; nada disso é armazenado no compromisso.
- A contabilização acontece somente na baixa efetiva (Fase 4.2), que grava no mesmo lote atômico a baixa e exatamente um lançamento.

## Persistência

`commitments`: família, tipo (`payable` | `receivable`), descrição (1–160), valor em centavos inteiros (1 a 99.999.999.999), vencimento `AAAA-MM-DD` (2000–2200, data real), categoria opcional, `canceled_at` e timestamps. CHECKs no banco repetem as validações da API.

`commitment_settlements` (gravada pela API de baixas da Fase 4.2): compromisso, família, tipo, chave idempotente, valor, data da baixa e o lançamento gerado (`expense_id` ou `income_id`).

| Garantia | Mecanismo |
| --- | --- |
| Baixa só no compromisso da mesma família e do mesmo tipo | FK composta `(commitment_id, household_id, kind)` → `commitments(id, household_id, kind)` |
| Tipo e família do compromisso imutáveis enquanto houver baixas; exclusão bloqueada | A mesma FK (`ON DELETE RESTRICT`, chave-pai não pode mudar) |
| A pagar gera despesa; a receber gera receita; nunca os dois nem nenhum | CHECK por tipo |
| Repetir a mesma requisição não cria segunda baixa | UNIQUE `(household_id, idempotency_key)` |
| Um lançamento quita no máximo uma baixa | UNIQUE parcial em `expense_id` e em `income_id` |
| Excluir o lançamento de uma baixa não a deixa órfã | FK `ON DELETE RESTRICT` para despesas e receitas |
| Categoria do compromisso não é apagada | FK `ON DELETE RESTRICT` |

Baixas parciais são linhas múltiplas por compromisso. O limite "soma das baixas ≤ valor" não cabe em CHECK; a API de baixas o aplica dentro do próprio lote de gravação, e o backup recusa baixas que excedam o compromisso.

### Situação

`canceled` (se `canceled_at`), senão `settled` (baixado ≥ valor), `partial` (baixado > 0) ou `pending`. `overdue` é verdadeiro para `pending`/`partial` com vencimento anterior a hoje no fuso `America/Sao_Paulo`.

## API `/api/commitments`

Autenticação e autorização por família existentes, sem provisionamento automático; mutações exigem JSON (máx. 4 KB) e mesma origem. Respostas `Cache-Control: private, no-store`. A família vem sempre da identidade; `householdId` no corpo ou na URL é rejeitado.

| Método | Entrada | Resposta |
| --- | --- | --- |
| GET | `kind`, `status` (`pending`, `partial`, `settled`, `canceled`, `open`, `overdue`), `dueFrom`, `dueTo`, `limit` (1–100, padrão 50), `cursor` | `{today, allowIncome, commitments, nextCursor}`, ordenado por vencimento e ID |
| GET | `id` (sozinho) | `{today, allowIncome, commitment}` |
| POST | `{kind, description, amountCents, dueDate, categoryId?}` | 201, `{commitment}` |
| PATCH | `{id, description?, amountCents?, dueDate?, categoryId?, canceled?}` | `{commitment}` |
| DELETE | `?id=` | `{ok:true}` |

- Cada item traz `settledCents`, `remainingCents`, `settlementCount`, `status`, `overdue` e os metadados da categoria.
- Paginação por cursor `AAAA-MM-DD.id` (keyset), estável sob inserções.
- `allowIncome=false`: criar, editar ou excluir conta a receber retorna 403; filtrar por `kind=receivable` retorna 403; recebíveis existentes ficam ocultos na listagem e retornam 404 por ID, como as receitas dessas famílias.
- Categoria: de despesa para conta a pagar, de entrada para conta a receber, sempre da família ativa. Validação e gravação acontecem na mesma instrução SQL.
- Tipo é imutável (400). O valor não pode ficar abaixo do total já baixado (409). Compromisso com baixas não pode ser excluído (409): deve ser cancelado, o que preserva o histórico.
- Compromisso ausente ou de outra família: 404.

## Categorias

Categoria vinculada a compromissos não pode mudar de tipo nem ser excluída (409, com guarda atômica no UPDATE). Excluir um lote de importação preserva a categoria criada pelo lote se ela tiver compromissos.

## Backup e recuperação

O exportador passa a gerar schema 10, com compromissos, baixas, IDs, sequências e vínculos. Backups 7, 8 e 9 continuam válidos e restauram exclusivamente em destino local vazio, com as tabelas novas vazias. Antes de restaurar, o validador confere tipo, valores, datas, descrição, categoria compatível, família e tipo da baixa iguais aos do compromisso, lançamento único e compatível, chave idempotente única e soma das baixas não superior ao valor, mesmo que os hashes tenham sido recalculados.

Limitação herdada do desenho da 0009: ao restaurar um backup antigo, o schema do destino é conferido somente nas tabelas daquela versão; as tabelas novas vêm vazias das migrações confiáveis.

## Verificação local

- `npm test`, `npm run lint`, `node scripts/test-backup-local.mjs` (D1 descartável).
- `tests/commitments.test.mjs`: regras, filtros, paginação, isolamento, baixas simuladas e ausência de efeito em lançamentos, orçamentos e alertas.
- `tests/commitments-api.test.mjs`: autenticação, permissões, CSRF, parâmetros e proteção de categorias.
- `tests/commitment-backup.test.mjs`: ida e volta no schema 10, compatibilidade com o 9 e rejeição de adulterações.

Antes da aplicação local da 0010, foi gerado um backup SQLite online validado com `integrity_check` e `foreign_key_check`, e a migração foi ensaiada numa cópia descartável com os dados reais das famílias Aurora e Ipê. Produção não foi acessada. A migração não deve ser reaplicada ao estado já migrado.

Aplicação local: a migração foi gravada num único `db.batch` (transação D1), com todos os registros anteriores comparados antes e depois. O D1 local não mantém tabela `d1_migrations`; a reaplicação é impedida pela verificação prévia das tabelas e pelos `CREATE TABLE` sem `IF NOT EXISTS`, que falham atomicamente.

Integridade do D1 local: o runtime local do D1 (workerd) recusa `PRAGMA integrity_check` com `SQLITE_AUTH`. Nesse caso, com o servidor de desenvolvimento parado ou sem gravações em curso, verifique o arquivo SQLite do estado local por uma conexão somente leitura (`new DatabaseSync(arquivo, {readOnly: true})` em `node:sqlite`), executando `PRAGMA integrity_check` e `PRAGMA foreign_key_check`. Pelo binding D1, `PRAGMA quick_check` e `PRAGMA foreign_key_check` continuam disponíveis.
