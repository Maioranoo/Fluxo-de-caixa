# Fase 1.4 — Ícones de categorias nos seletores mobile

Escopo: opcionais visuais no FinancialSelect de categorias, consumidos pelos quatro formulários financeiros e pelos seletores da conferência de importações; decorar também as opções de categoria do FilterChoices mobile do Extrato. Preservar nomes, valores de opções, validações e handlers; desktop continua com select nativo. Sem commit/publicação.

1. Testar resolução por ID/tipo, nomes iguais, categorias antigas, chave de opção inválida e catálogo de outra família. Testar HTML desktop nativo idêntico, sem vazamento das propriedades visuais.
2. Adicionar uma configuração opcional de catálogo/tipo ao FinancialSelect. Usar CategoryIcon em cada opção numérica e no acionador selecionado. Opções especiais (selecionar/manter/sem categoria) preservam a apresentação textual atual.
3. Conectar os seletores de criação/edição de despesa e receita e os seletores de categoria da edição/aplicação em lote de importações. Manter as prévias existentes por ID/tipo. No FilterChoices do Extrato, passar o metadado da própria categoria da opção, conferindo seu ID e preservando rádios, nomes, tipos e callbacks.
4. Adicionar CSS exclusivamente mobile para tamanho dos ícones, alinhamento, contraste e estado selecionado, sem mudar seletores de integrantes, pagamentos ou famílias.
5. Validar Aurora/Ipê no D1 fictício: seleção e troca de família/tipo, padrões e personalizações, prévia/edit/importação em lote, teclado, foco, tamanhos de tela. Não salvar lançamentos para validar a apresentação; usar dados sintéticos somente.
6. Executar build, suíte, lint, TypeScript, revisão independente e comparação desktop. Conferir que banco/APIs/regras e demais telas não mudaram.

## Validação executada

- Build e lint passaram; 188 testes passaram. TypeScript mantém os oito erros preexistentes, fora dos arquivos alterados.
- Aurora: seletores de criação e edição de despesas e receitas; Ipê: criação/edição de despesas sem opção de receita. Os ícones e cores de cada opção e da seleção correspondem ao catálogo por ID/tipo, com fallback para categorias antigas.
- Importações: categorias da aplicação em lote, edição, prévia ao vivo e cartões conferidos com CSV sintético. Somente o endpoint de prévia foi utilizado; nenhum lote ou lançamento foi confirmado.
- Extrato: seletor de categoria do painel de filtros inclui os ícones e preserva rádios, opções especiais, tipos e callbacks. Aurora contempla ambos os tipos; Ipê limita às despesas.
- Nomes iguais com IDs diferentes e tipos distintos, ausência do ID no catálogo da família, chaves inválidas e HTML desktop idêntico cobertos por testes renderizados.
- Teclado Enter/Home/End/Escape, restauração de foco, alvos de toque de pelo menos 48 px, herança da cor do SVG selecionado e viewports de 320 a 800 px verificados.
- Desktop: comparação com captura anterior resultou em zero diferença de pixels; seletores nativos preservados. Estado, handlers e validações do dashboard e importações foram comparados ao HEAD e permaneceram iguais.
- Navegador sem erros, sem requisições externas e sem operações de gravação. Dados retornados para Aurora/Ipê iguais aos anteriores. Revisão independente sem achados.
- Scripts, arquivos sintéticos e capturas ficam em outputs ignorado pelo Git. Nenhuma mudança em APIs/schema/autenticação/regras financeiras. Sem commit, push, merge ou deploy.

Limitação: validação em Chromium com viewports simulados; revisão em aparelho real continua recomendada. As opções especiais Selecionar/Manter atual/Sem categoria mantêm sua apresentação textual, enquanto categorias cadastradas recebem a personalização ou o padrão existente.
