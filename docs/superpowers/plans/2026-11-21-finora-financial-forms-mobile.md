# Etapa 3 — Formulários e modais financeiros mobile

Escopo: criação/edição de gastos e entradas e confirmações financeiras até 800 px. Branch feature/finora-mobile-ui, exclusivamente no D1 local sintético. Nenhuma mudança em APIs, schema, cálculos, validações financeiras, Resumo, listagem ou navegação.

1. Capturar baselines desktop dos quatro fluxos e mobile das telas já aprovadas.
2. Criar testes para máscara monetária sem perda de centavos/limites, datas de calendário com limites e adaptação responsiva dos controles.
3. Adaptar os controles existentes de forma progressiva: no desktop renderizam o input/select original; no mobile oferecem moeda com prefixo, data nativa com atalhos e seleção em folha inferior acessível. Os mesmos eventos alimentam os handlers existentes.
4. Aplicar Inter, medidas do FINORA (campos 52, botões 49, raios 12/13, margem 24), formulário vertical e edição mobile com área rolável. Tratar foco, Escape, fechamento com alterações, teclado e busy/error sem mudar o comportamento desktop.
5. Validar criação e edição reais, parcelamento, campos opcionais importados, confirmações e famílias Aurora/Ipê somente com dados sintéticos. Comparar baselines, executar build/testes/lint/tipos e revisar código.
6. Entregar preview, evidências e limitações, sem commit/push/merge/deploy.
