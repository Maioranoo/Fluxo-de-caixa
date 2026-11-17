# Correções direcionadas do mobile — 13/11/2026

Rodada baseada no RELATORIO_VISUAL.md. A coleção original de 170 capturas foi preservada. Sem mudança de regras financeiras, APIs, schema, banco, dependências, deploy ou comandos Git de escrita.

## Causas e correções

| Problema | Causa confirmada antes da edição | Correção |
| --- | --- | --- |
| P1 — validação como sucesso | O dashboard deduzia a severidade por startsWith/includes no texto. | Estado com mensagem e severidade explícitas em cada ramo de validação, erro, envio e sucesso. Envio pendente usa info, sem check de sucesso. |
| P2 — seleção desproporcional | Radios/checkboxes herdavam largura, altura e padding dos inputs comuns. | Reset mobile restrito à importação: 20 × 20 px; labels clicáveis com pelo menos 44 px; seleção nativa preservada. |
| P2 — pagamento técnico | Histórico imprimia paymentMethod diretamente; a prévia já tinha um resolvedor. | Histórico reutiliza paymentName com dados existentes. Chave permanece intacta nos registros e requests; apresentação desktop anterior preservada. |
| P2 — confirmação desaparecia | onImported disparava refresh, desmontando o workspace e seu estado complete. | Confirmação mobile no pai, fora do carregamento, vinculada à família e período. Só é criada após HTTP bem-sucedido e lote válido na resposta; sobrevive inclusive a erro posterior de leitura. |
| P3 — títulos repetidos | PageHeader e Panel repetiam a intenção do formulário. | Ocultar apenas o heading redundante dos painéis Novo gasto/Nova entrada no mobile; manter h1 e títulos desktop. |
| P3 — fechamento desigual | Editores legados não usavam DialogFrame; fechamento descartava drafts; callbacks inline reiniciavam o efeito de foco. | EditorFrame reutiliza DialogFrame no mobile; X, Cancelar, Escape e fundo passam pela mesma proteção. Confirmação de descarte mantém campos montados e foco em Continuar editando. Efeito de foco não reinicia na digitação. Exclusões de entrada/integrante/lote usam o mesmo diálogo mobile; desktop mantém confirmação nativa. |

## Arquivos desta rodada

- app/components/finance-dashboard.tsx — severidades, confirmação persistente e uso dos frames/confirmadores.
- app/components/ui.tsx — DialogFrame, EditorFrame, useResponsiveConfirm e StatusNotice.
- app/components/imports/import-workspace.tsx — validação da resposta, proteção de fechamento e resolvedor compartilhado.
- app/components/imports/import-history.tsx — rótulo mobile do pagamento e confirmação de exclusão.
- app/mobile-premium.css — ajustes restritos a media query mobile.
- tests/mobile-presentation.test.mjs — teste de severidade independente das palavras.
- outputs/mobile-parity/targeted-fixes.cjs — harness local ignorado pelo Git; respostas sintéticas em memória, requisições externas bloqueadas.
- Esta pasta — relatório, manifesto e 11 capturas de viewport 390 × 844.

Os componentes compartilhados mantêm seus estilos desktop. A correção semântica de severidade dos avisos é compartilhada; o layout desktop não foi redesenhado.

## Verificações

- npm run lint: passou, sem erros.
- npm run build: passou na versão final.
- Testes mobile-presentation/rendered-html: 24 passaram.
- Testes import-validation, import-tabular-parser, import-category-rules, import-api-structure e finance-client: 31 passaram. O PDF.js emitiu aviso de standardFontDataUrl nos testes existentes; não houve falha.
- Chrome isolado: 16 verificações mobile, nos dois modos; 11 capturas reais; nenhum erro JavaScript ou confirmação nativa mobile.
- Conferência direcionada a 1280 × 900: título de painel desktop visível, navegação mobile oculta, estrutura anterior do editor e dimensões anteriores dos radios preservadas.
- Arquivos funcionais permaneceram iguais durante cada execução do harness. Servidor temporário e navegador encerrados.
- TypeScript global (tsc --noEmit --incremental false): não passou; apontou erros fora dos componentes alterados em app/lib/server/finance-data.ts, observability, tipos Cloudflare/Worker, drizzle-kit e cópias antigas em outputs/mobile-parity/baseline. Não foram corrigidos por estarem fora do escopo.

### Checks mobile registrados

- somente-despesas: validação tem severidade explícita
- somente-despesas: editor mantém foco e protege fechamento por X, Cancelar, Escape e fundo
- somente-despesas: rádios proporcionais e histórico com pagamento legível
- somente-despesas: editor de prévia, seleção e confirmação persistente
- somente-despesas: erro HTTP não afirma sucesso e preserva prévia
- somente-despesas: resposta incompleta não confirma importação
- somente-despesas: administração usa confirmação e editor protegidos
- receitas-e-despesas: validação tem severidade explícita
- receitas-e-despesas: editor mantém foco e protege fechamento por X, Cancelar, Escape e fundo
- receitas-e-despesas: rádios proporcionais e histórico com pagamento legível
- receitas-e-despesas: editor de prévia, seleção e confirmação persistente
- receitas-e-despesas: erro HTTP não afirma sucesso e preserva prévia
- receitas-e-despesas: resposta incompleta não confirma importação
- receitas-e-despesas: formulário e diálogo de entrada
- receitas-e-despesas: administração usa confirmação e editor protegidos
- somente-despesas: confirmação resiste a erro posterior na consulta

## Limitações

Não comprova persistência ou autorização no servidor: todas as respostas são fictícias. Sem banco ou APIs reais. Safari/iPhone físico, teclado virtual, safe areas físicas e leitores de tela precisam de conferência manual. A proteção de descarte cobre fechamento dos diálogos e da conferência de importação; não adiciona recuperação de rascunho após recarregar/fechar o navegador. Os parsers financeiros não foram modificados.

## Índice de capturas

| Modo | Estado | Imagem |
| --- | --- | --- |
| somente-despesas | Validação como erro, sem check de sucesso | [Abrir](somente-despesas/01-validacao.png) |
| somente-despesas | Confirmação de descarte com foco em continuar | [Abrir](somente-despesas/02-protecao-editor.png) |
| somente-despesas | Controles proporcionais com alvos de toque | [Abrir](somente-despesas/03-importacao-controles.png) |
| somente-despesas | Forma de pagamento legível no histórico | [Abrir](somente-despesas/04-historico.png) |
| somente-despesas | Confirmação após resposta e refresh do dashboard | [Abrir](somente-despesas/05-importacao-confirmada.png) |
| receitas-e-despesas | Validação como erro, sem check de sucesso | [Abrir](receitas-e-despesas/01-validacao.png) |
| receitas-e-despesas | Confirmação de descarte com foco em continuar | [Abrir](receitas-e-despesas/02-protecao-editor.png) |
| receitas-e-despesas | Controles proporcionais com alvos de toque | [Abrir](receitas-e-despesas/03-importacao-controles.png) |
| receitas-e-despesas | Forma de pagamento legível no histórico | [Abrir](receitas-e-despesas/04-historico.png) |
| receitas-e-despesas | Confirmação após resposta e refresh do dashboard | [Abrir](receitas-e-despesas/05-importacao-confirmada.png) |
| receitas-e-despesas | Formulário com uma hierarquia de títulos | [Abrir](receitas-e-despesas/06-nova-entrada.png) |
