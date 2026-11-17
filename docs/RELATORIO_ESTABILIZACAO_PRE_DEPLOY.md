# Estabilização pré-deploy — Finanças da Família

> **Atualização de 14/11/2026:** a pendência de integração da reconciliação no adaptador D1 foi **aprovada em D1 local**, com 10 testes focados (concorrência, repetições, famílias e rollback integral). Consulte [a evidência atual](RELATORIO_INTEGRACAO_D1_LOCAL.md). As marcações de validação D1 pendente abaixo registram o estado histórico de 13/11; a validação externa da identidade permanece pendente.


**Data:** 13/11/2026 (America/Sao_Paulo). **Estado:** alterações locais; nenhum deploy autorizado/executado.

## 1. Escopo e referências verificadas

Foram consultados o código atual, PRODUCT.md, DESIGN.md, docs/AUDITORIA_SISTEMA_FINANCEIRO_ATUAL.md, docs/REDESIGN_MOBILE_PREMIUM.md, docs/correcoes-mobile-2026-11-13/RELATORIO_CORRECOES.md, docs/revisao-mobile-2026-11-13/RELATORIO_VISUAL.md e os manifestos/harnesses recentes. As afirmações anteriores foram confrontadas com os handlers, o cache, as APIs, tenancy e identidade atuais.

Esta rodada tratou os P1/P2 funcionais pedidos, os handlers relacionados e uma divergência de metadados de lotes reproduzida em SQLite. Não é uma declaração de encerramento de todos os achados A01–A19/V01–V12 da auditoria.

## 2. Problemas, causas e classificação

