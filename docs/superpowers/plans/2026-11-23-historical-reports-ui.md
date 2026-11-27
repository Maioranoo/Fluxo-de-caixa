# Fase 2.2 — Relatórios de 3 e 12 meses

**Goal:** Integrar GET /api/reports aos relatórios de 1, 3 e 12 meses, no mobile e desktop.
**Architecture:** Componente de consulta escopado por família, mês final, duração e revisão dos dados. Cancelar respostas obsoletas; valores, totais e série vêm da API. Adaptador apenas de apresentação para ícones, razões geométricas e percentuais já aprovados. Impressão permanece mensal e explicitamente identificada.
**Tech Stack:** React web, TypeScript, gráficos SVG/CSS existentes, API D1 somente leitura.
**Spec:** Solicitação Fase 2.2 desta conversa; implementação autorizada sem commit.

## Decisões
- Seletor 1/3/12 meses com mês final existente; intervalo completo e explicação de janela móvel.
- Reutilizar cards e rosca mobile; desktop conserva tabela e documento mensal identificados, com controles e visão histórica adicionais.
- Não criar Extrato histórico. Categoria de período maior abre aviso com intervalo e oferece explicitamente somente o mês final; retorno mantém duração e contexto. Nunca apresentar o subtotal mensal como total histórico.
- Categorias e saldos usam metadados e centavos do GET /api/reports; não reagrupar lançamentos no cliente.
- PDF continua mensal: aviso e identificação do mês final; privacidade pede confirmação de valores reais.
- Nenhuma alteração de API, schema, domínio financeiro, Resumo ou Categorias. Apenas D1 local, sem commit/push/merge/deploy.

## Tarefas
- [x] Testes de adaptação dos agregados, duração/contexto e renderização privada.
- [x] Consulta cancelável com guarda contra respostas de outra família/período e estados de erro/vazio.
- [x] Controles, barras mensais, totais, rosca e distribuição, preservando mensal e desktop.
- [x] Limitação explícita do Extrato e exportação mensal.
- [x] Validar 1/3/12 meses em Aurora/Ipê, meses vazios, privacidade, responsividade e PDF; build, testes, lint e TypeScript.

## Evidências finais
- Build e 236 testes aprovados; lint sem erros.
- Comparação independente: 18 consultas locais de 1/3/12 meses, totais, séries e categorias; domínio e schema inalterados, SQLite íntegro.
- Navegador: Aurora/Ipê, 1/3/12 meses, 320/390/800 px, desktop 1440 px, privacidade, percentuais, gráficos, cores e exportação mensal.
- Meses vazios, respostas atrasadas descartadas, erro com nova tentativa, teclado, troca de mês e duração nos dois sentidos de redimensionamento.
- Retorno com atraso de 500 ms: foco na categoria, duração 12 e rolagem 948 px preservados. Captura de histórico não sobrescreve posição de origem enquanto navega ou aguarda o relatório; teste de regressão incluído.
- PDFs conferidos por extração textual: novembro/2026 correto, sem consolidados de 3/12 meses. Categoria com movimentos somente nos meses anteriores abre mês final vazio explicitamente, sem falsa indicação de total histórico.
- Somente leituras locais; browser bloqueou mutações e tráfego externo. Nenhum commit/push/merge/deploy.
