# Fase 3.2 — Interface de Metas e Limites

Escopo aprovado: reutilizar `/api/budgets`, sem alterações no servidor, schema ou regras financeiras. Layout mobile segue `src/telas/metas/Orcamentos.js`, `FormOrcamento.js` e captura 08; desktop recebe apenas um destino e conteúdo compatível com os painéis existentes.

1. Adicionar testes e helpers de apresentação: percentuais calculados com inteiros a partir do limite/consumo recebidos, estados de 80/90/100 e excedido, opções exclusivamente de despesas ainda sem limite, apresentação privada sem valores, percentuais ou barras reveladoras.
2. Implementar tela e editor isolados em `budget-workspace.tsx`: leitura cancelável e vinculada a família/mês, orçamento geral independente dos limites de categoria, CRUD, confirmações, foco, bloqueio de submissões duplicadas e descarte de alterações. Reutilizar CategoryIcon, FinancialSelect, FinancialMoneyInput, FeedbackForm, DialogFrame e contexto de privacidade.
3. Integrar somente os pontos necessários do dashboard/menu/sidebar e a identificação da aba Mais. Reutilizar o seletor mensal e histórico existentes. CSS com prefixo budgets e media queries restritas ao novo destino.
4. Executar build/testes/lint e TypeScript (comparar erros preexistentes). Validar UI em Aurora/Ipê via servidor local, mobile 320–800 e desktop, inclusive meses distintos, estados de consumo, privacidade e isolamento. Backup antes de dados temporários; limpar apenas registros criados pela validação e comparar massa anterior.

Sem commit, push, merge ou deploy. Alertas são apenas indicadores; não há emissão, gravação de recibos nem geração automática de orçamentos.
