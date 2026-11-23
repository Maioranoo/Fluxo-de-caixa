# Mobile feedback implementation plan

**Goal:** Padronizar somente a apresentação mobile das validações existentes.
**Architecture:** Camada React de apresentação sobre campos e formulários existentes. As mensagens dos handlers e as restrições nativas continuam sendo a fonte de validação; desktop retorna o markup original. Sem operações de gravação no D1 durante a validação desta entrega.
**Tech Stack:** React web, TypeScript, CSS responsivo, node:test e Playwright local.
**Spec:** Solicitação Fase 1.6 nesta conversa.

## Restrições
- Somente feature/finora-mobile-ui; sem commit, deploy ou recursos remotos.
- Não alterar handlers financeiros, contratos, schema ou regras de validação.
- Preservar seletores, foco, máscaras e confirmações aprovados.

## Execução e verificação
- [x] Testar mensagens de validade e associação conservadora de erros aos campos; desktop deve renderizar identicamente.
- [x] Implementar feedback acessível reutilizável, integração nos formulários financeiros/categorias/importações e CSS exclusivamente até 800px.
- [x] Exercitar erros nativos, mensagens dos handlers e respostas de rede simuladas (erro/carregamento) em Aurora e Ipê, sem gravar no banco.
- [x] Verificar teclado, foco, leitura acessível, normalização visual e desktop.
- [x] Executar build, testes, lint e comparação de TypeScript; comparar dados locais antes/depois.

## Pontos de revisão
Erros genéricos não devem ser atribuídos arbitrariamente a campos. Seletores precisam associar a mensagem ao botão visível. Foco vai ao primeiro campo inválido. Alterar um campo deve remover seu erro antigo. Operações pendentes devem manter os dados preenchidos e impedir ações concorrentes no mobile.
