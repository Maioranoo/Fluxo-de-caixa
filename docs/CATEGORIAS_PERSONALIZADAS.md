# Categorias personalizadas

## Persistência e migração

A migração 0008_category_appearance.sql adiciona icon e color opcionais à tabela categories. IDs, nomes, tipos, vínculos e valores financeiros existentes não são regravados. A API permite apenas ícones e cores do catálogo conhecido, preserva campos omitidos em edições antigas e sempre restringe as consultas à família autorizada. A interface resolve metadados nulos pelos fallbacks por nome já existentes.

A listagem usa um botão por categoria com seta; nome, cor e ícone são editados em diálogo dedicado, com proteção de alterações não salvas. Exclusão exige confirmação e permanece bloqueada pelo servidor quando há lançamentos vinculados. Não há Arquivar.

## Backups

O envelope criptográfico permanece versão 1. O manifesto passa a schemaVersion 8 e inclui icon/color; schemaVersion 7 permanece aceito com o registro de colunas antigo e todas as verificações de integridade. Restauração exige destino vazio com schema correspondente, criado exclusivamente das migrações versionadas. Nunca executa DDL lido do backup.

## Validação local

- Testes direcionados de apresentação, validação de metadados, filtros, diálogos e erros de backup: aprovados.
- Integração tests/integration/category-persistence.integration.mjs: aprovada no adaptador D1 real do Miniflare, com rede externa bloqueada e apenas fixtures sintéticas. Cobriu migração 0008 sobre base existente, preservação de IDs/vínculos/valores, APIs reais de criação/edição/exclusão, isolamento familiar, permissão de receitas, metadados inválidos, exclusão vinculada bloqueada e restauração criptografada de schemas 7 e 8 com snapshots iguais.
- O runner histórico scripts/test-backup-local.mjs falhou no hook de inicialização das migrações, antes dos cenários. Não foi reaberta essa investigação. O teste novo constrói o schema 7 vazio pelas migrações confiáveis em SQLite local e o inicializa no D1 local com seu DDL sintético, sem DDL de arquivos de backup.
- Conferência visual sintética: 320, 375, 390, 430, 1280 e 1440 px, ambos os modos. Sem rolagem horizontal; cancelamento, reversão, gravação, reabertura e confirmação de exclusão conferidos.
- Lint e build local: aprovados. A checagem geral TypeScript ainda encontra problemas preexistentes de tipos/ambiente (Cloudflare, drizzle-kit, membros e kind do loader); não é uma etapa de tipos integralmente verde.

## Publicação e rollback

Publicar o Worker e a migração aditiva juntos pelo pipeline do Sites. Sem migrações manuais ou restauração em produção. Nenhuma migração anterior foi alterada. O sucesso do deployment não substitui uma consulta de metadados que comprove isoladamente a aplicação de cada SQL; não consultar registros financeiros para essa conferência.

Rollback de código não desfaz colunas nem dados. Versões anteriores ao schema 8 podem recusar a exportação por colunas incompatíveis. Não remover colunas para contornar essa validação; recuperar o código compatível com schema 8.