| Problema | Causa identificada no código atual | Correção/evidência | Classificação |
| --- | --- | --- | --- |
| P1 — reativar receitas mostrava dados incompletos | PATCH apenas trocava allowIncome localmente; categorias/receitas omitidas no GET anterior permaneciam ausentes. | PATCH não promove a flag incompleta. Há estado de atualização e nova leitura do mês; os totais só são expostos após dados válidos. A fixture confirmou R$ 6.500,00 em entradas e R$ 3.159,50 em saldo. | Corrigido e validado |
| P1 — erro de releitura parecia atualização concluída | A flag podia mudar sem leitura; respostas de erro podiam manter dados anteriores na área financeira. | Falha mantém a área financeira no estado de erro com retry; não apresenta saldo antigo como atualizado. Respostas incompletas/HTTP não OK não são adotadas. | Corrigido e validado |
| true → false e navegação | Além da transição sem refresh, um caminho de leitura tratava entradas, mas não nova-entrada. | Nova leitura aplica a configuração real, remove destinos de receitas, fecha edição de receita e retorna telas incompatíveis a resumo. Navegação de receitas exige dados atuais e allowIncome. | Corrigido e validado |
| P1 — exclusão otimista de entrada perdia o item ao rejeitar fetch | Não havia catch, rollback de rede ou busy dedicado. | Captura rede/HTTP, restaura o item sem duplicar e na posição anterior; feedback pendente/sucesso/erro explícito; exclusão protegida contra repetição. | Corrigido e validado |
| Handlers de categoria, pagamento, edições, integrantes e família | Diversos handlers sem catch/finally, busy ou trava síncrona. | Guarda local ao dashboard por operação/família/período, com liberação no finally, estados nativos disabled/aria-busy, mensagens pendentes e captura de falha. Campos/modais permanecem em falhas. Não foi criado cliente global de requisições ou retry automático. | Corrigido e validado nos caminhos representativos; demais handlers conferidos por código/lint/build |
| Resposta tardia de escrita após troca de família/período | Setters assíncronos aplicavam resultados ao estado corrente sem conferir o contexto de origem. | Versão de contexto invalida respostas antigas; seleção invalida cache e fecha editores antigos. Retornar ao contexto original após uma operação antiga força releitura. Testes de família e mês passaram. | Corrigido e validado |
| P2 — classificação de cartão divergente | Gráfico usava startsWith(cartao); métricas/parcelamento consultavam isCard. | Um resolvedor usa isCard cadastrado, inclusive false. Somente chaves sem cadastro usam cartao/cartao_ como fallback legado. Gráfico e métricas concordam nos dois modos; nenhuma chave/flag foi migrada. Parcelamento continua validado pelo cadastro e API existentes. | Corrigido e validado |
| Exclusão de lote sem recuperação de rede | ImportHistory não capturava rejeição nem bloqueava confirmação repetida; respostas de itens podiam sobreviver ao ciclo anterior. | Catch mantém lote e mostra erro; trava síncrona e busy; resultado de outro ciclo ignorado; limpeza invalida requisições antigas de itens. | Corrigido, mas com validação pendente do caminho de exclusão em integração D1 isolada |
| Confirmação duplicada da importação | O busy em estado React não é uma trava síncrona para dois eventos antes do próximo render. | Ref local de envio bloqueia duplicação imediata. Fixture confirmou dois cliques e apenas um POST simulado. Resultado continua exigindo lote válido confirmado. | Corrigido e validado |
| Metadados de lote após edições/exclusões concorrentes | Deltas baseados em valores lidos antes da escrita: duas edições 100→200 e 100→300 podiam deixar total 400 para gasto 300; exclusão repetida podia decrementar duas vezes. | Quantidade e total são calculados pelas linhas atuais, dentro do mesmo db.batch da mutação. SQL real do helper validado em transações SQLite em memória, com família diferente e exclusão repetida. | Corrigido, mas com validação pendente do adaptador D1 em homologação isolada |
| Erros como sucesso e perda da conclusão da importação | Correções anteriores foram relidas e exercitadas. A persistência da conclusão no pai ainda estava limitada ao mobile. | Severidades explícitas preservadas; confirmação no pai agora também no desktop; erro posterior de leitura não apaga a confirmação real. | Corrigido e validado |
| Foco/fechamento e preservação de formulário em erro | Busy dos editores precisava acompanhar as operações; erro global podia ficar atrás do modal. | Editor mostra o erro no próprio diálogo, impede fechamento/envio durante atualização e mantém campos após falha. Proteção de descarte, X, Escape, Tab e restauração de foco anteriores revalidados. | Corrigido e validado |
| Vulnerabilidade de troca de carteira por membro comum | Revisão encontrou barreiras de servidor por família e requireAdmin; testes de UI não expõem seletor/admin a membro. | Nenhuma exploração de produção realizada; não há evidência de bypass novo. | Não reproduzido; configuração externa da identidade ainda depende de validação |
| Configuração de confiança dos cabeçalhos de identidade | Hostname e cabeçalhos são validados no código, mas sua origem autenticada depende da borda. | Confirmar stripping/injeção de cabeçalhos e rotas alternativas na infraestrutura; nenhuma configuração sensível foi consultada. | Pendente, com justificativa |
| Typecheck global preexistente | Tipos de servidor, runtime Cloudflare e tooling fora das mudanças. | Build/lint passaram; diagnósticos registrados separadamente e não corrigidos fora do escopo. | Pendente, com justificativa |
| Exatamente uma criação após resposta perdida e retry manual | Não há idempotency key persistente nos POSTs de lançamentos/importação. Uma falha de transporte não prova rollback do servidor. | Bloqueados envios simultâneos locais, sem retry automático; avisos orientam conferir registros antes de repetir. Garantia entre abas/reloads/tentativas distintas requer solução no servidor e definição específica de contrato. | Pendente, com justificativa |

## 3. Regra de cartão preservada

- Pagamento registrado com isCard=true é cartão, independentemente do prefixo (ex.: pagamento_UUID).
- Pagamento registrado com isCard=false continua não sendo cartão mesmo se começar por cartao_.
- Somente registro histórico cujo método não conste do cadastro recebe fallback cartao ou cartao_. Outros prefixos parecidos não são classificados automaticamente.
- Totais do mês, centavos, distribuição de parcelas, datas e competência de importados não foram redefinidos. O helper de lote apenas restaura os mesmos agregados às linhas efetivamente existentes.

## 4. Arquivos alterados nesta rodada

