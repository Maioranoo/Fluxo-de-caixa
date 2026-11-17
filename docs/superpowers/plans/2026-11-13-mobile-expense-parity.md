# Paridade premium mobile entre os modos financeiros

**Objetivo:** integrar a direção da prévia ao frontend mobile, inclusive famílias somente com gastos, sem mudar APIs, cálculos, banco, desktop ou impressão.
**Base:** `docs/REDESIGN_MOBILE_PREMIUM.md`, com escopo reduzido ao pedido atual. A prévia anterior não foi integrada ao aplicativo; não existe implementação premium de produção para simplesmente estender.
**Execução:** neste checkout, sem comandos Git de escrita, conforme restrição do usuário. Sem instalar dependências, consultar dados reais ou iniciar o Worker/D1. Revisão final independente somente de leitura.

## Arquivos e tarefas

- [x] Testar decisões de navegação mobile e renderização dos componentes com fixtures sintéticas: quatro posições, lançamento direto sem entradas, menu condicionado e total de gastos sem saldo/receitas.
- [x] Centralizar a navegação mobile em `app/lib/mobile-navigation.ts`; reutilizar componentes existentes e acrescentar contexto de carteira/menu mobile em `app/components/app-shell.tsx`.
- [x] Integrar somente a apresentação e os caminhos mobile no dashboard; manter sidebar/fluxos desktop e requisições atuais.
- [x] Acrescentar estilos em `@media screen and (max-width:800px)` antes da regra final print, cobrindo resumo, campos, cards, categorias, relatório, importação, histórico e admin. Não redefinir tokens de :root.
- [x] Melhorar foco dos editores apenas na viewport mobile e leitura completa da prévia mobile, sem refazer lógica financeira.
- [x] Executar testes Node relevantes, lint e build local quando disponível, sem iniciar aplicação/banco. Revisar desktop/print por escopo e registrar limites da validação visual.

## Proteções e revisão

- Não unificar critério de cartão, mudar defaults financeiros ou tratar hipóteses de concorrência/backend neste trabalho.
- Desktop deve continuar com marcação/estilos existentes; conteúdo acrescentado é mobile-only e fica oculto também no print.
- Família sem receitas: total de gastos real, categorias de saída, Novo gasto direto; menu sem entradas. Admin mantém configurações das famílias, incluindo allowIncome, porque essa é uma função administrativa existente.
- Validar ambos os modos, vazio, números longos, 320–430px, ações de menu, família/admin e descarte de estado incompatível ao mudar modo.

## Resultado e validação

- `npm test`: build de produção local e 115 testes aprovados, zero falhas.
- `npm run lint`: aprovado após ajustar atualização de ref ao ciclo de efeito React.
- Chrome headless com os componentes reais compilados em fixture: 12 combinações de largura (320, 360, 390, 430, 801 e 1280) e allowIncome, sem overflow horizontal ou exceções JS.
- Verificados também: menu sem admin para membro comum; receitas omitidas em modo false; lançamento direto; estados vazios nos dois modos; foco contido nos editores e Escape; categorias/relatório/admin e prévia CSV em 320/430px; pagamento/pessoa na prévia; troca de Nova entrada para família sem receitas retornando ao Resumo.
- Quatro capturas desktop comparadas byte a byte com os componentes/CSS originais de HEAD, em 801/1280px e nos dois modos: idênticas no Resumo. Isso não equivale a testar todas as telas desktop.
- Media print verificada quanto à ocultação do rodapé e contexto mobile. CSS novo é restrito a screen <=800px; :root e globals.css não foram alterados.
- Revisão independente identificou retorno de tela incompatível na troca mobile de carteira; corrigido e validado na fixture. Nenhum outro achado concreto relatado.
- Fixtures, script, resultado JSON e capturas estão em `outputs/mobile-parity/`, ignorado pelo Git. O servidor temporário foi encerrado ao terminar. Fetch da fixture só retorna registros sintéticos; não iniciou Worker, não abriu D1 nem consultou produção.

## Arquivos da implementação

- `app/mobile-premium.css`: apresentação compartilhada, exclusivamente mobile; oculta novas áreas fora de screen mobile.
- `app/layout.tsx`: carrega o CSS novo, sem mudar markup desktop.
- `app/lib/mobile-navigation.ts`: quatro posições e decisões puras de navegação.
- `app/components/app-shell.tsx`: contexto mobile, menu com permissões e semântica da ação Lançar.
- `app/components/finance-dashboard.tsx`: integração dos caminhos mobile e Novo gasto rápido; sidebar mantém seu mapeamento original.
- `app/components/ui.tsx`: contenção/restauração de foco dos editores antigos apenas na viewport mobile.
- `app/components/imports/preview-cards.tsx`: pagamento/pessoa nos cards mobile, respeitando modo minimal.
- `app/components/imports/import-workspace.tsx`: fornece o resolvedor existente de nome de pagamento à prévia.
- `tests/mobile-presentation.test.mjs`: testes executáveis de navegação, permissões e HTML renderizado do resumo/menu.
- `tests/rendered-html.test.mjs`: atualiza o contrato antigo de cinco posições para a arquitetura de quatro posições.
- Este plano registra decisões, resultados e limites; documentos anteriores do usuário não foram alterados.

## Conferência manual restante

Safari/iPhone e Android reais (teclado, safe-area, leitor de tela, zoom de texto); impressão PDF com várias páginas; testes completos de criação/edição/exclusão contra backend isolado. As escritas foram deliberadamente recusadas pela fixture: a validação de browser não prova um roundtrip financeiro completo. Importação PDF/XLSX e parcelamento continuam cobertos pelos testes existentes e código de domínio intocado, sem novo teste E2E de gravação nesta etapa.

APIs, schema, migrações, regras financeiras, autenticação e dados reais não foram modificados. Não houve deploy, add, commit ou push.
