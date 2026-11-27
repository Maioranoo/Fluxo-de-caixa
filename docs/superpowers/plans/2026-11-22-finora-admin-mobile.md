# Fase 1.3 — Administração mobile

Escopo: UI mobile de Administração na feature/finora-mobile-ui; manter handlers, autorizações, payloads e desktop. Sem commit/publicação.

1. Testar a apresentação das famílias, família ativa, integrantes, formulários e ausência completa de controles administrativos para usuários comuns.
2. Criar MobileAdministration, usando FinanceData e os handlers existentes do dashboard. Preservar o formulário de família (nome, allowIncome e integrantes iniciais), integrantes e backup. Usar FinancialSelect para escolher família; manter criação/edição exclusivamente nas capacidades atuais da API.
3. Adicionar CSS somente screen/320–800px e suporte de viewport/foco ao editor de integrante, sem alterar o editor desktop ou outros formulários. Manter confirmação de remoção existente.
4. Testar criação de famílias e integrantes sintéticos, edição/remoção, duplicidade, alterações reversíveis de allowIncome e isolamento. Restaurar os dados iniciais; limpar somente as famílias temporárias criadas pelo teste, pois não existe endpoint de exclusão de família.
5. Validar usuários comuns com a autorização real executada localmente e teste visual do estado sem privilégios, sem adicionar modos de autenticação ao aplicativo.
6. Rodar build, testes, lint, TypeScript e revisão independente. Conferir desktop e telas externas, registrar resultados e limites, sem commit.

Limites atuais preservados: família existente permite alterar receitas; não há edição de nome ou exclusão de famílias. O ambiente local padrão autentica como administrador; o teste de integrante comum deve exercitar a lógica existente sem esse atalho em um executor local isolado.

## Resultados de validação

- Build e lint passaram; 182 testes passaram, incluindo apresentação/limites/estados administrativos e rejeição de mutações para integrantes comuns.
- TypeScript mantém os oito erros preexistentes, fora dos arquivos alterados.
- Aurora e Ipê: criação de família com integrantes iniciais, remoção de campo inicial, adição/edição/remoção de integrante, cancelamento de remoção, rejeição de e-mail duplicado, troca reversível de allowIncome e seleção de família verificados no navegador local.
- Autorizações reais executadas contra o D1 local: integrantes comuns das duas famílias recebem 403 em GET/POST/PATCH/DELETE administrativos e na tentativa de acessar a outra família. O atalho local de administrador foi desativado somente no executor do teste, sem modificar configuração ou código do aplicativo.
- Duas famílias temporárias vazias foram removidas pelo executor local guardado (IDs e nomes exatos, sem aceitar dados financeiros vinculados). D1 voltou a 2 famílias, 5 integrantes, 12 categorias, 27 despesas e 6 entradas originais, sem lotes. Registros originais, chaves estrangeiras e integridade conferidos.
- Viewports de 320 a 800 px sem rolagem horizontal; editor com altura de 480 px; teclado Enter/Escape e restauração de foco; acesso ao backup preservado sem executar download.
- Desktop comparado à captura anterior: zero diferença de pixels; campos e ações do editor desktop preservados. Revisão independente sem achados.
- Artefatos e dados sintéticos ficam somente em outputs ignorado. Nenhum schema, endpoint, regra financeira ou autenticação alterado; sem commit/publicação.

Limitação: o teclado virtual foi avaliado por viewport reduzido no Chromium; conferir o comportamento em aparelhos iOS/Android na revisão visual. Renomeação/exclusão de famílias não foram adicionadas, pois não existem na API atual.