- app/components/finance-dashboard.tsx — recarga de configuração, validação de leitura, proteção local de handlers/contexto, busy/erro, classificação e confirmação de importação compartilhada.
- app/components/ui.tsx — busy/erro no EditorFrame, reaproveitando o padrão visual existente.
- app/components/transactions.tsx — desabilitar ações da lista de entradas durante exclusão.
- app/components/imports/import-workspace.tsx — trava síncrona de confirmação.
- app/components/imports/import-history.tsx — falha de rede, busy e descarte de respostas obsoletas.
- app/lib/finance-ui.ts — resolvedor único de cartão.
- app/lib/server/import-batch-totals.ts (novo) — subconsultas parametrizadas de contagem/soma por lote e família.
- app/api/finance/route.ts — reconciliação de lote na mesma transação de edição/exclusão; contratos HTTP preservados.
- tests/finance-ui.test.mjs — casos de cartões novos/legados/conflitantes.
- tests/import-batch-totals.test.mjs (novo) — reprodução do delta antigo e verificação SQL em memória.
- tests/rendered-html.test.mjs — expectativa de navegação atualizada para exigir permissão com dados prontos.
- docs/superpowers/plans/2026-11-13-pre-deploy-stabilization.md — plano de execução.
- docs/RELATORIO_ESTABILIZACAO_PRE_DEPLOY.md e docs/estabilizacao-pre-deploy/ — relatório/evidências.
- outputs/mobile-parity/stabilization.cjs e harness de feedback (ignorados pelo Git) — automação local, mocks e logs.

Alterações anteriores de app-shell, layout, CSS mobile e outros arquivos já existentes no workspace não foram refeitas por esta rodada.

## 5. Verificações executadas

| Verificação | Resultado | Limite |
| --- | --- | --- |
| npm run lint | Passou, sem erros/avisos na execução final | app/tests/db locais |
| npm run build | Passou, cinco ambientes compilados | Não iniciou Worker, D1 ou servidor de produção |
| finance-ui, finance-client, mobile-presentation, rendered-html, import-batch-totals, import-api-structure, trusted-identity, http-security | 48 testes passaram; 0 falhas | Mocks, testes puros, leitura de fonte e SQLite em memória |
| Harness funcional loopback | 15 cenários passaram; 0 falhas/erros JavaScript | Componentes reais, fetch simulado, sem origem pública |
| Harness dos feedbacks/diálogos/importação | 17 checks passaram; 11 capturas reais; sem erros JS | 390×844 e conferência direcionada desktop 1280×900; não Safari físico nesta rodada |
| TypeScript isolando app/db/worker de cópias antigas em outputs | Não passou por erros fora dos arquivos alterados | Nenhum diagnóstico nos componentes/helper/API alterados; ver pendências abaixo |

### Cenários funcionais registrados

- allowIncome activation awaits complete reload
- failed reload never presents stale consolidated totals
- disable income removes income destinations and totals
- optimistic income deletion rollback network
- optimistic income deletion rollback http
- duplicate category submit sends one request
- late expense reply cannot contaminate another family
- late write cannot change the new period
- edit expense retains draft on network failure 390
- edit expense retains draft on network failure 1280
- member never gets household switch or admin destination
- card chart and metrics agree false
- card chart and metrics agree true
- duplicate expense submit cannot create two requests
- failed expense preserves form and explicit error

### Artefatos

- [Resultados funcionais](estabilizacao-pre-deploy/evidencias/functional-results.json).
- [Resultados de feedback e capturas](estabilizacao-pre-deploy/feedback/verificacao.json).
- Logs locais: outputs/mobile-parity/stabilization-unit.log e stabilization-types.log; harnesses não acessam APIs de produção.
- Os servidores loopback e navegadores temporários dos testes foram encerrados ao terminar. O Quick Tunnel da demonstração anterior não foi utilizado, atualizado ou recriado para esta validação.

## 6. Segurança funcional e dependências externas

**Confirmado no código atual:** operações financeiras resolvem requireHousehold e usam context.householdId nas leituras/escritas; referências a categoria, pagamento e integrantes são verificadas no contexto da família; seleção de outra carteira exige canAccessHousehold e administrador; administração chama requireAdmin; a UI oculta receitas quando desabilitadas e destinos administrativos a membro comum. A reconciliação nova mantém os dois filtros (lote e família).

O cache continua somente em memória, separado por família/mês. A seleção explícita agora também invalida o cliente. Leituras antigas já tinham active/generation; escritas passaram a conferir a versão do contexto. Esses controles não substituem a autorização do servidor nem sincronizam automaticamente abas/usuários diferentes.

