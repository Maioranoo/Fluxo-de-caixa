# Candidata compatível com a versão 71 do Sites

Este documento substitui as premissas de schema 7 e de aplicação da 0008 no roteiro `DEPLOY_FINAL_SITES.md`.

- Projeto preservado: `appgprj_6a9f06118f58819195d101db4a5e03cc`; binding D1 `DB`; URL `https://painel-financas.maioranoo.chatgpt.site`.
- Base aprovada: `6d78363e95f5b300f7bbdb818f78799a04c2a12c`.
- Base publicada (v71): `564e02a147eb802682a8053c640e9d635982cb52`.
- A integração preserva ambos como pais. As diferenças em relação à base aprovada limitam-se à compatibilidade descrita abaixo, testes e documentação.

## Alterações necessárias

- `db/schema.ts` mantém a API `iconKey`/`colorKey`, mapeada para as colunas persistentes `icon`/`color`.
- `app/lib/server/budgets.ts` e `commitments.ts` usam essas colunas nas consultas SQL.
- `app/lib/category-appearance.ts` e `app/components/category-icon.tsx` conservam o catálogo aprovado e reconhecem todas as chaves legadas da v71, com seus desenhos e cores. Nenhum valor existente é regravado.
- `app/lib/server/backup.ts` reconhece as versões aditivas 7–12, aceita apenas as duas variantes conhecidas de aparência nos arquivos antigos e restaura as chaves antigas nas colunas canônicas. Tipos, colunas, tabelas, vínculos, integridade e igualdade do schema do destino continuam sendo verificados. SQL do backup nunca é executado.
- `drizzle/0008_category_appearance.sql` é o arquivo histórico exato da v71. Não foi criada migration 0013. As migrations 0000–0008 correspondem à v71; 0009–0012 permanecem idênticas à base aprovada.

## Validação local

- 51 testes relevantes distintos passaram: catálogo/seletores, criação e edição pela API real, isolamento entre famílias, Resumo, Extrato, Relatórios, backup criptografado/restauração e migrations em D1 efêmero.
- Teste D1: começa no schema da v71 (0000–0008), aplica somente 0009–0012 e verifica linhas antigas, aparências, sequências, `quick_check` e chaves estrangeiras. É um ensaio explícito; não prova a seleção automática de migrations pelo Sites.
- Backups schema 7 e variantes anteriores com `icon_key`/`color_key` nas versões 8–12 restauraram em banco descartável. Backup v71 com `icon`/`color` preservou as aparências. Schemas e chaves desconhecidos continuam rejeitados.
- Build, typecheck e lint passaram.
- Comandos: `node scripts/test-sites-compat-local.mjs`; `node --experimental-strip-types --test --test-name-pattern="categorias persistidas na versão 71" tests/finance-income-isolation.test.mjs`; `npm run typecheck`; `npm run lint`; helper oficial `build-site.mjs`.

## Limite antes da publicação

Salvar uma versão não publica. Não foram executadas migrations ou escritas no D1 de produção.

O histórico `__appgarden_migrations` e o critério de seleção do executor Sites continuam sem confirmação. Antes de publicar, confirmar por recurso oficial que as migrations históricas 0000–0008 serão ignoradas e somente 0009–0012 serão aplicadas, em ordem. Não reaplicar 0008 nem executar SQL manual para contornar esse bloqueio. Publicação depende de autorização explícita do usuário.
