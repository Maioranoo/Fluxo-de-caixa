# Preparação para publicação: migrations, deploy, rollback e decisões pendentes

> **Substituído por [DEPLOY_FINAL_SITES.md](DEPLOY_FINAL_SITES.md)** para o procedimento de publicação. Este documento fica como histórico da análise.

Escopo: análise e documentação. Produção não foi acessada e nenhuma migration foi executada. Cada afirmação está marcada:
- **[confirmado]**: visto no código ou num teste local;
- **[indício]**: sugerido pela configuração ou pela documentação, sem confirmação;
- **[verificar]**: precisa ser confirmado com a plataforma ou com a produção antes de publicar.

## 1. Como a hospedagem usa `drizzle/`

- **[confirmado]** `build/sites-vite-plugin.ts` copia, ao fim do build, `.openai/hosting.json` e a pasta `drizzle/` inteira para `dist/.openai/`. O binding `DB` vem de `.openai/hosting.json`. Não há configuração Wrangler na raiz nem workflow de CI no repositório.
- **[indício]** O fato de a pasta de migrations ser empacotada sugere que a plataforma Sites aplica as migrations no deploy. A documentação interna menciona um "controle interno de migrações do Sites" (`docs/BACKUP_RECUPERACAO.md`), e o backup ignora explicitamente as tabelas `d1_migrations` e `__drizzle_migrations` (`app/lib/server/backup.ts`). Isso indica um controle por tabela de registro, no estilo Wrangler (por nome de arquivo) ou Drizzle (journal).
- **[confirmado]** `drizzle/meta/_journal.json` tem `entries: []`. Um aplicador baseado no journal do Drizzle não aplicaria nada. Um aplicador baseado em nomes de arquivo, como o `wrangler d1 migrations apply`, aplicaria os arquivos ainda não registrados.
- **[verificar]** Confirmar com a documentação ou o suporte do Sites:
  1. se as migrations rodam automaticamente no deploy;
  2. qual tabela registra o que foi aplicado e com que chave (nome do arquivo? hash?);
  3. se cada arquivo é aplicado numa transação;
  4. o que acontece quando uma migration falha: o deploy é abortado? o código sobe mesmo assim?
  5. se é possível aplicar migrations **antes** e separado do deploy do código.

## 2. Riscos de reaplicação (0000 a 0012)

- **[confirmado]** Nenhuma migration é reexecutável:
  - a `0008` usa `ALTER TABLE ... ADD`, que falha se a coluna já existir;
  - a `0005` faz `PRAGMA foreign_keys=OFF` e recria tabelas;
  - as demais, incluindo a `0012`, usam `CREATE TABLE` e `CREATE INDEX` sem `IF NOT EXISTS`.
- **[verificar]** Se a produção foi migrada manualmente no passado, sem registro na tabela de controle, um aplicador automático tentaria reaplicar 0000 a 0007 e falharia já na primeira. **Antes do deploy**, inventariar a produção só por leitura:
  - lista de tabelas, colunas e índices (`sqlite_master`, `pragma_table_info`);
  - conteúdo da tabela de controle de migrations;
  - a partir disso, saber exatamente quais de 0000 a 0012 existem.
- **[confirmado]** O backup do app em produção grava `schemaVersion: 7`, sinal de que a família 0000 a 0007 é a esperada lá. O README pede explicitamente que a 0006 esteja aplicada.

## 3. Dependências entre schema 11/12, código novo e código antigo