**Identidade externa:** resolveTrustedIdentity exige ambos os cabeçalhos oai-authenticated-user-email/id e hostname configurado; o modo administrador local exige development, flag explícita e host loopback. O hostname é uma restrição de roteamento, não uma assinatura criptográfica da identidade. É necessário confirmar na infraestrutura que cabeçalhos enviados pelo visitante são removidos/substituídos por valores autenticados, que não há rota alternativa que aceite identidade forjada, que SITE_HOST/ADMIN_EMAIL são corretos e que o fallback local não está habilitado no runtime de produção. Não foram lidos valores secretos nem tentados ataques à borda.

Não foi demonstrada vulnerabilidade explorável de produção. Testes puros de identidade/HTTP e revisão de filtros não comprovam a configuração do serviço hospedado. O DELETE de receita continua obedecendo à autorização familiar já existente; não foi criada uma nova política de negócio para exclusão de receitas históricas quando allowIncome=false.

## 7. Pendências e riscos restantes

1. **Integração D1:** executar, em banco descartável e isolado autorizado, edição e exclusão concorrentes de itens importados e confirmar rollback integral se a segunda instrução do batch falhar. SQLite validou o SQL e as invariantes; não foi executada integração real com o adaptador D1 nesta rodada.
2. **Borda de identidade:** confirmar as condições de infraestrutura descritas acima. O código sozinho não comprova a origem confiável dos cabeçalhos.
3. **Idempotência durável:** permanece possível repetir uma criação já confirmada no servidor se sua resposta for perdida e o usuário iniciar uma tentativa distinta. Não há retry automático. A trava local não é apresentada como garantia de exatamente uma vez.
4. **Typecheck preexistente:** kind de categoria e email de membros em finance-data.ts; null em observability/measure.ts; declarações cloudflare:workers/Fetcher/D1Database; drizzle-kit ausente; declaração do import PDF ?url na configuração isolada. O build passa. A rodada anterior já registrava falha global de tipos; não foram instaladas dependências ou corrigidos módulos alheios ao escopo.
5. **Concorrência entre abas e dados legados:** não houve migração/reparo de metadados antigos, varredura do D1, reconciliação global ou mudança da regra de atribuição histórica por nome de integrante. Alterações feitas em outra aba/pessoa dependem de nova leitura/TTL existente.
6. **Dispositivo e formatos:** o usuário aprovou a demonstração no iPhone anteriormente; estes testes funcionais usaram Chromium local. Safari físico com rede oscilante, teclado/leitor de tela, PDF/XLSX e impressão não foram novamente exauridos. Proteção de envio não adiciona persistência de rascunho entre recargas.

## 8. Preservação visual

Nenhum arquivo CSS, paleta, tipografia, card, navegação inferior, espaçamento, breakpoint ou microinteração foi alterado nesta rodada. Componentes reais foram utilizados nos dois modos mobile; formulários/diálogos afetados foram exercitados também em desktop. Mudanças visíveis se limitam aos estados funcionais necessários: carregamento, controles temporariamente desabilitados, avisos pendentes/erro e confirmação persistente de importação no desktop. Não se declara comparação pixel a pixel de todas as telas.

## 9. Avaliação de prontidão para deploy

Os P1 de reativação de receitas e rollback de exclusão não voltaram a se reproduzir nos cenários locais. Os totais/gráficos concordam e os checks relevantes/lint/build passaram. Não há falha nova reproduzida restante nos fluxos cobertos.

**Não recomendo publicar sem concluir a validação de integração D1 do batch novo e a confirmação da borda de identidade.** Esses são bloqueadores de liberação por validação pendente, não alegações de incidente ou vulnerabilidade comprovada. A falha global de tipos e o risco preexistente de retry após resposta perdida também precisam permanecer explícitos na decisão de publicação.

Com essas validações externas resolvidas e os riscos remanescentes aceitos/documentados, a implementação local tem base para publicação controlada. Não foi realizado deploy, Git add/commit/push/reset/rm, acesso a dados reais, mudança de schema/migração, configuração sensível ou criação de ambiente público nesta etapa.
