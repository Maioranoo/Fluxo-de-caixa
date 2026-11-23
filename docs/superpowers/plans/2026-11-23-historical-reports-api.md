# Fase 2.1 — Consultas financeiras históricas

**Goal:** Infraestrutura somente de leitura para agregados de 1, 3 e 12 meses consecutivos, sem integrar a interface ainda.
**Architecture:** Contrato tipado separado de `/api/finance`; validação estrita de mês final e quantidade. Três SELECTs em um batch D1 consistente: família/permissão e agregados mensais por categoria de despesas/receitas. Competência de despesas é `reference_month ?? occurred_at.slice(0,7)`; receitas seguem a data. Somas SQL inteiras convertidas para texto e acumuladas com BigInt, com rejeição de resultados fora do intervalo JSON seguro, nunca arredondamento silencioso.
**Spec:** Fase 2.1 nesta conversa. Execução inline com writing-plans, TDD e verification-before-completion.

## Contrato e restrições
- `GET /api/reports?month=YYYY-MM&months=1|3|12`; `month` obrigatório; `months` omitido equivale a 1. Só esses parâmetros são aceitos, sem duplicatas.
- Família selecionada exclusivamente pelo mecanismo existente `x-household-id`; membro comum não troca família.
- Retorna `household`, `period`, `totals`, `categoryDistribution` e `series`. Sem lançamentos, membros, comparações ou interface nova.
- Sem receitas habilitadas: não consultar/retornar valores, contagens, categorias de receitas nem saldo.
- Autorização reutilizada com modo sem bootstrap; demais chamadas mantêm seu comportamento padrão.
- Somente feature/finora-mobile-ui e D1 local fictício. Não alterar schema, lançamentos, UI, `/api/finance`, produção; sem commit/push/merge/deploy.

## Trabalho e evidências
- [x] Testes de períodos, limites de calendário e contrato, observando falha inicial.
- [x] Implementar agregação tipada e sem perdas, com zero real nos meses vazios.
- [x] Acrescentar modo de autorização sem provisionamento e serviço/GET somente leitura.
- [x] Testar SQL real e endpoint com SQLite em memória: autenticação, autorização, homônimas, receitas desabilitadas, competência importada, vazio, limites/overflow e ausência de escritas.
- [x] Comparar GET local em Aurora/Ipê com cada lançamento efetivo existente e SQL independente; preservar snapshots e `/api/finance`.
- [x] Build, testes, lint e comparação TypeScript; revisão independente e documentação final.

## Riscos a cobrir
Ano anterior e limite 2000/2200; referência importada diferente da data; dados nulos/sem categoria; categoria de outra família/tipo não pode fornecer metadados; permissão e dados devem ser lidos no mesmo snapshot; erro inesperado não pode revelar dados; total acima da precisão segura deve falhar explicitamente.
