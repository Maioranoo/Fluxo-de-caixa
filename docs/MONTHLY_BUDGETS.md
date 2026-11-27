# Orçamentos mensais — infraestrutura da Fase 3.1

Migração aditiva: `drizzle/0009_monthly_budgets.sql`. Nenhuma alteração no front-end.

## Persistência e consumo

- `monthly_budgets`: família, competência `AAAA-MM`, categoria opcional, limite em centavos e timestamps. Categoria nula identifica o orçamento geral. Índices parciais garantem um geral por família/mês e um limite por categoria/família/mês.
- Limites positivos de 1 a 99.999.999.999 centavos. Competências entre janeiro de 2000 e dezembro de 2200.
- Consumo não é armazenado: uma consulta consistente soma as despesas da família usando `reference_month`, quando preenchido, ou o mês de `occurred_at`. O orçamento geral inclui também despesas sem categoria. O limite de categoria utiliza o ID, nunca o nome.
- Valores de consumo e saldo disponível são inteiros; aritmética auxiliar usa `BigInt` com verificação de precisão segura antes de serializar para JSON. `remainingCents` pode ser negativo. Os limites não são consultados para autorizar lançamentos.
- Categoria com limite não pode ser excluída nem transformada em categoria de receita. O UPDATE de tipo contém uma guarda atômica para impedir corrida com a criação de limites; a FK também impede exclusão concorrente.

## API

Todos os métodos exigem a autenticação e a autorização por família existentes, sem provisionamento automático. Membros autorizados podem administrar os orçamentos da própria família, assim como os demais dados financeiros; somente o administrador existente pode selecionar outra família pelo mecanismo atual. Famílias sem receitas também podem usar orçamentos de despesas. Nenhum valor de receita é consultado ou retornado.

Respostas: `Cache-Control: private, no-store`. Mutações exigem JSON e passam pela proteção de mesma origem existente.

| Método | Entrada | Resposta |
| --- | --- | --- |
| GET `/api/budgets?month=2026-11` | Competência obrigatória | `{month,budgets}` com consumo, limite, disponível, metadados da categoria e `reachedThresholds` |
| POST `/api/budgets` | `{month,limitCents,categoryId?}`; categoria ausente/nula = geral | 201, `{budget}` |
| PATCH `/api/budgets` | `{id,limitCents}` | `{budget}` |
| DELETE `/api/budgets?id=123` | ID do orçamento da família ativa | `{ok:true}` |

Competência e categoria identificam o orçamento e não mudam no PATCH. Para outro escopo, criar um orçamento distinto. Campos desconhecidos, limites fracionários, IDs inválidos e categorias de receita/de outra família são rejeitados. Duplicidade de escopo retorna 409; orçamento ausente/pertencente a outra família retorna 404.

## Preparação dos alertas

`budget_alert_receipts` armazena somente recibos futuros, ligados ao orçamento, com unicidade por orçamento/limiar (80, 90 e 100). Os limiares atingidos são calculados com produtos inteiros, sem arredondar o consumo. Editar o valor não apaga recibos. Excluir o orçamento remove seus recibos; recriá-lo gera uma nova identidade. A futura emissão deverá registrar o recibo de forma idempotente e definir sua política de entrega/retenção. Esta etapa não emite notificações nem expõe uma API para registrar recibos.

## Backup e recuperação

O exportador passa a gerar schema 9, incluindo orçamentos, recibos, IDs, sequências e vínculos. Backups 7 e 8 continuam válidos e podem ser restaurados exclusivamente em um destino local vazio com as migrações atuais. Os novos conjuntos ficam vazios nesses backups antigos; personalizações ausentes no schema 7 ficam nulas. Não há mesclagem nem execução de SQL vindo do backup. Hashes, relações e regras dos novos registros são validados antes da restauração.

## Verificação local

- `npm test`, `npm run lint`.
- `node scripts/test-backup-local.mjs`: round-trip D1 descartável, rollback, integridade e compatibilidade.
- `node tests/integration/budgets-local.integration.mjs`: teste explícito com gravações somente no D1 fictício isolado. Exige a worktree correta, servidor `npm run finora:dev` em `127.0.0.1:5174`, famílias sintéticas e ausência de orçamentos prévios. Gera backup antes dos testes, valida APIs em Aurora/Ipê e apaga exclusivamente os registros que criou. Compara todos os registros anteriores ao final; os contadores autoincrementais e os metadados do limitador podem avançar normalmente.

Antes da primeira aplicação local da 0009 foi produzido um backup SQLite consistente pelo mecanismo de backup online, validado com `integrity_check` e `foreign_key_check`. Após a migração e os testes, os registros anteriores foram comparados integralmente. Produção não foi acessada. A migração não deve ser reaplicada ao estado já migrado.
