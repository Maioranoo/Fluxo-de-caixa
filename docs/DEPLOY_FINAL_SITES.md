# Deploy final no ChatGPT Sites — Finanças da Família

> Atualização para a produção v71: as premissas de schema 7 e de aplicação da migration 0008 abaixo estão superadas. Use `SITES_V71_COMPAT.md` para a candidata compatível com `categories.icon`/`categories.color`. Não reaplique 0008.

Documento único de publicação. Substitui o roteiro de `PREPARACAO_PUBLICACAO.md`.
Legenda: **[confirmado]** visto no código ou em ensaio local · **[Sites]** depende do Codex/Sites e precisa ser confirmado no momento.

## 1. Versão a publicar

| Item | Valor |
|---|---|
| Branch | `feature/finora-mobile-ui` |
| Base aprovada | `ce7ac3c82c01d628abc14039ec69bbdb74ac607a` |
| Correção de deploy | commit sobre `ce7ac3c` (ver seção 10), **a criar após aprovação** |
| Projeto Sites | `.openai/hosting.json` → `project_id: appgprj_6a9f06118f58819195d101db4a5e03cc`, D1 `DB` (o mesmo da versão publicada) [confirmado] |
| Site | `https://painel-financas.maioranoo.chatgpt.site` |
| Produção atual | Versão 52, construída da linha `94c6224` (worktree `backup-only-v52`), com schema 7 (0000–0007). Essa linha **não está** na `main` nem nesta branch. [indício forte: nome da worktree, formato do backup de 25/11 e tabela citada abaixo] |

## 2. Como entregar o código ao Sites

**A. Projeto local no app ChatGPT/Codex (único caminho documentado).** A documentação do Sites prevê "existing local project" e diz que, num projeto local, "ChatGPT associates the version with the Git commit used for the build". O gerenciamento do Sites (salvar versão, publicar) acontece no ChatGPT web/desktop. O Codex CLI e a extensão de IDE não têm essa função.
- Abrir no app a pasta `C:\Users\DELL\.codex\worktrees\finora-mobile-ui\Fluxo-de-caixa`, na branch acima, com a árvore limpa e o commit de correção já criado.
- O `hosting.json` já aponta para o projeto existente. Não pedir para criar um site nem um projeto novo.

**B. GitHub (somente se o Codex precisar de outro clone).** `git push origin feature/finora-mobile-ui`, depois do commit e com autorização. A documentação do Sites **não** descreve importação de GitHub nem de branch: isso só serve para levar o código até a pasta onde o Codex trabalha, que continua sendo um projeto local. Não fazer merge na `main`.

**C. Outros meios.** Upload de zip ou sincronização não estão documentados [Sites]. Para mover o código entre máquinas sem GitHub: `git bundle create finora.bundle feature/finora-mobile-ui`, e depois `git clone` do bundle na máquina de destino.

## 3. Migrations necessárias

Somente **0008 → 0009 → 0010 → 0011 → 0012**, nesta ordem. As migrations 0000–0007 já estão em produção e são idênticas entre a v52 e esta branch [confirmado].

| Migration | O que faz | Depende de |
|---|---|---|
| 0008 | `ALTER TABLE categories ADD icon_key, color_key` (colunas que aceitam nulo) | `categories` |
| 0009 | cria `monthly_budgets` e `budget_alert_receipts` | `households`, `categories` |
| 0010 | cria `commitments` e `commitment_settlements` | `households`, `categories`, `expenses`, `incomes` |
| 0011 | cria `settlement_reversals` | 0010 |
| 0012 | cria `request_idempotency` | `households`, `import_batches`, `expenses`, `incomes` |

- Nenhuma migration altera ou apaga dados existentes. Só a 0008 mexe numa tabela existente, e apenas acrescenta colunas que aceitam nulo [confirmado].
- **Nenhuma pode rodar duas vezes:** reaplicar a 0000 falha com "already exists" e reaplicar a 0008 falha com "duplicate column" [confirmado].
- O código novo exige todas: sem 0008, 0010 e 0011, o Resumo dá erro 500; sem 0012, criar lançamentos retorna 503, porque os formulários enviam chave de idempotência [confirmado].
- **Mecanismo de aplicação [Sites]:** o D1 de produção tem a tabela interna `__appgarden_migrations`. Isso está confirmado pelo commit `94c6224`, que precisou ignorá-la no backup. O formato do registro (nome de arquivo? hash?) e a forma como o Sites aplica as migrations no deploy **não estão documentados**.