| Combinação | Resultado | Situação |
|---|---|---|
| Código novo com schema 7 | **Quebra.** O Resumo seleciona `categories.icon_key`/`color_key` (0008), e as somas de Resumo, Extrato e Relatórios consultam `commitment_settlements` e `settlement_reversals` (0010/0011): erro 500 na tela principal. Metas (0009) e Contas (0010) também falham. | [confirmado] |
| Código antigo (`main`) com schema 11 | Funciona para os dados antigos, porque as migrations são aditivas. **Porém o backup do app deixa de funcionar:** o backup da `main` recusa tabelas desconhecidas (`snapshot.unknown`). | [confirmado] |
| Código antigo com schema 11 **e com baixas ou estornos já gravados** | Lançamentos estornados voltam a contar (totais errados), lançamentos de baixa podem ser editados (o pago fica dessincronizado) e excluí-los dá 500 (FK `RESTRICT`). | [confirmado] |
| Código novo com schema 11 (sem a 0012) | Funciona. Requisições **sem** chave de idempotência (os formulários atuais) não consultam a tabela nova. Requisições **com** chave respondem 503 sem gravar. O backup gera versão 11. É o caso do D1 da revisão (5174). | [confirmado] |
| Código novo com schema 12 | Situação esperada. A proteção contra duplicidade vale para quem envia a chave, e o backup gera versão 12. | [confirmado] |
| Código antigo (`main`) com schema 12 | Lançamentos funcionam (a tabela é ignorada), mas o backup do app recusa a tabela desconhecida, como já acontece com 0009+. | [confirmado] |

**Consequência para a ordem de implantação:** o backup pelo app (versão 7) precisa ser feito **antes** de aplicar as migrations. Entre aplicar as migrations e publicar o código novo, não há backup pelo app disponível. Essa janela deve ser curta.

## 4. Preparação recomendada da produção

1. **[verificar]** Confirmar que a produção roda a `main` (`7361990`) e que o backup administrativo está publicado e funcionando.
2. Inventário só por leitura (item 2).
3. Ensaio completo numa cópia descartável:
   - restaurar o backup versão 7 de produção num D1 local;
   - aplicar 0008 a 0012 com o mesmo procedimento usado no D1 da revisão: um `db.batch` por migration, comparação de todas as linhas antes e depois, `integrity_check` e `foreign_key_check`;
   - subir o código novo apontando para essa cópia e validar Resumo, Extrato, Relatórios, Metas, Contas e backup versão 12.
4. **Janela curta de baixa movimentação.** As famílias são avisadas e evitam lançar durante a publicação.
5. No dia, nesta ordem:
   1. backup pelo app (versão 7) e validação do arquivo, com contagens e hashes;
   2. marcar o ponto de restauração da plataforma (D1 Time Travel, se disponível no plano) **[verificar]**;
   3. aplicar as migrations: pelo mecanismo do Sites, se ele aplicar de forma controlada; senão, manualmente na ordem 0008, 0009, 0010, 0011, 0012, uma de cada vez, conferindo integridade e linhas depois de cada uma;
   4. publicar o código novo imediatamente;
   5. teste rápido só de leitura e um backup versão 12 logo em seguida;
   6. acompanhar logs (eventos `api_operation_failed`, `unexpected_error`) e respostas 5xx.

## 5. Rollback e recuperação financeira

| Momento | Opção segura |
|---|---|
| Antes de aplicar as migrations | Nada a desfazer. |
| Migrations aplicadas, código novo ainda não publicado | Manter o código antigo é seguro (schema aditivo). A tabela nova fica vazia. Sem backup pelo app até publicar. |
| Código novo publicado, **nenhuma baixa ou estorno gravado** | Voltar o código para a `main` é seguro para os dados. Só o backup pelo app fica indisponível. |
| Código novo publicado, **com baixas ou estornos** | **Não voltar o código antigo**, pelos totais errados (item 3). Preferir uma correção para frente. Se for indispensável voltar, restaurar o banco para o ponto anterior (Time Travel ou backup versão 7) e aceitar a perda do que foi gravado depois. Reconciliar a partir do backup versão 11 do pós-deploy. |

**[confirmado]** Não existem migrations de reversão. Desfazer o schema exige restaurar o banco. Ver as decisões pendentes D5 (política de rollback) e D1 (papéis).

## 6. Decisões pendentes (exigem aprovação; nada foi implementado)

### D1. Política de papéis
**Hoje [confirmado]:** qualquer integrante da família pode criar, editar, cancelar e excluir contas, registrar baixas, **estornar**, e criar ou alterar limites de metas. Só a administração de famílias e o backup exigem administrador.

