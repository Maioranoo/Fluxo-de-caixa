# Etapa 1 — Resumo mobile

Escopo: somente a apresentação do Resumo até 800 px, mantendo a paleta atual e os dados já disponíveis. Nenhuma alteração de domínio, API, navegação inferior, desktop ou impressão.

1. Capturar baseline local do Resumo desktop e de uma tela mobile fora do escopo. Criar testes para ordenação das movimentações, isolamento do modo somente despesas, estados vazios e carregamento.
2. Adicionar componente mobile próprio com card principal, indicadores expansíveis (três recentes), barras de categoria, atalhos e todos os totais existentes. Reutilizar as ações atuais de edição e navegação.
3. Adicionar CSS exclusivamente mobile e fonte Inter auto-hospedada sob nome próprio, sem mudar a fonte do desktop. Manter a apresentação desktop existente.
4. Executar testes/lint/build e verificar no ambiente D1 fictício: duas famílias, expansão/recolhimento, troca de período/família, vazio/carregamento, telas estreitas e equivalência visual desktop.
5. Entregar previews e limitações; não fazer commit, push ou deploy.
