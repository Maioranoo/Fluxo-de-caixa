# Fase 2.4 — Extrato histórico

**Goal:** Extrato mobile histórico paginado, filtros completos, totais integrais e navegação dos relatórios sem alterar desktop ou APIs existentes.
**Architecture:** GET /api/statement somente leitura; UNION de despesas/receitas autorizadas, competência referenceMonth, keyset DESC (competência, data, tipo, ID). Cursor opaco validado por escopo e revisão das chaves financeiras filtradas; alteração relevante retorna 409 e o cliente reinicia sem concatenar páginas incompatíveis. Totais inteiros calculados em todo o conjunto. Mesmo batch SQLite para metadados, totais, revisão em blocos pequenos e página.
**Spec:** Fase 2.4 desta conversa. Somente feature/finora-mobile-ui e D1 local fictício. Sem schema/auth/regra financeira nova, produção ou commit/push/merge/deploy.

## Decisões
- Períodos por competência mensal: month=YYYY-MM, from/to=YYYY-MM ou all=true, mutuamente exclusivos. Intervalo personalizado com meses inicial/final. Histórico sem competência aparece em grupo próprio no modo completo.
- Filtros type, category (ID ou uncategorized), categoryType obrigatório para ID, q e payment. Limite padrão 50/máximo100. Busca contém descrição/categoria, insensível a maiúsculas/acentos, sem curingas acidentais.
- Cursor não concede autorização: família e permissões são revalidadas em toda página. Escopo inclui filtros/período/família/allowIncome; cursores inválidos/fora do conjunto são rejeitados. Revisão SHA-256 das chaves ordenáveis e valores/vínculos, em agregados pequenos, detecta mutações relevantes sem guardar snapshots ou criar tabelas.
- IDs de despesa e receita são identidades distintas. Totais nunca são somados no cliente nem limitados à página.
- Cache de páginas exclusivamente em memória e escopado; histórico mobile guarda somente filtros/período/seleção/páginas, sem dados financeiros serializados. Mudanças de dados reiniciam paginação; removidos desaparecem e seleção inválida é encerrada.
- Reutilizar cards, detalhes e formulários aprovados. Busca de registros históricos nos callbacks existentes permanece restrita à família ativa. Operações de gravação usam as APIs e confirmações existentes, sem mudar regras.
- Relatório transmite intervalo completo + ID/tipo; retorno restaura período, posição/foco. Desktop continua mensal. PDFs e /api/finance e /api/reports preservados.

## Tarefas
- [x] Validadores de período/filtros/cursor e testes de fronteiras.
- [x] Serviço SQL/keyset/totais/revisão e GET autenticado, com testes reais SQLite extensos, mutações, importações e parcelamentos.
- [x] Cliente cancelável, cache limitado, reset409 e testes de concatenação/isolamento.
- [x] Integração mobile e relatórios, período/filtros/grupos/carregar mais/detalhes/edição/exclusão/retorno.
- [x] Verificação Aurora/Ipê no D1 local, validação com dados sintéticos extensos, build/testes/lint/TypeScript/PDF e revisão.
## Evidências finais
- Build e 262 testes aprovados; lint sem erros. TypeScript mantém oito erros preexistentes, sem novos.
- SQLite em memória com 3.232 movimentos: ordenação, cursores, totais, importados/parcelados, homônimos, alteração/remoção e isolamento.
- D1 local somente leitura: 19 conjuntos de filtros e 45 páginas; zero duplicações ou perdas. Domínio/schema idênticos antes/depois; integridade/chaves estrangeiras válidas, 27 despesas/6 receitas originais.
- Temporários criados pela API para validar edição/exclusão, parcela e Ipê; backup SQLite consistente antes de cada execução e limpeza no finally. Originais idênticos após limpeza; sequências de IDs e metadados de rate-limit avançam normalmente.
- Browser: histórico completo/intervalos, busca, filtros, privacidade, 320/390/800 px; Report1/3/12 transmite período completo. Sem categoria → Receitas não produz erro. 409 reinicia a página sem concatenação e com aviso persistente.
- Voltar/Avançar: duas páginas/seis registros preservados, detalhes/editor e posições 303 px no Extrato e 1270 px no Relatório restauradas.
- Desktop: nenhuma chamada /api/statement; tabela mensal e edição direta preservadas. PDFs das duas famílias com texto/valores idênticos aos da Fase2.3.
- Regressões /api/finance (18 leituras) e /api/reports (30 comparações) aprovadas. O limite local de requisições foi respeitado; uma execução recebeu429 e foi repetida após expirar a janela, sem alterar proteção.
- Revisão independente sem bloqueantes após corrigir reconciliação de edição histórica, revisão de metadados e troca de tipo em categoria não classificada. Nenhum commit/push/merge/deploy.
