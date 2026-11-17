# Plano de estabilização pré-deploy — 13/11/2026

Escopo: corrigir os defeitos reproduzidos no frontend atual, preservando estilos, APIs e banco. Sem Git de escrita, deploy, migrações ou testes públicos. Fonte: código atual, auditoria, especificação mobile, relatórios recentes, PRODUCT e DESIGN.

1. Reproduzir com fixtures locais: false→true com receitas omitidas, erro de releitura, true→false; exclusão de entrada rejeitada; envio repetido; resposta antiga após família/período; divergência de cartão.
2. finance-dashboard.tsx: recarregar a configuração sem apresentar saldos incompletos; catch/finally e guarda local de operações duplicadas; ignorar resultados de outro contexto e preservar drafts; normalizar avisos e busy no editor sem redesign.
3. finance-ui.ts: uma interpretação de cartão usando cadastro isCard como autoridade e fallback legado somente sem cadastro; testes de casos conflitantes e totais.
4. import-history/import-workspace quando afetados: confirmar exclusão/rede sem sucesso precoce e proteger duplicação; manter confirmação de importação e campos.
5. Revisão estática focada de tenancy, APIs, identidade e cache. Usar testes puros/fixtures sem importar runtime D1. Registrar dependências externas e limites de idempotência, sem alegar exploração.
6. Rodar apenas os testes relevantes, lint e build; revalidar fluxos afetados a 390×844 e desktop em servidor loopback isolado (sem Quick Tunnel). Entregar docs/RELATORIO_ESTABILIZACAO_PRE_DEPLOY.md com evidências, estados e bloqueadores.
