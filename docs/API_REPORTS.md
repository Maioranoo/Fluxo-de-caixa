# Consultas financeiras históricas

`GET /api/reports?month=2026-11&months=3`

- `month`: obrigatório, YYYY-MM, entre 2000 e 2200.
- `months`: 1 (padrão), 3 ou 12; meses consecutivos incluindo o final. Todo o intervalo deve caber nos limites. Parâmetros desconhecidos, duplicados ou ambíguos retornam 400.
- Identidade e seleção de família usam a autorização existente e o cabeçalho `x-household-id`. A rota não cadastra famílias ou integrantes ausentes.
- Resposta: `household`, `period`, `totals`, `categoryDistribution`, `series` mensal crescente, incluindo meses vazios.
- Totais e série: `expensesCents`, `expenseCount`; quando `allowIncome=true`, também `incomeCents`, `incomeCount`, `balanceCents`. Famílias somente despesas não recebem receitas nem saldo.
- Distribuição: `categoryId`, `kind`, nome e personalizações atuais, `totalCents`, `transactionCount`. ID e tipo identificam a categoria; nomes não são chaves. Categoria nula e metadados indisponíveis têm rótulos distintos.
- Competência de despesas: `referenceMonth` quando preenchido; caso contrário, mês de `occurredAt`. Receitas usam `occurredAt`. Parcelas existentes são contabilizadas individualmente, sem projeções.
- Três SELECTs em um batch D1: família, despesas agregadas, receitas agregadas autorizadas. Sem schema novo, mutações ou carregamento de lançamentos individuais.
- SQL soma inteiros, transporta agregados como texto; aplicação acumula com BigInt e converte apenas números seguros. Estouro de precisão retorna 422; falhas internas retornam 500 genérico. Autorização mantém 401/403/404. Respostas usam `private, no-store`.
- Não há comparação com períodos anteriores, impressão, UI ou alteração de `/api/finance` nesta entrega.

## Verificação

- `npm test`: build e testes determinísticos; SQL executado em SQLite em memória, com dados sintéticos para importações, homônimos e receitas ocultas.
- `npm run lint`.
- `npx tsc --noEmit --pretty false --incremental false`: oito erros preexistentes, fora desta implementação.
- Com `npm run finora:dev` ativo, `node tests/integration/reports-read.integration.mjs`: 18 GETs locais, períodos de 1/3/12 meses em Aurora e Ipê; comparação independente com registros do D1 aberto somente para leitura, incluindo distribuição e série. Compara também `/api/finance`, dados de domínio, schema e integridade antes/depois.

Novembro/2026 local: Aurora despesas 223130, receitas 695000 e saldo 471870 centavos; Ipê despesas 213140 centavos e nenhum campo financeiro de receitas. Nenhuma alteração de dados de domínio ou schema na validação. Metadados técnicos de limitação de requisições são geridos pelo middleware existente.
