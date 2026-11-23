# Fase 1.5 — Detalhes do lançamento mobile

Referência consultada: FINORA src/telas/transacao/DetalheTransacao.js, Card, Tela, Botao e ItemTransacao. Reproduzir resumo centralizado, linhas de dados, retorno e ações, com a paleta existente. Não portar situações ou recursos inexistentes.

1. Testar resolução por tipo e ID, allowIncome, dados opcionais, parcelamentos, importação e privacidade em HTML renderizado. Atualizar o teste do Extrato para a ação de consulta, mantendo a edição direta nas outras listas.
2. Criar MobileMovementDetail: CategoryIcon, valor com usePrivateMoney, descrição/tipo, data/categoria/integrante/pagamento e dados de parcela quando disponíveis. Reutilizar a API GET de histórico existente para o nome/origem do arquivo, com abort e householdId explícito. Sem alteração de contratos ou endpoints.
3. Integrar ao MobileStatement com seleção por tipo/ID. A lista permanece montada e oculta durante os detalhes; filtros, busca, página e tipo permanecem em memória. Salvar/restaurar scroll e foco no retorno. Atualizar os detalhes a partir dos registros atuais, fechando a consulta se o lançamento desaparecer.
4. Reutilizar handlers de editar/excluir do dashboard e respectivas confirmações. Não mudar Resumo/Relatórios/desktop. MobileExpenseCard terá onView opcional, preservando sua edição direta nos consumidores existentes.
5. Aplicar CSS somente mobile: Inter, margem 24, cartões sem sombra, ícone 52, valor 26, botões 49/13 e safe areas. Ocultar o cabeçalho do Extrato apenas durante a consulta.
6. Validar Aurora/Ipê: despesas/receitas, parcela e lote sintéticos, edição/exclusão, retorno com filtros e scroll, cancelamentos, privacidade, isolamento e desktop. Limpar somente os lançamentos/lotes temporários; preservar dados originais.
7. Build, suíte, lint, TypeScript, revisão independente e resultados, sem commit/push/merge/deploy.

Navegação acompanha o padrão interno atual do aplicativo, com botão Voltar; não cria rotas ou altera a navegação inferior. Contagem de parcelas só é mostrada quando o grupo existe e a descrição contém o sufixo válido já produzido pelo sistema; caso contrário, indicar apenas compra parcelada. Dados financeiros não são recalculados.

## Resultados de validação

- Build, lint e 194 testes passaram. TypeScript mantém os oito erros preexistentes, sem novos erros nos arquivos alterados.
- Aurora e Ipê: consulta antes da edição, atualização do card após salvar, retorno ao Extrato com busca/filtros/tipo preservados e exclusão de compra parcelada com a confirmação existente. As três parcelas de meses diferentes foram removidas corretamente nos registros sintéticos.
- Importações: lotes sintéticos com 55 itens permitiram verificar página 2, rolagem e foco no retorno; edição/exclusão de item mantendo o contexto. Nome do arquivo, formato, lote, responsável e mês de destino vieram da API de histórico já existente, com householdId explícito e cancelamento de requisição ao sair.
- Aurora: consulta/edição/exclusão de receita; Ipê: receitas continuam indisponíveis. IDs iguais de tipos diferentes, ausência de dados opcionais e categorias antigas/incompatíveis cobertos por testes.
- Privacidade: valores ocultos no texto visível, árvore acessível e confirmação de exclusão; campos do editor continuam com os valores reais. A informação falada utiliza texto acessível explícito, sem depender de aria-label em elemento genérico.
- Viewports 320–800 px sem rolagem horizontal. Retorno à lista preservou página, busca, filtros, foco e scroll. Desktop continuou abrindo diretamente o editor, com zero diferença de pixels em relação à captura anterior.
- Todos os registros temporários foram removidos. Verificação do D1 local confirmou os 27 gastos, 6 receitas, 12 categorias e 5 integrantes originais; nenhum lote ou regra residual, integridade e chaves estrangeiras válidas.
- Revisão independente sem achados. Nenhuma alteração em endpoints, schema, autenticação, regras financeiras, Resumo ou Relatórios. Estado, validações e handlers do dashboard permanecem iguais.
- Scripts e capturas somente em outputs ignorado pelo Git. Sem commit/push/merge/deploy.

Limitações: validação em Chromium com viewports simulados; conferir interação em aparelho real. A consulta usa o botão Voltar do padrão interno atual e não cria histórico de rotas. Metadados do arquivo dependem da disponibilidade do histórico; em caso de falha, o lançamento e suas ações continuam disponíveis.
