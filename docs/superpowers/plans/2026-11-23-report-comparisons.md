# Fase 2.3 — Comparação com períodos anteriores

**Goal:** Comparar receitas, despesas e saldo em janelas anteriores consecutivas de 1/3/12 meses, com centavos calculados no servidor.
**Architecture:** GET /api/reports recebe opção aditiva compare=previous; sem opção mantém resposta existente. Um batch de SELECTs agrega no máximo 24 meses com a competência atual; particiona janelas por mês e reutiliza a agregação existente. Diferenças com BigInt, percentuais arredondados no servidor em centésimos de ponto percentual representados por string inteira. Front-end apenas formata e apresenta.
**Spec:** Solicitação Fase 2.3 desta conversa. Somente feature/finora-mobile-ui e D1 fictício local. Sem commit/push/merge/deploy.

## Decisões
- Janela anterior termina no mês imediatamente anterior ao início da atual, sempre com a mesma duração.
- Base percentual = módulo do valor anterior; percentuais positivos indicam aumento mesmo quando o saldo anterior é negativo. Explicação visual para base negativa.
- Base zero: percentual nulo e texto Sem base de comparação, inclusive quando ambos os valores são zero. Diferença monetária real continua disponível.
- Arredondamento percentual a 2 casas, metade afastada de zero; variação não nula arredondada a zero aparece como inferior a 0,01%, sem falso percentual zero.
- Antes de janeiro/2000: comparação indisponível, sem consultar período fora dos limites nem inventar valores prévios zero.
- Despesa menor é favorável; receita/saldo maior é favorável. Indicadores de comparação não substituem sinais e cores dos lançamentos.
- Famílias somente despesas não recebem métricas de receitas ou saldo, nem na base anterior.
- Privacidade mobile oculta diferenças, percentuais, base zero e sinal/semântica do resultado em textos, estilos e acessibilidade; impressão/PDF mensal não recebe o card.

## Tarefas
- [x] Testes de janelas, zero, negativos, arredondamento, limites e precisão segura.
- [x] Tipos e cálculo somente servidor; GET retrocompatível, parâmetros estritos, SQL/competência e isolamento.
- [x] Cards de comparação mobile/desktop, integração opcional e privacidade.
- [x] Verificação independente com registros do D1 local, leituras somente, incluindo 1/3/12 meses e vazios.
- [x] Build, testes, lint, TypeScript, navegação/responsividade e impressão/PDF preservados; revisão final.
## Evidências
- Build e 250 testes aprovados; lint sem erros. TypeScript mantém oito erros preexistentes, sem novos.
- 30 consultas comparativas HTTP locais conferidas contra os registros efetivos do SQLite aberto somente para leitura; contrato sem compare idêntico, domínio/schema inalterados, integridade e chaves estrangeiras válidas.
- Testes determinísticos: competência importada, base negativa, zeros, empates de arredondamento, diferenças inseguras rejeitadas e percentuais extremos sem perda.
- Browser em Aurora/Ipê: 1/3/12 meses, 320/390/800 px e desktop 1440 px, sem erros JS, mutações ou conexões externas. Preservados gráficos, categorias, seleção de período e limite mensal do Extrato.
- Novembro/2026 contra outubro/2026: Aurora despesas +4000 centavos (+1,83%), saldo -4000 (-0,84%); Ipê somente despesas +4000 (+1,91%). Janelas anteriores de 3 e 12 meses sem movimentos retornam percentual nulo, sem base artificial.
- Dezembro e janeiro/2027 testam diferenças negativas e melhora de saldo anterior negativo realmente existente, sem alterar massa. Meses vazios e limite janeiro/2000 verificados.
- PDF de ambas as famílias conferido por extração textual: novembro/2026 e totais mensais originais, sem comparações ou consolidados históricos.
- Revisão independente sem bloqueantes. Nenhum commit/push/merge/deploy; estado local de domínio preservado.