**Decidir:**
- quem pode estornar: todos, só o responsável (`role = owner`) ou só o autor da baixa;
- quem pode excluir contas e alterar limites.

**Implementação depois da decisão:** checagem no servidor com `household_members.role`, com testes por papel. Não exige migration.

### D2. Autoria persistente
**Hoje [confirmado]:**
- `settlement_reversals.reversed_by` guarda o nome de exibição, que não é único e pode ser renomeado;
- as baixas não guardam autor (`person` é o integrante escolhido no formulário, não quem registrou);
- quando o administrador age em outra família, o nome gravado é o da família dele.

**Proposta:** colunas `created_by_member_id` em `commitment_settlements` e `reversed_by_member_id` em `settlement_reversals`, preenchidas no servidor pela identidade autenticada. Exige migration aditiva (pode entrar na mesma 0012 da D3) e uma regra para o administrador sem vínculo com a família.

### D3. Idempotência de importações e lançamentos manuais
**Etapa 1 implementada, aguardando aprovação:** migration `0012_request_idempotency.sql` e backend com chave opcional. Ver [IDEMPOTENCIA_LANCAMENTOS.md](IDEMPOTENCIA_LANCAMENTOS.md).

A proteção só vale quando o cliente envia `idempotencyKey`, e os formulários ainda não enviam. A correção só fica completa depois da etapa de interface.

### D4. Alertas de metas por integrante
**Hoje [confirmado]:** o recibo do alerta (`budget_alert_receipts`) é um por patamar por meta e **por família**. O primeiro integrante que vê o alerta "consome" o aviso, e os outros não o recebem. Alertas também não são reemitidos depois de um estorno (documentado em `BUDGET_ALERTS.md`).

**Decidir:** recibos por integrante, o que exige migration com `member_id` na chave única, ou manter por família.

### D5. Política de rollback depois de movimentações com estorno
Ver item 5.

**Decidir formalmente:**
- se o rollback depois de baixas ou estornos é proibido (só correção para frente);
- se vale ter uma "trava" no código antigo. Por exemplo, um hotfix na `main` que recuse editar e excluir lançamentos vinculados e ignore estornados, publicado **antes** do código novo, para tornar o rollback seguro. Esse hotfix exigiria o schema 11 já aplicado.

### D6. Arredondamento na importação (Etapa 6)
**Hoje [confirmado] (`app/lib/imports/tabular-parser.ts`, `parseImportedAmount`):**
- células numéricas usam `Math.round(valor × 100)`: 10,129 vira 1013 centavos;
- texto com separador decimal explícito **trunca** a terceira casa: `"1.234,567"` vira 123456 centavos.

Qualquer regra única muda o resultado de alguma entrada real, por isso não foi escolhida unilateralmente.

**Recomendação:** marcar como `invalid_amount`, para revisão na prévia, todo valor com mais de 2 casas decimais. No caso numérico, tolerar só o ruído de ponto flutuante (|v×100 − round(v×100)| < 1e-6), para que 10,1 continue valendo 1010.

### D7. `drizzle.config.ts`
O arquivo depende do `drizzle-kit`, que não está instalado, e as migrations do projeto são SQL escrito à mão (journal vazio). Rodar `drizzle-kit generate` hoje produziria uma migration nova com o schema inteiro. Por isso o arquivo foi **excluído da verificação de tipos** (`tsconfig.json`) e mantido no repositório.

**Decidir:** remover o arquivo, ou adotar o `drizzle-kit` com journal reconstruído.

## 7. Checklist antes de publicar

- [ ] Mecanismo de migrations do Sites confirmado (item 1).
- [ ] Inventário só por leitura da produção (item 2).
- [ ] Decisões D1 a D7 tomadas. Para as que exigem migration, decidir se entram antes da primeira publicação.
- [ ] Ensaio completo numa cópia do backup de produção (item 4.3).
- [ ] Janela combinada, backup versão 7 validado e ponto de restauração marcado.
- [ ] Migrations aplicadas e verificadas, código publicado em seguida, teste rápido e backup versão 12.
- [ ] Política de rollback aprovada (D5).