**Ensaio executado** (D1 local descartável, código real da v52 e `__appgarden_migrations` simulada) [confirmado]:
- três famílias, uma delas sem receitas, com integrantes, categorias de despesa e receita, formas de pagamento, importação com regras, parcelas, valor máximo e lacuna de IDs;
- 0008 a 0012 aplicadas, uma por `db.batch`; depois de cada uma: `quick_check` ok, `foreign_key_check` vazio e todas as linhas antigas idênticas; `sqlite_sequence` preservada;
- funcionamento confirmado em seguida: ícone e cor de categoria, meta com consumo correto, conta a pagar, baixa, estorno (o Extrato desconta o valor estornado), idempotência com chave única e backup versão 12 válido.

## 4. Backup e recuperação

- **Backup existente:** `C:\Users\DELL\Downloads\financas-familia-2026-11-25T19-30-54.574Z.ffbackup`. O envelope está no formato do app (AES-256-GCM, PBKDF2 com 310.000 iterações) [confirmado, sem descriptografar].
- **Compatibilidade [confirmado em ensaio]:**
  - um backup versão 7 gerado pelo código da v52 é validado pelo código novo e restaurado num banco versão 12 vazio, com os mesmos dados (categorias com ícone e cor nulos) e as mesmas sequências;
  - o mesmo arquivo também restaura num banco versão 7 com o código da v52;
  - um backup versão 12 é recusado pelo código da v52;
  - senhas de 8 a 50 caracteres (regra da v52) descriptografam normalmente.
- **Conferir o arquivo real (feito pelo próprio usuário, no terminal, com senha em entrada oculta):**
  ```powershell
  cd C:\Users\DELL\.codex\worktrees\finora-mobile-ui\Fluxo-de-caixa
  node scripts/verify-backup-local.mjs "C:\Users\DELL\Downloads\financas-familia-2026-11-25T19-30-54.574Z.ffbackup"
  ```
  - Sucesso imprime `restorationVerified: true` e as contagens.
  - Se falhar com schema incompatível, as definições SQL da produção diferem das locais. O deploy não é afetado, mas a restauração local desse arquivo exige análise antes.
- **Limites:**
  - não existe restauração **em produção** pelo app; a restauração validada é local, num banco vazio;
  - não há migration de reversão;
  - não se sabe se o Sites oferece um ponto de restauração do D1 [Sites].
- **Novos backups depois do deploy** exigem senha de **16 a 256 caracteres** (na v52 eram de 8 a 50).

## 5. Procedimento de publicação (executado pelo Codex, com o usuário presente)

1. **Somente leitura, antes de tudo:** confirmar que o site e o projeto são os do item 1, qual versão está publicada e quais versões estão salvas.
2. **Somente leitura no D1 de produção:**
   - `SELECT * FROM __appgarden_migrations`;
   - a lista de tabelas (`sqlite_master`);
   - `PRAGMA table_info(categories)`.
3. **Condição para seguir:**
   - o controle registra 0000–0007;
   - nenhuma das tabelas `monthly_budgets`, `commitments`, `commitment_settlements`, `settlement_reversals` e `request_idempotency` existe;
   - `categories` não tem `icon_key` nem `color_key`;
   - fora disso, **parar** (seção 7).
4. Pedir ao Codex para explicar como esta publicação aplicará as migrations. A resposta precisa ser: só 0008–0012, na ordem. Se ele indicar reaplicar 0000–0007, aplicar fora de ordem ou não souber, **parar**.
5. **Salvar uma versão sem publicar** a partir do commit final. No painel de revisão, as migrations pendentes devem ser exatamente 0008–0012.
6. Combinar uma janela curta sem lançamentos e anotar os totais do Resumo do mês atual e do anterior de cada família.
7. Publicar a versão salva.
8. Fazer a verificação rápida (seção 6).

