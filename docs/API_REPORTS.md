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
- A consulta padrão não inclui comparações; a opção aditiva está documentada abaixo. `/api/finance` permanece inalterada.

## Verificação

- `npm test`: build e testes determinísticos; SQL executado em SQLite em memória, com dados sintéticos para importações, homônimos e receitas ocultas.
- `npm run lint`.
- `npx tsc --noEmit --pretty false --incremental false`: oito erros preexistentes, fora desta implementação.
- Com `npm run finora:dev` ativo, `node tests/integration/reports-read.integration.mjs`: 18 GETs locais, períodos de 1/3/12 meses em Aurora e Ipê; comparação independente com registros do D1 aberto somente para leitura, incluindo distribuição e série. Compara também `/api/finance`, dados de domínio, schema e integridade antes/depois.

Novembro/2026 local: Aurora despesas 223130, receitas 695000 e saldo 471870 centavos; Ipê despesas 213140 centavos e nenhum campo financeiro de receitas. Nenhuma alteração de dados de domínio ou schema na validação. Metadados técnicos de limitação de requisições são geridos pelo middleware existente.

## Comparação opcional — Fase 2.3

`GET /api/reports?month=2026-11&months=3&compare=previous`

- Sem `compare`, o contrato anterior permanece intacto. O único valor aceito é `previous`, sem duplicatas. Autenticação, família, validação de períodos e competência são as mesmas.
- A janela anterior tem a mesma duração e termina no mês imediatamente anterior ao início da atual. Novembro/2026: 1 mês compara outubro/2026; 3 meses compara junho–agosto/2026; 12 meses compara dezembro/2024–novembro/2025.
- Três SELECTs no mesmo batch agregam até 24 meses; as duas janelas são particionadas antes de agregar os relatórios. Nenhum lançamento individual é carregado ou modificado.
- O campo adicional `comparison` possui `status: available`, `period`, `previousTotals` e `changes`. Cada métrica (`expenses`, e somente com receitas habilitadas `income`/`balance`) contém `currentCents`, `previousCents`, `differenceCents`, `percentageBasisPoints`, `direction` e `outcome`.
- `differenceCents` é atual menos anterior, com BigInt e conversão apenas dentro do intervalo seguro. Não é o sinal de um lançamento. Despesas menores são favoráveis; receitas e saldo maiores são favoráveis.
- `percentageBasisPoints` é uma string inteira com centésimos de ponto percentual: `183` significa +1,83%; `-84` significa −0,84%. A fórmula é diferença / módulo da base anterior × 100; arredondamento a duas casas, metade afastada de zero. String preserva precisão mesmo em variações extremas.
- Base anterior zero produz `null`, nunca percentual artificial. A interface mostra Sem base de comparação. Variação não nula que arredonda a zero aparece como inferior a 0,01%.
- Se a janela anterior completa ultrapassar janeiro/2000, retorna apenas `comparison: {status: unavailable, reason: period_before_supported_range}`; o relatório atual continua válido, sem base financeira fictícia.
- Famílias somente despesas não recebem receitas ou saldo em `previousTotals` nem em `changes`. Privacidade mobile oculta valores, percentuais, tendências e a indicação de base zero; o card não é impresso. Documento e PDF mensais permanecem inalterados.

Verificação adicional: `node tests/integration/report-comparison-read.integration.mjs`, com o servidor local isolado ativo. São 30 consultas comparativas, cada uma conferida com o contrato sem comparação e com os lançamentos reais do SQLite aberto somente para leitura. Inclui meses vazios, saldos negativos e limites de calendário; compara domínio/schema antes/depois e integridade SQLite. Negativos, precisão extrema, empates de arredondamento e competência importada também são exercitados por testes determinísticos em memória.