## 6. Verificação rápida depois da publicação

1. `__appgarden_migrations` registra 0008–0012, e as tabelas novas existem.
2. O site abre e o login funciona. O Resumo de cada família mostra **os mesmos totais anotados** no passo 5.6.
3. Extrato, Categorias e Relatórios abrem com o histórico; Metas e Contas abrem vazias, sem erro.
4. Em Administração, gerar um backup (senha de 16+ caracteres), que deve sair como versão 12. Depois conferir localmente com o comando do item 4. Isso lê e valida todas as tabelas.
5. Se o Codex tiver acesso aos logs: nenhum 5xx, `api_operation_failed` ou `unexpected_error`.

## 7. Como interromper

- **Antes do passo 5.7:** basta parar. Nada foi alterado.
- **Erro de migration durante a publicação:** não tentar de novo, não rodar SQL manual e não publicar de novo. Registrar a mensagem e verificar, só por leitura, o que ficou em `__appgarden_migrations`, quais tabelas existem e qual versão está no ar. Cada migration aditiva que falha no meio não deixa resíduo quando aplicada em um único lote (ensaio), mas o comportamento do Sites com falhas não está documentado [Sites].

## 8. Recuperação do serviço

| Situação | Código | Banco |
|---|---|---|
| Migrations aplicadas, código novo com erro, **sem baixas nem estornos gravados** | Voltar a publicar a versão salva 52 [Sites: confirmar que é possível] | Manter. O schema é aditivo e a v52 lê os dados. Nessa situação o backup da v52 recusa as tabelas novas. |
| Código novo já usado **com baixas ou estornos** | **Não voltar para a v52**: ela contaria valores estornados e permitiria editar lançamentos de baixa. Corrigir para frente. | Manter. |
| Perda ou corrupção de dados | — | Só pela plataforma (ponto de restauração, se houver [Sites]) ou por restauração planejada do backup em banco vazio. Não existe caminho automatizado em produção. O backup de 25/11 não contém o que foi gravado depois dele. |

## 9. Pendências que dependem do Codex/Sites

1. Como as migrations são aplicadas no deploy e com que chave o controle `__appgarden_migrations` registra o que já foi aplicado.
2. Se uma migration que falha aborta o deploy ou deixa o código novo no ar.
3. Se é possível voltar a publicar a versão 52 salva.
4. Se existe ponto de restauração ou Time Travel do D1 neste plano.
5. Se as variáveis de ambiente atuais (`ADMIN_EMAIL` etc.) do site são mantidas na nova versão; elas ficam nas configurações do site, não no repositório.
6. Fora do escopo desta versão: a verificação da origem dos cabeçalhos de identidade (`RELATORIO_AUTENTICACAO_PRE_DEPLOY.md`) continua como estava. A produção atual já usa o mesmo modelo, e esta versão não muda essa parte.

## 10. Correções feitas para o deploy (aguardando aprovação de commit)

| Arquivo | Motivo | Validação |
|---|---|---|
| `app/lib/server/backup.ts` | **Bloqueio comprovado:** o backup do app ignorava só `d1_migrations` e `__drizzle_migrations`. Com `__appgarden_migrations` no D1 de produção, o backup falhava com "Schema desconhecido ou backup incompatível." A v52 já corrigia isso (`94c6224`), mas a correção não chegou a esta branch. Agora a tabela é ignorada; outras tabelas desconhecidas continuam bloqueando o backup. | Falha reproduzida no ensaio antes da correção; ensaio completo aprovado depois |
| `tests/integration/backup.integration.mjs` | Teste de regressão trazido da v52 | 40/40 testes D1 aprovados |
| `scripts/verify-backup-local.mjs` | A ferramenta de conferência do backup real falhava no Windows por causa do caminho temporário longo. Passou a usar `%TEMP%\ffbk-verify`, como o `test-backup-local.mjs` já fazia. | Processo real da ferramenta aprovado com um backup versão 7 sintético |
| `docs/BACKUP_RECUPERACAO.md` | Uma linha atualizada sobre o diretório temporário | — |

Build, typecheck e lint sem erros; testes de backup, metas, contas, ambiente e bootstrap: 11/11.
