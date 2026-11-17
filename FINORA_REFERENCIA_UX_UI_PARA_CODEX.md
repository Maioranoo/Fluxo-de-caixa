# FINORA — Referência de UX/UI para o Codex

> **Para quem é este documento:** um agente de IA (Codex) que vai trabalhar em **outro** sistema financeiro pessoal, **web**, já em produção, com arquitetura, banco de dados e deploy próprios. O agente **não tem acesso** ao código do FINORA. Tudo o que ele precisa saber sobre o FINORA está aqui.
>
> **O que este documento é:** uma especificação de referência — design system, telas, componentes, fluxos, regras que afetam a experiência, padrões de segurança/privacidade na interface e uma análise crítica — extraída do código real do FINORA.
>
> **O que este documento NÃO é:** uma ordem para copiar o FINORA. O FINORA é um app **mobile-first em React Native/Expo com Firebase**. Nada aqui implica que o projeto de destino use (ou deva usar) React Native, Expo, Firebase, Firestore ou qualquer tecnologia citada. As **regras financeiras** do FINORA estão documentadas para dar contexto às decisões de interface — **não devem ser transportadas automaticamente** para o outro sistema, que tem as próprias regras de negócio.
>
> **Fonte de verdade:** o código atual do FINORA (`Projeto/finora/src/`). Onde as especificações antigas divergem do código, este documento segue o código e aponta a divergência.

---

## Sumário

1. [Resumo executivo](#1-resumo-executivo)
2. [Visão geral do FINORA](#2-visão-geral-do-finora)
3. [Design system detalhado](#3-design-system-detalhado)
4. [Inventário de telas](#4-inventário-de-telas)
5. [Biblioteca de componentes](#5-biblioteca-de-componentes)
6. [Fluxos de UX](#6-fluxos-de-ux)
7. [Regras financeiras relevantes para a interface](#7-regras-financeiras-relevantes-para-a-interface)
8. [Padrões de responsividade](#8-padrões-de-responsividade)
9. [Segurança, privacidade e acessibilidade](#9-segurança-privacidade-e-acessibilidade)
10. [Decisões técnicas](#10-decisões-técnicas)
11. [Análise crítica](#11-análise-crítica)
12. [Recomendações de adaptação para sistemas web](#12-recomendações-de-adaptação-para-sistemas-web)
13. [Glossário de termos e componentes](#13-glossário-de-termos-e-componentes)
14. [Checklist para o Codex avaliar o projeto de destino](#14-checklist-para-o-codex-avaliar-o-projeto-de-destino)
- [Apêndice A — Fontes consultadas](#apêndice-a--fontes-consultadas)
- [Apêndice B — Catálogo de mensagens da interface](#apêndice-b--catálogo-de-mensagens-da-interface)

### Convenções usadas neste documento

| Marca | Significado |
|---|---|
| **[IMPLEMENTADO]** | Existe no código atual e foi verificado lendo o código. |
| **[PLANEJADO, NÃO IMPLEMENTADO]** | Aparece em especificações/README como "depois" ou "fora do escopo". Não existe no app. |
| **[MOBILE]** | Comportamento específico do ambiente mobile (iPhone/Expo Go) — não existe ou não se aplica à web. |
| **[ADAPTÁVEL À WEB]** | Padrão de UX/UI que pode ser levado para um sistema web, com ou sem ajustes. |
| **[REGRA DE NEGÓCIO]** | Regra financeira obrigatória **do FINORA** (não do projeto de destino). |
| **[DECISÃO VISUAL]** | Escolha de apresentação, que pode mudar sem alterar o significado financeiro. |

Referências a arquivos usam caminhos relativos a `Projeto/finora/` (ex.: `src/tema/tema.js`). Elas servem para rastreabilidade; o Codex não precisa abri-las.

---

## 1. Resumo executivo

O FINORA é um app de finanças pessoais (receitas, despesas, transferências, contas, categorias, contas a pagar/receber, limites de gasto, relatórios, leitura de comprovante por OCR, PIN de bloqueio e modo de privacidade). Foi construído com foco em **confiança**: nenhum número é mostrado se não puder ser calculado corretamente, nada é salvo sem confirmação explícita quando há dúvida, e o usuário sempre tem uma saída.

**O que vale a pena levar como referência para um produto web:**

1. **Design system pequeno e disciplinado** — um único arquivo de tokens (cores, espaçamentos, raios, alturas, tipografia), cores com versões separadas para *fundo/ícone* e para *texto* (contraste ≥ 4,5:1), sem sombras e sem bordas. Ver seção 3.
2. **Hierarquia financeira clara** — um "card escuro" de destaque por tela (Saldo atual, Saldo consolidado, Total pendente, Orçamento do mês), cards brancos para o resto, valores grandes em negrito, rótulos pequenos em maiúsculas.
3. **Cor nunca é o único sinal** — despesas têm sinal "−" tipográfico, receitas "+", estados têm selo em texto ("Planejada", "Atrasada", "Cancelada", "Excedido em R$ X").
4. **Estados honestos** — carregando nunca vira "R$ 0,00"; erro de leitura nunca vira "Nenhuma transação"; dado corrompido bloqueia o cálculo e mostra aviso em vez de um saldo errado.
5. **Fricção onde importa** — confirmação antes de cancelar/excluir/arquivar; aviso não bloqueante de duplicata e de saldo negativo; "Aumentar total e registrar" explícito ao pagar acima do pendente; exclusão bloqueada quando há histórico, com oferta de arquivar.
6. **Filtros com prévia do resultado** — o botão do painel de filtros diz "Ver 12 resultados" antes de aplicar; filtros ativos viram chips removíveis; estado vazio sugere o próximo passo ("Procurar em todos os meses").
7. **Drill-down** — tocar numa categoria do relatório abre o extrato já filtrado com exatamente as transações que formam aquele valor.
8. **Privacidade de valores** — um único estado global "oculto" que troca todo valor por `R$ •••••` e o texto do leitor de tela por "valor oculto", mantendo sinais e percentuais.
9. **OCR com revisão obrigatória** — o que a leitura não identificou fica vazio e destacado ("Não identificado — preencha"); nada é inventado; nada é salvo sem "Confirmar e salvar".

**O que NÃO deve ser copiado diretamente para a web:** a coluna de 480 px centralizada no desktop, a navegação por 5 abas inferiores em telas largas, as folhas inferiores (bottom sheets) como seletor em desktop, o seletor de data só por setas (dia a dia), os avisos de sucesso em janela modal bloqueante (`window.alert`), e os recursos de hardware (chacoalhar, vibração, desbloqueio pelo aparelho). Ver seções 11 e 12.

---

## 2. Visão geral do FINORA

### 2.1 Contexto

- Projeto acadêmico individual (disciplina de Desenvolvimento de Aplicativos Móveis), apresentado em novembro de 2026.
- Roda em **dois ambientes com os mesmos dados**: iPhone (Expo Go) e navegador do PC (`react-native-web`). A web é a **mesma interface mobile**, centralizada com largura máxima de 480 px.
- Idioma da interface: **português do Brasil**. Moeda: **BRL**. Datas exibidas por extenso ("12 de novembro de 2026").
- Referência visual original: um protótipo no Figma (11 artes). O código corrigiu vários defeitos do protótipo (sobreposição de título, contraste, gráfico vazando do card) — essas correções estão registradas nos comentários do código e citadas neste documento.

### 2.2 Escopo funcional **[IMPLEMENTADO]**

| Área | O que faz |
|---|---|
| Autenticação | Cadastro e login por **nome de usuário + senha** (sem e-mail visível). Sessão persistida. Sair com confirmação. |
| Preparação da conta | No primeiro login cria automaticamente: conta "Carteira", 12 categorias padrão (8 de despesa, 4 de receita) e 6 métodos de pagamento. |
| Início (dashboard) | Saldo atual consolidado + variação vs. mês anterior; cards Receitas/Despesas do mês com "Mostrar todas" (3 recentes); atalho de contas a pagar (atrasadas/próximas); "Onde você gastou" (top 3 categorias). |
| Transações | Receita, despesa (efetiva ou planejada), transferência; editar, efetivar planejada (com revisão de data/valor/conta), cancelar, excluir. |
| Extrato | Busca por texto, chips de tipo, navegação por mês ou "Todos os meses", painel de filtros (situação, conta, categoria, método), chips de filtros ativos removíveis. |
| Contas | Saldo por conta, saldo consolidado, arquivar/reativar, exclusão lógica, cor da conta, saldo inicial positivo/negativo. |
| Categorias e métodos | CRUD com cor e ícone (categorias), arquivar/reativar, categoria de reserva "Outros" protegida. |
| Contas a pagar/receber | Compromissos com vencimento, pagamentos/recebimentos parciais em contas diferentes, pendente/atraso calculados, cancelar restante. |
| Metas e limites | Orçamento geral mensal e limite por categoria; alertas em 80%, 90% e 100% (uma vez por mês). |
| Relatórios | Este mês / 3 meses / Ano; barras receitas × despesas; comparação com período anterior; rosca por categoria com drill-down. |
| Ler comprovante | Foto (câmera/galeria; na web só arquivo) → OCR → tela de revisão editável. |
| Segurança | PIN de 4–6 dígitos, tempo de bloqueio (imediato/1/5/15 min), desbloqueio pelo código do aparelho (iPhone), tentativas limitadas, recuperação pela senha. |
| Privacidade | Ícone de olho (e chacoalhar, no celular) esconde todos os valores. |
| Dados de exemplo | Carregar/apagar ~3 meses de dados fictícios marcados como exemplo. |

### 2.3 Fora do escopo **[PLANEJADO, NÃO IMPLEMENTADO]**

Listado nas especificações como "depois" ou "fora do escopo". **Nada disso existe no FINORA** — não procure padrões de UX para estes itens aqui:

- Lançamentos recorrentes; projeções de 7/30/90 dias; período personalizado nos relatórios.
- Ajustes manuais de saldo (checkpoints).
- Subcategorias; filtros salvos; ordenação por frequência de uso; filtro por múltiplos métodos.
- Metas de economia (a aba "Metas" trata só de **limites de gasto**; o botão "+ Criar meta" do protótipo virou "Novo limite").
- Notificações locais e central de notificações (o toggle "Notificações" do protótipo foi **removido** para não exibir função falsa).
- Exportação PDF/CSV.
- Estornos, descontos na liquidação, agendamento de pagamentos, arquivamento automático de compromissos, linha do tempo de compromissos.
- Backup criptografado/restauração.
- Fatura, limite e parcelas de cartão de crédito (crédito é só um **método informativo**).
- Face ID real (no Expo Go o desbloqueio usa o **código** do iPhone).
- Recuperação de senha pelo app (não há e-mail; ver 9.1).
- Modo escuro (não existe tema escuro).
- Modo offline (o app exige internet; mostra mensagens de "sem conexão").

### 2.4 Mapa de navegação **[IMPLEMENTADO]**

```text
Raiz (decide pelo estado da sessão — nenhuma tela "navega para o dashboard" após login)
├── Carregando sessão ............ indicador centralizado
├── Sem login
│   ├── Login
│   └── Cadastro
├── Logado, conta sendo preparada → PreparandoConta (carregando ou erro com "Tentar de novo"/"Sair")
├── Logado, bloqueio indefinido  → VerificandoAcesso (tela neutra, sem dados)
├── Logado, bloqueado            → TelaBloqueio (PIN / senha / novo PIN)
└── Logado e livre → 5 abas inferiores, cada uma com pilha própria
    ├── Início ....... Dashboard → Compromissos → FormCompromisso / DetalheCompromisso → Liquidar
    │                  Dashboard → Relatórios
    ├── Extrato ...... Extrato → DetalheTransacao → FormTransacao (editar) | EfetivarTransacao | Transferencia (editar)
    ├── Adicionar .... FormTransacao (nova) → Transferencia | Scanner → RevisarLeitura
    ├── Metas ........ Orcamentos → FormOrcamento
    └── Ajustes ...... Configuracoes → Seguranca | Contas → FormConta | CategoriasMetodos → FormCategoria
                       Configuracoes → (atalho) Início › Compromissos
```

Notas:
- Cada aba é uma **pilha independente**: abrir um detalhe dentro do Extrato e voltar mantém o usuário no Extrato (`src/navegacao/Abas.js`).
- O cabeçalho nativo da navegação fica **escondido**; o topo de cada tela é desenhado pelo componente `Tela` (marca "FINORA" ou "‹ Voltar", título, subtítulo).
- Atalhos cruzam abas: "Contas a pagar" existe no Início e em Ajustes; "Transferir entre contas" existe em Adicionar e em Contas; "Adicionar transação" nos estados vazios leva à aba Adicionar.
- Na web, o título da aba do navegador é `"<Título da tela> • FINORA"`; telas fora da navegação definem `document.title` manualmente ("FINORA bloqueado", "Preparando sua conta • FINORA").

---

## 3. Design system detalhado

**Fonte:** `src/tema/tema.js` (tokens), `src/componentes/*` (aplicação). Regra do projeto escrita no próprio arquivo: *"Nenhum componente deve usar cor, tamanho ou espaçamento 'solto': tudo sai daqui."* Na prática há alguns valores literais nas telas (listados em 3.6).

### 3.1 Identidade visual — o que torna a interface consistente

| Característica | Como aparece | Por que funciona |
|---|---|---|
| Fundo cinza-azulado muito claro + cards brancos | `#F6F8FB` atrás, `#FFFFFF` nos cards/campos | Separação de superfícies **sem bordas e sem sombras** — visual limpo e plano. |
| Um "card escuro" de destaque por tela | `#102D42`, raio 22, texto branco, rótulo `#ADC7D1` | Ancora o número mais importante da tela (saldo, total pendente, orçamento). O olho vai direto a ele. |
| Verde-água como marca e "positivo" | `#00B79C` (fundos/ícones/barras), `#007A6B` (texto) | Marca, receitas, links, toggle ligado e progresso compartilham a mesma família — coerência sem excesso de cores. |
| Coral/vermelho só para "negativo/perigo" | `#EF6674` (ícones/barras), `#C93A4D` (texto) | Despesas, erros, botão "perigo", limite excedido. |
| Laranja-terroso só para "vencimento/atraso" | `#FFF2E7` fundo, `#9A5F26` texto | Terceira semântica (tempo), distinta de erro. |
| Títulos grandes + subtítulo descritivo | 27/33 negrito + 13 cinza | Cada tela diz o que é e para que serve ("Transações — Acompanhe cada entrada e saída"). |
| Rótulos de campo em MAIÚSCULAS pequenas | 12 px, cinza, `letterSpacing 0.4` | Formulários escaneáveis; o rótulo nunca some (não é placeholder). |
| Pílulas | Chips de 34 px com raio 999; selos pequenos com raio 999 | Filtros e estados reconhecíveis à primeira vista. |
| Uma família tipográfica, dois pesos | Inter Regular 400 + Inter Bold 700 | Hierarquia por tamanho/peso, sem variedade de fontes. |
| Ícones de linha (outline) | MaterialCommunityIcons; ativo da aba usa versão preenchida | Leveza visual; preenchido sinaliza "selecionado". |

### 3.2 Paleta de cores completa

#### Base

| Token | Hex | Uso |
|---|---|---|
| `fundo` | `#F6F8FB` | Fundo de todas as telas; fundo de folhas inferiores (modais); fundo de selos neutros; fundo do ícone de transferência. |
| `superficie` | `#FFFFFF` | Cards, campos, chip inativo, barra de abas, opções de listas, teclas do PIN. |
| `primaria` | `#00B79C` | Marca, ícone da aba ativa, toggle ligado, barras de progresso normais, barra de receitas no gráfico, check do item selecionado, indicadores de carregamento. **Não usar em texto pequeno** (2,5:1 no branco). |
| `escuro` | `#102D42` | Card de destaque, botão primário, chip ativo, rótulo da aba ativa, tecla "OK" do PIN, barra de despesas no gráfico, faixa do modo demonstração. |
| `texto` | `#152538` | Títulos, valores, corpo. |
| `textoSuave` | `#647386` | Subtítulos, rótulos, texto pequeno, abas inativas, ícones secundários (4,8:1 no branco). O protótipo usava `#788697` (3,7:1); foi escurecido no código. |
| `textoPlaceholder` | `#A3AEBB` | Texto de exemplo nos campos (≈2,25:1 — abaixo de 4,5:1, aceito porque o rótulo visível fica acima). |
| `textoSobreEscuro` | `#FFFFFF` | Texto sobre `escuro` e sobre botões primário/perigo. |

#### Semânticas

| Token | Hex | Uso | Contraste registrado no código |
|---|---|---|---|
| `receita` | `#00B79C` | Ícone de receita | — |
| `receitaFundo` | `#E7F8F3` | Quadrado do ícone de receita, faixa de sucesso, avatar | — |
| `receitaTexto` | `#007A6B` | Valores de receita, links, marca "FINORA", "Voltar", **borda de foco** | 5,3:1 no branco; 4,9:1 no fundo |
| `despesa` | `#EF6674` | Ícone de despesa, **borda de erro** de campos, barra excedida | 3,1:1 (só ícone/borda) |
| `despesaFundo` | `#FFF0F1` | Quadrado do ícone de despesa, faixa de erro, selo "Saldo negativo" | — |
| `despesaTexto` | `#C93A4D` | Valores de despesa, mensagens de erro, fundo do botão "perigo", situação de alerta de limite | 5,0:1 no branco; 4,7:1 no fundo |
| `vencimentoFundo` | `#FFF2E7` | Selo de data de vencimento atrasado; selo "Atrasada"; ícone do atalho em alerta | — |
| `vencimentoTexto` | `#9A5F26` | Texto sobre `vencimentoFundo` | 4,7:1 |
| `infoFundo` | `#E8EFF4` | Faixa de aviso informativo (texto `escuro` por cima, 12:1); ícone de transferência no detalhe | — |

#### Sobre o card escuro

| Token | Hex | Uso |
|---|---|---|
| `rotuloSobreEscuro` | `#ADC7D1` | Rótulos ("SALDO ATUAL") e textos secundários dentro do card escuro; variação negativa/neutra. |
| `variacaoPositiva` | `#71E6CC` | Variação positiva do saldo; link "Definir orçamento do mês" dentro do card escuro. |
| `trilhoSobreEscuro` | `#456070` | Trilho da barra de progresso dentro do card escuro. |

#### Progresso e gráficos

| Token | Hex | Uso |
|---|---|---|
| `trilho` | `#E2EBED` | Trilho de barras de progresso; toggle desligado; linha de base do gráfico de barras; anel de fundo da rosca; borda superior da barra de abas. |
| `barraSecundaria` | `#6A9DC1` | Barras de "Onde você gastou" que não são a maior. |
| `grafico` | `#102D42`, `#00B79C`, `#83AECB`, `#6A9DC1`, `#8BD8CA` | Paleta do protótipo. |
| `graficoCategorias` | `#102D42`, `#00B79C`, `#83AECB`, `#6A9DC1`, `#8BD8CA`, `#EF6674`, `#9A5F26` | Paleta da rosca de categorias (7 cores, cor fixa por categoria). |
| `graficoOutras` | `#C3CCD5` | Fatia "Outras" da rosca; cor padrão de categoria sem cor. |
| `previaScanner` | `#E8EFF4` | Área de prévia da foto do comprovante. |

#### Paletas de escolha do usuário

- **Cor da conta** (5 opções): `#00B79C` Verde-água, `#102D42` Azul-marinho, `#6A9DC1` Azul, `#83AECB` Azul-claro, `#8BD8CA` Verde-claro. (`src/regras/contas.js`)
- **Cor da categoria** (8 opções): as 5 acima + `#EF6674` Coral, `#9A5F26` Marrom, `#C3CCD5` Cinza. O ícone sobre a cor é `#102D42` nas cores claras (`#8BD8CA`, `#C3CCD5`, `#83AECB`) e `#FFFFFF` nas demais (`corDoIcone`, `src/regras/cadastros.js`).

#### Outras cores literais

| Valor | Onde |
|---|---|
| `rgba(16, 45, 66, 0.45)` | Véu (overlay) atrás das folhas inferiores (Seletor, Filtros) — é o `escuro` a 45%. |

**Padrão a reutilizar [ADAPTÁVEL À WEB]:** para cada cor semântica, mantenha **dois tokens** — um "de marca" para fundos/ícones/barras e um "de texto", mais escuro, que passa 4,5:1. O FINORA chegou a isso depois de medir que as cores do protótipo falhavam em texto pequeno.

### 3.3 Tipografia

Família **Inter**, só dois pesos: `Inter_400Regular` e `Inter_700Bold` (carregadas antes de renderizar o app; até lá aparece um indicador de carregamento).

| Token | Peso | Tamanho / altura de linha | Cor padrão | Uso |
|---|---|---|---|---|
| `marca` | Bold | 13, `letterSpacing 0.5` | `receitaTexto` | "FINORA" no topo; "Voltar". |
| `titulo` | Bold | 27 / 33 | `texto` | Título de cada tela. |
| `subtitulo` | Regular | 13 / 18 | `textoSuave` | Subtítulo da tela; mensagem de estado vazio. |
| `secao` | Bold | 18 / 24 | `texto` | Cabeçalhos de seção ("Onde você gastou", "Categorias", "Arquivadas"). Grupos de mês no extrato usam 17. |
| `rotulo` | Regular | 12, `letterSpacing 0.4` | `textoSuave` | Rótulos de campo (sempre em maiúsculas), rótulos de cards. Dentro do card escuro: Bold + `rotuloSobreEscuro`. |
| `corpo` | Regular | 14 | `texto` | Texto corrido, valor de campos. |
| `corpoNegrito` | Bold | 14 | `texto` | Descrição de transação, nomes em listas. Variações: 15 (linhas de configuração, nome do mês no extrato), 16 (descrição no detalhe), 17 (nome no card de perfil), 20 (estado "Ativada/Desativada"). |
| `pequeno` | Regular | 12 | `textoSuave` | Detalhes, notas explicativas, legendas. Selos usam 10 (lista) ou 12 (contas a pagar). |
| `link` | Bold | 12 | `receitaTexto` | Links de texto ("Ver relatório →", "Voltar para hoje"). "Mostrar todas" usa 11. |
| `botao` | Bold | 14 | conforme variante | Texto de botões. |
| `chip` | Regular | 12 | `texto` / branco se ativo | Texto de chips. |
| `valorGrande` | Bold | 34 | branco | Saldo atual no card escuro. |
| `valorMedio` | Bold | 21 | conforme contexto | Valores dos cards de receitas/despesas, saldo consolidado, total pendente. |

Outros tamanhos literais: valor no detalhe da transação 26 Bold; valor do orçamento geral 23 Bold; dígitos do teclado de PIN 24 Bold; iniciais do avatar 19 Bold; rótulos da barra de abas 11 Regular; faixa do modo demonstração 11 Bold.

**Ajuste automático de tamanho de valores [ADAPTÁVEL À WEB]** (`src/componentes/apresentacao.js`):
- `tamanhoFonteValor(texto, base, larguraDisponível)`: estima ~0,62 × tamanho da fonte por caractere (Inter Bold) e reduz a fonte até o valor caber **numa linha**, com mínimo de **14 px**. Funciona igual no iPhone e na web.
- `tamanhoFonteComum(textos, ...)`: valores mostrados lado a lado (Receitas e Despesas) usam **o mesmo tamanho** — o menor que serve para todos — para o par não parecer desalinhado.
- `cabeNaFonteMinima(...)`: se nem com 14 px o valor cabe no meio-card, a tela **empilha** os dois cards (largura total) em vez de cortar o número.
- Centro da rosca: mesmo cálculo, base 15, mínimo 9.

Regra que o FINORA segue: **um valor em dinheiro nunca é cortado nem recebe reticências**.

### 3.4 Espaçamento

Escala em múltiplos de 4:

| Token | px | Uso típico |
|---|---|---|
| `xxs` | 4 | Ícone + texto de erro; gap entre selos. |
| `xs` | 8 | Gap rótulo → campo; gap entre chips; gap interno de cards. |
| `sm` | 12 | Gap entre os dois cards lado a lado; padding vertical de linhas de lista. |
| `md` | 16 | **Gap vertical padrão entre blocos de uma tela**; padding dos cards claros. |
| `lg` | 24 | **Margem lateral das telas**; padding das folhas inferiores. |
| `xl` | 32 | Padding inferior do conteúdo das telas. |

Layout de toda tela (`Tela.js`): `paddingHorizontal 24`, `paddingTop 16`, `paddingBottom 32`, `gap 16` entre filhos, largura máxima 480 centralizada.

Valores literais recorrentes fora da escala: 13 (padding horizontal do chip e do item de transação), 14 (padding horizontal do campo, para o texto ficar a 15 px da borda com a borda de 1,5), 18 (padding das linhas de configuração), 19 (padding do card de orçamento), 21 (padding do card escuro de saldo), 2 (gaps internos mínimos).

### 3.5 Raios de borda

| Token | px | Uso |
|---|---|---|
| `barra` | 5 | Barra de progresso (o raio real é metade da espessura); topo das barras do gráfico. |
| `campo` | 12 | Campos, seletores, faixas de aviso, opções em listas, título do painel expandido, alvo da grade de ícones. |
| `selo` | 12 | Quadrados de ícone (42/40/52 px), selo de data de vencimento. |
| `botao` | 13 | Botões; teclas do PIN. |
| `painel` | 15 | Definido, **sem uso identificado** nas telas. |
| `card` | 18 | Cards claros, linhas de lista (itens de transação, contas, categorias), área da prévia do scanner. |
| `cardOrcamento` | 20 | Card escuro "ORÇAMENTO DO MÊS". |
| `cardEscuro` | 22 | Card escuro de saldo/consolidado/pendente; cantos superiores das folhas inferiores. |
| `pilula` | 999 | Chips e selos. |

### 3.6 Alturas e dimensões de componentes

| Elemento | Dimensão |
|---|---|
| Campo de texto / seletor / campo de data | altura mínima **52** |
| Campo de busca | **50** |
| Botão | altura mínima **49**, largura 100% |
| Botão de texto (link) | altura mínima **44**, largura automática |
| Chip | **34** visuais (área de toque ampliada para 44 por `hitSlop` vertical de 5 — só no toque nativo) |
| Alvo mínimo de toque | **44** (`altura.toque`) |
| Item de transação | altura mínima 69; ícone 42×42 |
| Linhas de lista (contas, categorias, atalho) | altura mínima 64; ícone 40×40 |
| Linha de configuração | altura mínima 79 |
| Card de perfil | altura mínima 97; avatar 60 (círculo) |
| Card de saldo (Início) | altura mínima 164 |
| Cards Receitas/Despesas | altura mínima 128 cada |
| Card "ORÇAMENTO DO MÊS" | altura mínima 139 |
| Card de limite por categoria | altura mínima 83 |
| Toggle | trilho 38×23, bolinha 17, margem 3 |
| Barra de progresso | espessura 10 (Início, orçamento geral) ou 6 (cards de categoria) |
| Gráfico de barras | altura 150; largura de cada barra entre 4 e 18 (calculada pela largura da coluna); 3 px entre o par |
| Rosca | 150×150, anel de 22, 2° de espaço entre fatias, fatia mínima 1° |
| Bolinha de legenda | 12; bolinha de cor da conta 14 |
| Seletor de cor | círculo de 32 (conta) ou quadrado de 34 (categoria) dentro de alvo 44 |
| Teclado de PIN | teclas 31% da largura × 60 de altura, 12 entre linhas; pontos de 14 com borda 2 |
| Prévia do scanner | altura 300 |
| Ilustração de estado vazio | 140×140 |
| Logo | 56 (login/bloqueio), 64 (capa de privacidade) |
| Folha inferior (modal) | largura até 480; altura máxima 70% (Seletor) ou 85% (Filtros) |
| Largura máxima do conteúdo | **480** |

### 3.7 Ícones

- Biblioteca única: **Material Design Icons** (`MaterialCommunityIcons`, via `@expo/vector-icons`).
- Tamanhos: `sm` 16, `md` 20, `lg` 24. Exceções: abas 24, teclas do PIN 26, olho do saldo 22, ícone vazio do scanner 48.
- Abas (ativo / inativo): Início `home` / `home-outline`; Extrato `swap-horizontal`; Adicionar `plus-circle` / `plus-circle-outline`; Metas `target`; Ajustes `cog` / `cog-outline`.
- Semânticos: despesa `arrow-top-right`; receita `arrow-bottom-left`; transferência `swap-horizontal`; erro `alert-circle-outline`; sucesso `check-circle-outline`; info `information-outline`; olho `eye-outline` / `eye-off-outline`; variação `trending-up` / `trending-down` / `minus`; vencimento `calendar-clock`; scanner `line-scan`; editar `pencil-outline`; excluir `trash-can-outline`; cancelar `close-circle-outline`; arquivar `archive-outline` / `archive-arrow-up-outline`; pagar `cash-check`; sair `logout`.
- Ícones que só ilustram (o texto ao lado já diz tudo) são **escondidos do leitor de tela**.

### 3.8 Sombras, elevação, bordas e opacidades

- **Sem sombras e sem elevação** em nenhum card (decisão explícita: *"Sem borda e sem sombra, exatamente como no Figma"*, `Card.js`). Separação por contraste de superfície.
- **Bordas** só em campos: 1,5 px, **sempre presente e transparente** em repouso (o campo não "pula" ao focar); vira `receitaTexto` no foco e `despesa` com erro. A barra de abas tem borda superior `trilho`.
- Capa de privacidade: `zIndex`/`elevation` 1000 (camada acima de tudo).

| Opacidade | Onde |
|---|---|
| 0,8 | Pressionado: botões, chips, itens de lista, seletor, opções |
| 0,85 | Pressionado: cards de orçamento |
| 0,7 | Pressionado: teclas do PIN, setas de mês, linhas do relatório |
| 0,6 | Pressionado: links ("Voltar", "Ver relatório", olho, setas de data); transação **cancelada** (riscada + 0,6) |
| 0,45 | Desabilitado: botão, toggle |
| 0,5 | Desabilitado: chip; pontos opcionais do PIN (5º e 6º, borda tracejada) |
| 0,4 | Teclado de PIN desabilitado |
| 0,3 | Fatias da rosca **não destacadas** quando uma categoria está selecionada |

### 3.9 Estados de interação (resumo)

| Estado | Padrão do FINORA |
|---|---|
| Padrão | Conforme variante. |
| Pressionado | **Opacidade reduzida, tamanho igual** (não "pula" o layout). Sem efeito de escala. |
| Foco (campo) | Borda 1,5 em `#007A6B`. Na web, o contorno nativo do navegador é **removido** do `TextInput` e substituído por essa borda. |
| Selecionado | Chip: fundo `escuro` + texto branco. Opção de lista: texto negrito + ícone `check` verde. Aba: ícone preenchido verde + rótulo escuro. |
| Desabilitado | Opacidade 0,45 (botão/toggle) ou 0,5 (chip); anunciado como desabilitado. |
| Carregando (botão) | Texto trocado por indicador giratório na cor do texto; botão fica inativo e anunciado como "ocupado". |
| Erro (campo) | Borda `#EF6674` + linha abaixo com ícone `alert-circle-outline` + texto `#C93A4D` 12 px (**não depende só de cor**). |
| Ajuda (campo) | Texto 12 cinza abaixo; é **substituído** pela mensagem de erro quando houver erro. |
| Vazio (seletor) | Placeholder em `#A3AEBB` + ícone `chevron-down`. |

### 3.10 Movimento e animação

O FINORA usa pouquíssima animação (decisão de simplicidade):

| Onde | Animação |
|---|---|
| Toggle | Bolinha desliza em **150 ms** (`Animated.timing`). Comentário: "mudança instantânea parece 'travada'". |
| Folhas inferiores (Seletor, Filtros) | `animationType="fade"` do Modal. |
| Navegação entre telas da pilha | Transição padrão do Stack Navigator (sem customização). |
| Pressionar | Troca de opacidade instantânea. |
| Dados em tempo real | Valores mudam sem animação quando chegam do servidor. |

Não há skeletons, shimmer, transições de número, nem animação de gráficos. Não há tratamento explícito de `prefers-reduced-motion` (há pouco movimento para reduzir).

### 3.11 Tokens prontos para reutilizar (formato neutro)

```json
{
  "color": {
    "bg": "#F6F8FB", "surface": "#FFFFFF", "brand": "#00B79C", "ink-strong": "#102D42",
    "text": "#152538", "text-muted": "#647386", "text-placeholder": "#A3AEBB", "text-on-dark": "#FFFFFF",
    "income": "#00B79C", "income-bg": "#E7F8F3", "income-text": "#007A6B",
    "expense": "#EF6674", "expense-bg": "#FFF0F1", "expense-text": "#C93A4D",
    "due-bg": "#FFF2E7", "due-text": "#9A5F26", "info-bg": "#E8EFF4",
    "on-dark-label": "#ADC7D1", "on-dark-positive": "#71E6CC", "on-dark-track": "#456070",
    "track": "#E2EBED", "bar-secondary": "#6A9DC1", "chart-other": "#C3CCD5",
    "scrim": "rgba(16,45,66,0.45)"
  },
  "space": { "xxs": 4, "xs": 8, "sm": 12, "md": 16, "lg": 24, "xl": 32 },
  "radius": { "bar": 5, "field": 12, "badge": 12, "button": 13, "card": 18, "card-budget": 20, "card-dark": 22, "pill": 999 },
  "size": { "field": 52, "search": 50, "button": 49, "chip": 34, "touch": 44, "content-max-mobile": 480 },
  "icon": { "sm": 16, "md": 20, "lg": 24 },
  "font": {
    "family": "Inter", "weights": [400, 700],
    "title": [27, 33, 700], "subtitle": [13, 18, 400], "section": [18, 24, 700],
    "label": [12, null, 400, "uppercase", 0.4], "body": [14, null, 400], "body-strong": [14, null, 700],
    "small": [12, null, 400], "link": [12, null, 700], "money-xl": [34, null, 700], "money-md": [21, null, 700]
  },
  "opacity": { "pressed": 0.8, "pressed-link": 0.6, "disabled": 0.45, "cancelled": 0.6, "chart-dim": 0.3 },
  "motion": { "toggle-ms": 150 }
}
```

> Os nomes em inglês acima são uma sugestão neutra para portar; os tokens originais estão em português (`fundo`, `superficie`, `primaria`...). **Não substitua** o design system do projeto de destino por este: use-o como referência de estrutura (dois tons por semântica, escala de 4, poucos raios, sem sombras) e compare com o que já existe.

---

## 4. Inventário de telas

Todas as telas abaixo estão **[IMPLEMENTADO]**. Salvo indicação, cada uma usa a moldura `Tela` (seção 5.1): topo com "FINORA" (telas raiz de aba) ou "‹ Voltar" (telas internas), título 27 px, subtítulo 13 px, conteúdo rolável com gap de 16 px. "Telas pequenas" se refere a larguras de 320–390 px (foram testadas em 320, 375, 390 e 1280 px na web).

**Padrões transversais** (valem para quase todas as telas e não são repetidos em cada item):
- **Carregando:** indicador giratório verde no lugar do conteúdo — nunca valores zerados. Formulários mostram "Carregando suas contas e categorias…" e desabilitam o salvar.
- **Erro de leitura dos dados:** faixa de erro (`Aviso`) com a mensagem do servidor ("Sem conexão com o servidor. Os dados aparecem quando a internet voltar." / "Sem permissão para ler seus dados. Saia e entre de novo.") e **nenhum** estado vazio ou "R$ 0,00" ao lado.
- **Registro sumiu (excluído em outro aparelho):** estado vazio "… não encontrada" + "Ela pode ter sido excluída em outro aparelho." + botão "Voltar".
- **Tempo real:** os dados chegam por escuta contínua; se outro aparelho altera algo, a tela atualiza sozinha.
- **Salvar:** validação por campo ao tocar em salvar (não durante a digitação) → validação de integridade/referências → (se aplicável) aviso de duplicata → gravação com prazo de 15 s → mensagem de sucesso → navegação. Erro de gravação vira faixa de erro acima do botão, sem perder o que foi digitado.
- **Modo demonstração** (só desenvolvimento, sem banco): faixa escura fixa no topo "MODO DEMONSTRAÇÃO · exemplos do Figma, nada é salvo"; salvar mostra "Os dados estão corretos, mas nada foi salvo…".

### 4.1 Login
- **Objetivo:** entrar com nome de usuário e senha. (`src/telas/auth/Login.js`)
- **Estrutura:** "FINORA" → título "Bem-vindo de volta" → subtítulo "Entre para acompanhar suas finanças." → faixa de erro geral (só se houver) → campo NOME DE USUÁRIO (ícone `account-outline`, placeholder no formato "ex.: nome.sobrenome") → campo SENHA (ícone `lock-outline`, mascarado) → botão primário "Entrar" → rodapé centralizado "Ainda não tem conta? **Criar conta**" (link).
- **Validações:** só preenchimento ("Informe seu nome de usuário.", "Informe sua senha."). As regras do formato do nome **não** são explicadas no login (para não ajudar quem tenta adivinhar contas); nome fora das regras recebe a mesma mensagem de senha errada.
- **Erros do servidor:** "Usuário ou senha incorretos." (mesma mensagem para usuário inexistente, senha errada, formato inválido), "Sem conexão com a internet. Verifique e tente de novo.", "Muitas tentativas. Aguarde alguns minutos e tente de novo."
- **Teclado:** "próximo" no usuário leva à senha; "ir" na senha envia. Autocompletar de credenciais habilitado (`username`, `current-password`); sem capitalização/correção automática no usuário.
- **Saída:** em caso de sucesso **não há navegação explícita** — a raiz percebe a sessão e troca para as abas.
- **Carregando:** botão "Entrar" vira indicador e fica inativo.

### 4.2 Cadastro
- **Objetivo:** criar conta. (`src/telas/auth/Cadastro.js`)
- **Estrutura:** título "Criar conta" + subtítulo "Escolha um nome de usuário e uma senha. Seus dados ficam só na sua conta." → faixa de erro geral → NOME DE USUÁRIO (com texto de ajuda permanente: "3 a 20 caracteres: letras sem acento, números, ponto ou sublinhado.") → SENHA ("Mínimo de 6 caracteres") → CONFIRMAR SENHA (ícone `lock-check-outline`) → **aviso informativo**: "Guarde sua senha: como o FINORA não usa e-mail, não há recuperação de senha pelo app." → botão "Criar conta" → rodapé "Já tem conta? **Entrar**".
- **Validações (por campo):** "Informe um nome de usuário." / "Use de 3 a 20 caracteres." / "Comece com uma letra." / "Use só letras sem acento, números, ponto (.) ou sublinhado (_)." / "Não use ponto repetido nem no final." / "Crie uma senha." / "A senha precisa ter pelo menos 6 caracteres." / "Repita a senha." / "As senhas não conferem." Nome é normalizado (trim + minúsculas). Acento é **recusado com mensagem**, nunca convertido em silêncio.
- **Erro do servidor:** "Este nome de usuário já está em uso. Escolha outro."
- **UX notável:** o aviso sobre a ausência de recuperação de senha é mostrado **antes** de o usuário se comprometer.

### 4.3 Preparando a conta
- **Objetivo:** após o login, garantir conta "Carteira", categorias e métodos padrão. (`src/telas/PreparandoConta.js`)
- **Estados:** (a) indicador centralizado + "Preparando sua conta…" (anunciado pelo leitor de tela); (b) erro após 20 s ou falha: título "Quase lá", subtítulo "Não conseguimos terminar de preparar sua conta.", faixa de erro com a causa ("Sem conexão com o servidor. Verifique o Wi-Fi ou o 5G e tente de novo."), botões "Tentar de novo" (primário, ícone `refresh`) e "Sair" (secundário).
- **Regra:** nada fica "pronto pela metade"; as abas só abrem com a preparação concluída.

### 4.4 Verificando acesso (tela neutra)
- **Objetivo:** enquanto o app ainda não sabe se precisa bloquear, mostrar **nada financeiro**. (`src/telas/auth/VerificandoAcesso.js`)
- **Estrutura:** logo + indicador + "Verificando o acesso…". Com erro de perfil: faixa "… Assim que a conexão voltar, o app continua sozinho." + botão "Sair da conta" (o usuário nunca fica preso).

### 4.5 Tela de bloqueio
- **Objetivo:** desbloquear o app com PIN, código do aparelho ou senha. Aparece **no lugar** das abas (as abas são desmontadas). (`src/telas/auth/TelaBloqueio.js`)
- **Etapa PIN (padrão):** área segura + rolagem → logo 56 → título "FINORA bloqueado" → "Digite seu PIN para continuar." → 6 pontos (14 px; os 4 primeiros sólidos de borda, o 5º e 6º tracejados e a 50% = opcionais; preenchidos conforme dígitos) → faixas condicionais (sem conexão, espera, erro) → **teclado numérico próprio** 3×4 (1–9, "apagar" com ícone `backspace-outline`, 0, "OK" escuro com `check`) → [MOBILE] botão secundário "Desbloquear com o código do iPhone" → link "Esqueci o PIN" → link "Sair da conta" (sempre presente).
- **Tentativas:** mensagens progressivas: "PIN incorreto. Mais 4 tentativas antes de esperar 30 s." → no 5º erro "PIN incorreto. Aguarde 30 s. Depois, mais 5 tentativas antes de precisar da senha." + contagem regressiva "Muitas tentativas. Aguarde 27 s." com o teclado desabilitado → do 6º ao 9º "PIN incorreto. Mais N tentativas antes de precisar da senha da conta." → 10º: só "Recuperar com a senha".
- **PIN curto:** "Digite seu PIN de 4 a 6 números." O PIN digitado é limpo a cada tentativa.
- **Sem conexão para registrar o erro:** espera local de 30 s + "Sem conexão para conferir o PIN. Verifique a internet e tente de novo em 30 s."
- **Etapa "Recuperar acesso":** título "Recuperar acesso", "Confirme a senha da sua conta"; texto "Com a senha da sua conta você cria um novo PIN. Seus dados não são alterados."; campo SENHA DA CONTA; "Confirmar senha"; "Voltar ao PIN" (se ainda permitido); "Sair da conta".
- **Etapa "Novo PIN":** aviso info "Não use o PIN do banco ou do cartão. Escolha um PIN só para o FINORA."; NOVO PIN + REPITA O PIN (só dígitos, máx. 6, mascarados); "Salvar novo PIN e entrar"; "Desativar a proteção e entrar" (com confirmação).
- **[MOBILE]** Pedido automático do código do aparelho **uma vez por bloqueio**; cancelar volta ao teclado sem contar erro.
- **Telas pequenas:** área segura + rolagem garantem que "Esqueci o PIN" e "Sair da conta" nunca fiquem fora da tela.
- **Acessibilidade:** pontos anunciados como "N de até 6 números digitados"; teclas com rótulos ("Apagar", "Confirmar PIN"); título com papel de cabeçalho.

### 4.6 Início (Dashboard)
- **Objetivo:** visão do mês em um olhar. (`src/telas/inicio/Dashboard.js`; captura `docs/imagens/01-inicio.png`)
- **Estrutura de cima para baixo:**
  1. "FINORA" → título "Seu dinheiro, sob controle" → subtítulo "Resumo financeiro • Novembro 2026".
  2. **Card escuro SALDO ATUAL** (altura mín. 164): rótulo + botão olho (44×44) à direita; valor 34 px que encolhe para caber; linha de variação com ícone (`trending-up` verde-claro, `trending-down`/`minus` cinza-azulado) e texto "+8,2% em relação ao mês passado" ou "Sem base de comparação com o mês passado".
  3. **Dois cards brancos lado a lado** RECEITAS (valor verde-texto) e DESPESAS (valor vermelho-texto), mesmo tamanho de fonte, cada um com link "Mostrar todas ⌄" / "Esconder todas ⌃". **Só um expande por vez.** Se algum valor não couber nem a 14 px, os cards **empilham**.
  4. **Painel expandido** (quando aberto): faixa-título branca "Receitas recentes"/"Despesas recentes" + até **3** transações efetivas mais recentes do mês (componente de item de transação, não tocável aqui) ou "Nenhuma receita efetiva neste mês."
  5. **Atalho "Contas a pagar"** (card-linha 64 px): ícone `calendar-clock` em quadrado (fundo laranja-claro se houver atraso/vencimento próximo), título, subtítulo "2 atrasadas · 3 próximas" / "1 atrasada" / "3 próximas do vencimento" / "Nenhuma atrasada ou próxima do vencimento" / "Não foi possível carregar", chevron.
  6. Cabeçalho de seção "Onde você gastou" + link "Ver relatório →".
  7. **Top 3 categorias de despesa do mês**: nome à esquerda, valor à direita, barra de 10 px proporcional à **maior** categoria (a maior em verde, as outras em `#6A9DC1`). Cada linha é lida uma vez pelo leitor de tela ("Moradia, R$ 980,00, maior gasto").
  8. Estado vazio (sem despesas): ilustração + "Sem gastos neste mês" + "Quando você registrar despesas efetivas, as categorias em que mais gastou aparecem aqui." + botão "Adicionar transação".
- **Carregando/erro:** o card escuro aparece com indicador ("Calculando saldo") ou "Indisponível"; erro de integridade mostra faixa + botão "Conferir no extrato".
- **Regras associadas:** saldo = contas ativas, efetivas até hoje; receitas/despesas/categorias = efetivas do mês corrente (ver seção 7).

### 4.7 Extrato (Transações)
- **Objetivo:** encontrar e revisar movimentações. (`src/telas/extrato/Extrato.js`, `FiltrosModal.js`; capturas `05-extrato.png`, `04-extrato-oculto.png`)
- **Estrutura:**
  1. Título "Transações", subtítulo "Acompanhe cada entrada e saída".
  2. **Busca** (altura 50, ícone lupa, placeholder "Buscar por descrição ou categoria") — procura sem acento e sem maiúsculas na descrição **ou** no nome da categoria.
  3. **Chips**: "Todas" · "Despesas" · "Receitas" · "Filtros" (ou "Filtros (2)", ativo/escuro quando há filtros). "Todas" inclui transferências.
  4. **Navegação de mês**: botões circulares brancos 44 px "‹" e "›" + "Novembro 2026" + link "Todos os meses" à direita. Em "Todos os meses": "Todos os meses" + link "Ver por mês". Vindo de um relatório de vários meses: "Período: set – nov 2026" + "Ver por mês".
  5. **Chips de filtros ativos** (removíveis): "Nubank  ✕", lidos como "Remover filtro de conta: Nubank".
  6. Faixas de erro (leitura) e de integridade ("Encontramos dados inválidos em N transação(ões). Elas continuam na lista; abra e corrija ou exclua.").
  7. Contador "12 transações" (anunciado ao mudar).
  8. Lista de itens; em "Todos os meses", agrupada com cabeçalho por mês ("Outubro 2026").
- **Item de transação:** ver 5.9. Transferência mostra "Origem → Destino" (ou "Transferência" se a descrição já é o caminho). Tocar abre o Detalhe.
- **Ordenação:** data mais recente primeiro; no mesmo dia, a lançada por último primeiro.
- **Estados vazios contextuais (excelente padrão):**
  - Nenhuma transação na conta: "Nenhuma transação ainda" + "Suas receitas e despesas aparecem aqui, da mais recente para a mais antiga." + "Adicionar transação".
  - Mês com busca/filtro sem resultado: "Nada encontrado em Novembro 2026" + "Pode estar em outro mês. Procure em todos os meses ou ajuste a busca e os filtros." + **"Procurar em todos os meses"**.
  - Sem resultado em todos os meses: "Nada encontrado" + "Limpar busca e filtros".
  - Mês vazio sem filtro: "Nenhuma transação em Novembro 2026" + "Use as setas para ver outros meses ou registre uma movimentação." + "Adicionar transação".
- **Painel "Filtros"** (folha inferior): título + "✕"; grupos de chips de escolha única (papel "radio"): SITUAÇÃO (Todas, Efetivas, Planejadas, Atrasadas, Canceladas), CONTA (só se houver mais de uma; inclui arquivadas/excluídas com histórico, marcadas "(arquivada)"/"(excluída)"), CATEGORIA (filtrada pelo tipo escolhido no chip; nomes repetidos entre tipos ganham "(despesa)"/"(receita)"), MÉTODO. Rodapé fixo com **"Limpar filtros"** (secundário) e **"Ver N resultados"** (primário, com contagem ao vivo do rascunho). As escolhas ficam num **rascunho** até aplicar; fechar descarta.
- **Regra de UX:** trocar o chip Despesas/Receitas remove a categoria do outro tipo do filtro (evita combinação sempre vazia).
- **Abre a partir de outra tela já filtrado** (drill-down dos Relatórios): parâmetros `categoriaId`, `tipo`, `situacao`, `mes` ou `periodo`, e uma `chave` que força reaplicar mesmo se os valores forem iguais.
- **Telas pequenas:** chips quebram linha; em 320 px a descrição do item fica espremida (limitação registrada), mas o valor nunca é cortado.

### 4.8 Nova / Editar transação
- **Objetivo:** registrar receita ou despesa. (`src/telas/transacao/FormTransacao.js`; captura `06-nova-transacao.png`)
- **Estrutura:**
  1. "Nova transação" / "Registre suas movimentações" (ou "Editar transação" / "Altere e salve", com "‹ Voltar").
  2. Par de chips de largura total **Despesa | Receita** (Despesa por padrão). Trocar o tipo **limpa a categoria**.
  3. (Editando um pagamento de conta a pagar) aviso info: "Pagamento de "Aluguel": o tipo não muda e o valor não pode passar do total da conta."
  4. (Nova) dois links com ícone: **"Ler comprovante"** (`line-scan`) e **"Transferir entre contas"** (`swap-horizontal`).
  5. VALOR — campo com prefixo "R$" e máscara (ver 5.4), teclado numérico.
  6. DESCRIÇÃO — placeholder "Ex.: Supermercado", máx. 60.
  7. CATEGORIA — seletor "Selecionar categoria" (só categorias **ativas** do tipo; editando, mantém a já escolhida marcada "(arquivada)").
  8. MÉTODO DE PAGAMENTO — seletor com "Não informar" + métodos ativos. **Pix vem pré-selecionado** na nova.
  9. DATA — campo de data com setas (padrão hoje; ver 5.6).
  10. CONTA — seletor que **só aparece se houver mais de uma conta ativa** (com uma só, a Carteira já vem marcada; "escolher seria uma decisão inútil").
  11. SITUAÇÃO — par de chips "Efetiva | Planejada" (grupo de rádio).
  12. OBSERVAÇÃO (OPCIONAL) — multilinha, 80 px, máx. 200.
  13. Faixa de erro (se houver) → botão "Salvar transação" / "Salvar alterações".
- **Validações:** "Informe um valor maior que zero." · "O valor máximo é R$ 999.999.999,99." · "Informe uma descrição." · "Use no máximo 60 caracteres." · "Escolha uma categoria." · "Escolha uma conta." · "Escolha a data." · "Data inválida." · "Use no máximo 200 caracteres."
- **Após validar:** conferência de referências (conta/categoria/método precisam existir, estar ativos e ser do tipo certo) → **possível duplicata** (diálogo "Possível duplicata — Já existe "Mercado" de R$ 89,90 em 11 de novembro de 2026. Salvar mesmo assim?" com "Cancelar"/"Salvar mesmo assim") → grava → mensagem "Transação salva — Mercado: R$ 89,90." ou, se a conta ficou negativa, "Atenção: Carteira ficou com saldo negativo (-R$ 50,00)."
- **Saída:** nova → formulário volta em branco (com conta padrão e Pix) e o app **navega para o Extrato**; edição → volta ao Detalhe.
- **Teclado:** salvar fecha o teclado antes de mostrar diálogos; arrastar a tela fecha o teclado (o teclado numérico do iPhone não tem "OK").
- **Idempotência:** o id da nova transação é gerado **uma vez por formulário**; tentar de novo após erro de rede grava no mesmo documento (não duplica).

### 4.9 Detalhe da transação
- **Objetivo:** ver tudo e agir. (`src/telas/transacao/DetalheTransacao.js`)
- **Estrutura:** "‹ Voltar" → título "Transação", subtítulo "Despesa"/"Receita"/"Transferência" → **card resumo centralizado**: ícone 52 em quadrado colorido, descrição 16 negrito, valor 26 negrito com sinal ("− R$ 187,90"), selo de situação ("Efetiva", "Planejada • Atrasada", "Cancelada") → **card de linhas rótulo/valor**: Data; (transferência) De / Para; (demais) Categoria, Conta, Método ("Não informado" se vazio); "Pagamento de"/"Recebimento de" (se ligada a um compromisso); Observação → faixa de erro → ações.
- **Ações (ordem e variante):** "Efetivar" (primário, só se planejada) → "Editar" (primário, ou secundário quando há "Efetivar") — abre o formulário certo (transação ou transferência) → "Cancelar transação" (secundário, se não cancelada) → **"Excluir"** (perigo, sempre).
- **Confirmações:** Cancelar: "Ela continua no extrato, riscada, e deixa de contar no saldo e nos totais." Excluir: ""Mercado" será apagada definitivamente."
- **Concorrência:** cancelar/efetivar conferem a situação atual no servidor; se outro aparelho mudou antes: "Esta transação foi alterada em outro aparelho. Confira os dados e tente de novo."
- **Nomes de itens arquivados/excluídos** continuam aparecendo com sufixo "(arquivada)"/"(excluída)"; referências quebradas: "Conta não encontrada", "Categoria não encontrada", "Conta removida".

### 4.10 Efetivar transação planejada
- **Objetivo:** transformar uma planejada em efetiva revisando o que realmente aconteceu. (`src/telas/transacao/EfetivarTransacao.js`)
- **Estrutura:** "Efetivar" / subtítulo = descrição → card informativo "Planejada para 5 de novembro de 2026 • R$ 1.200,00. Confira a data real, o valor e a conta." → DATA REAL (padrão **hoje**, não a data planejada) → VALOR (pré-preenchido) → CONTA (se houver mais de uma) → botão "Confirmar e efetivar".
- **Sucesso:** volta e mostra "Transação efetivada — Aluguel agora conta no saldo." (ou aviso de saldo negativo).
- **Estado vazio:** "Esta transação não está mais planejada" / "Ela pode ter sido alterada ou excluída em outro aparelho."

### 4.11 Transferir / Editar transferência
- **Objetivo:** mover dinheiro entre contas do próprio usuário. (`src/telas/contas/Transferencia.js`)
- **Estrutura:** "Transferir" / "Entre as suas contas" → DE (ORIGEM) (padrão: conta padrão) → PARA (DESTINO) (padrão: outra conta ativa) → VALOR → DATA → DESCRIÇÃO (OPCIONAL) ("Ex.: Reserva de emergência"; vazia vira "Origem → Destino") → nota "A transferência muda o saldo das duas contas, mas não o total: não é receita nem despesa." → botão "Transferir" (ícone `swap-horizontal`).
- **Pré-condição com estado vazio útil:** com menos de 2 contas ativas: "Você precisa de duas contas" / "Para transferir, cadastre outra conta além da Carteira (banco, poupança…)." / botão "Cadastrar conta" (leva a Ajustes › Nova conta).
- **Validações:** "Escolha a conta de origem." · "Escolha a conta de destino." · "Escolha uma conta de destino diferente da origem." + as de valor/data/descrição.
- **Após salvar:** duplicata, aviso de saldo negativo da **origem**, navega para o Extrato. Sempre nasce **efetiva**.

### 4.12 Contas
- **Objetivo:** ver onde está o dinheiro. (`src/telas/contas/Contas.js`; captura `13-contas.png`)
- **Estrutura:** "‹ Voltar" → "Contas" / "Onde está o seu dinheiro" → **card escuro SALDO CONSOLIDADO** + nota "Soma das contas ativas. Transferências entre elas não mudam este total." → seção "Ativas" → linhas de conta → (se houver) seção "Arquivadas" + nota "Fora do saldo consolidado. O histórico continua no extrato." (+ aviso info se houver conta excluída com movimentações) → botão "Nova conta" (primário, `plus`) → "Transferir entre contas" (secundário).
- **Linha de conta (64 px):** bolinha de cor 14 px → nome em negrito + selos ("Padrão", "Arquivada"/"Excluída", "Saldo negativo" em vermelho) → saldo à direita (vermelho se negativo). Ordem: padrão primeiro, depois alfabética. Tocar abre a edição.
- **Estado vazio:** "Nenhuma conta ativa" / "Cadastre uma conta para começar."

### 4.13 Nova / Editar conta
- **Objetivo:** cadastrar ou manter uma conta. (`src/telas/contas/FormConta.js`)
- **Estrutura:** "Nova conta" / "Banco, poupança, carteira…" (ou "Editar conta" / nome) → (arquivada) aviso info → NOME ("Ex.: Nubank", máx. 30) → SALDO INICIAL (campo de valor) → par de chips **"Positivo" | "Negativo (devendo)"** → nota "O saldo inicial é o que a conta já tinha ao ser cadastrada. Ele entra no saldo, mas não conta como receita." → COR (5 círculos de 32 em alvos de 44; marcado com borda escura de 2 px + `check`) → botão "Criar conta"/"Salvar alterações" → (editando) "Arquivar conta"/"Reativar conta" (secundário) e "Excluir conta" (perigo).
- **Conta padrão:** no lugar dos botões, a nota "A Carteira é a conta padrão: pode ser renomeada, mas não arquivada nem excluída."
- **Excluir com movimentações:** diálogo "Não é possível excluir — Nubank tem 14 movimentação(ões). Excluir apagaria o histórico. Deseja arquivar?" com botão "Arquivar".
- **Conta excluída (somente leitura):** "Esta conta foi excluída" / "Ela não aparece mais nas listas e não pode ser reativada nem alterada. As movimentações antigas continuam no extrato com o nome dela."
- **Validações:** "Informe o nome da conta." · "Use no máximo 30 caracteres." · "Já existe uma conta com esse nome." · "O valor máximo é R$ 999.999.999,99."

### 4.14 Categorias e métodos
- **Objetivo:** organizar classificações. (`src/telas/ajustes/CategoriasMetodos.js`)
- **Estrutura:** "Categorias e métodos" / "Organize como classifica seus gastos" → chips-abas **Despesas · Receitas · Métodos** → lista de ativos → seção "Arquivadas"/"Arquivados" + nota "Não aparecem em novas transações. O histórico continua mostrando o nome." → botão "Nova categoria de despesa" / "Nova categoria de receita" / "Novo método".
- **Linha:** quadrado 40 com ícone da categoria sobre a cor dela (métodos: `credit-card-outline` sobre fundo neutro) → nome + selos ("Reserva", "Padrão", "Arquivada") → chevron.

### 4.15 Nova / Editar categoria ou método
- **Objetivo:** cadastro com identidade visual. (`src/telas/ajustes/FormCategoria.js`)
- **Estrutura:** NOME ("Ex.: Pets" / "Ex.: Vale-refeição", máx. 30) → (categorias) **grade COR** (8 quadrados 34 em alvos 44) → **grade ÍCONE** (15 ícones desenhados **sobre a cor escolhida**, servindo de prévia ao vivo) → (editando) "O tipo (despesa) não muda: as transações já lançadas dependem dele." → "Criar"/"Salvar alterações" → "Arquivar"/"Reativar" + "Excluir".
- **Reserva "Outros":** "\"Outros\" é a categoria de reserva: pode ser renomeada, mas não arquivada nem excluída."
- **Excluir com vínculos:** ""Pets" está em uso em 3 registro(s) (movimentações, contas a pagar ou receber, limites de gasto). Excluir deixaria o histórico sem nome. Deseja arquivar?"
- **Validações:** "Informe o nome." · "Use no máximo 30 caracteres." · "Já existe uma categoria de despesa com esse nome." / "Já existe um método com esse nome." (comparação sem acento/maiúsculas/espaços extras; arquivados contam).
- **Concordância de gênero** nas mensagens ("Categoria criada"/"Método criado", "Arquivada"/"Arquivado").

### 4.16 Contas a pagar e a receber (lista)
- **Objetivo:** acompanhar vencimentos. (`src/telas/compromissos/Compromissos.js`; captura `10-contas-a-pagar.png`)
- **Estrutura:** "Contas a pagar e a receber" / "Acompanhe vencimentos e pagamentos" → chips **"A pagar" | "A receber"** → **card escuro TOTAL PENDENTE** + "2 atrasadas · 3 próximas" → lista de abertos (ordenados por vencimento) → seção "Encerradas" (quitados/cancelados, mais recentes primeiro) → botão "Adicionar conta".
- **Linha:** selo de data à esquerda ("25 OUT", 52 px de largura; fundo laranja e texto marrom se atrasado) → descrição (até 3 linhas) → "Categoria • pendente de R$ 1.000,00" (quando parcial) → linha inferior com o valor pendente (ou total, em cinza, se encerrado) e o selo de situação ("Atrasado", "Quitado", "Cancelado").
- **Decisão de layout registrada:** o valor fica **numa linha própria abaixo da descrição** porque, ao lado, a descrição era cortada no celular ("Mensalidade da f…").
- **Leitor de tela:** "Aluguel, vence 25 OUT, Moradia, R$ 300,00 pendente de R$ 1.000,00, Atrasado".
- **Estado vazio:** "Nenhuma conta a pagar" / "Cadastre um compromisso para acompanhar o vencimento e os pagamentos."

### 4.17 Detalhe do compromisso
- **Estrutura:** título = descrição, subtítulo "Conta a pagar"/"Conta a receber" → **card escuro PENDENTE** + selo de situação → card de linhas: Total, Pago/Recebido, **Pendente** (negrito), Vencimento, Categoria, Conta prevista ("Não definida"), Restante cancelado (se houver) → aviso se pagamentos > total ("Confira se algum foi lançado duas vezes.") → ações: "Pagar"/"Receber" (primário, `cash-check`, se aberto) · "Editar" · "Cancelar restante" (só se parcialmente pago) · "Excluir" (perigo, só sem pagamentos) → seção "Pagamentos"/"Recebimentos" com cada liquidação como item de transação (descrição = data curta + ano; detalhe = conta) → nota "Contas com pagamentos não podem ser excluídas; use "Cancelar restante"."
- **Confirmação "Cancelar restante":** "Os R$ 600,00 que faltam deixam de ser cobrados. Os pagamentos já feitos (R$ 400,00) continuam no extrato."
- (`src/telas/compromissos/DetalheCompromisso.js`)

### 4.18 Nova / Editar conta a pagar ou receber
- **Estrutura:** "Nova conta a pagar"/"Nova conta a receber"/"Editar conta" / "Vencimento e valor total" → DESCRIÇÃO ("Ex.: Aluguel de novembro") → VALOR TOTAL → (editando com pagamentos) "Já liquidado: R$ 400,00. O total não pode ficar abaixo disso." → VENCIMENTO (campo de data) → CATEGORIA (do tipo certo) → CONTA PREVISTA (OPCIONAL) ("Não definir" + contas) → nota "Sem juros ou multa automáticos. Mudar o vencimento não desfaz pagamentos já feitos." → "Cadastrar"/"Salvar alterações".
- **Validação específica:** "O total não pode ser menor que o já liquidado (R$ 400,00)." O **tipo não muda** ao editar.
- (`src/telas/compromissos/FormCompromisso.js`)

### 4.19 Registrar pagamento / recebimento (Liquidar)
- **Estrutura:** "Registrar pagamento" / descrição → card "Pendente: R$ 600,00 • vence em 25 de novembro de 2026. Pode ser parcial; cada pagamento vira uma transação no extrato." → VALOR (padrão = pendente) → CONTA (padrão = conta prevista, senão a padrão) → DATA DO PAGAMENTO (padrão hoje; pode ser passada) → (se acima do pendente) faixa "O valor passa do pendente (R$ 600,00). Para registrar assim, o total da conta sobe para R$ 1.200,00." + botão secundário **"Aumentar total para R$ 1.200,00 e registrar"** → botão primário "Registrar pagamento".
- **Sucesso:** "Pagamento registrado — Aluguel: R$ 400,00 em Nubank. Aparece no extrato."
- (`src/telas/compromissos/Liquidar.js`)

### 4.20 Metas e limites
- **Objetivo:** acompanhar o ritmo de gastos do mês. (`src/telas/metas/Orcamentos.js`; captura `08-metas.png`)
- **Estrutura:** "Metas e limites" / "Planeje o mês e acompanhe seu ritmo" → **card escuro tocável ORÇAMENTO DO MÊS** (raio 20): "R$ 2.530,00 / R$ 4.000,00" (23 px, encolhe), barra de 10 px (trilho escuro; verde, ou vermelho em alerta), "63% usado • restam R$ 1.470,00" ou "Excedido em R$ 120,00 • 103% usado" (em branco negrito quando em alerta). Sem orçamento geral: "Nenhum orçamento geral definido para este mês." + link verde-claro "Definir orçamento do mês" → seção "Categorias" → um card por limite (ordem alfabética): nome; "R$ 530,00 de R$ 800,00" à esquerda e a situação à direita ("66%", "Perto do limite • 82%", "Limite atingido • 100%", "Excedido em R$ 30,00" — vermelho negrito em alerta); barra de 6 px → botão "Novo limite" → nota "Só despesas efetivas de novembro contam; a sobra não passa para o mês seguinte. Passar do limite é permitido: você recebe um aviso ao chegar a 80%, 90% e 100%…" (na web: "(no navegador, sem vibração)").
- **Estado vazio:** "Nenhum limite por categoria" / "Defina quanto quer gastar por categoria e acompanhe o ritmo do mês."
- **Dados inválidos:** "N limite(s) com dados inválidos foram ignorados." (info).

### 4.21 Novo / Editar limite
- **Estrutura:** "Novo limite" / "Quanto você quer gastar por mês" → CATEGORIA (seletor com "Geral (todas as despesas)" — se ainda não existir — e só categorias de despesa ativas **sem** limite) → LIMITE MENSAL → (editando) "Gasto neste mês: R$ 530,00." → nota "Passar do limite é permitido: você recebe um aviso ao chegar a 80%, 90% e 100% (uma vez por mês)." → "Criar limite"/"Salvar alterações" → (editando) "Excluir limite" (perigo).
- **Editando, a categoria não muda** (aparece como texto: "Categoria: Lazer (não muda).").
- **Tudo já tem limite:** estado vazio "Tudo já tem limite" / "O orçamento geral e todas as categorias de despesa ativas já têm limite. Toque num limite para mudar o valor."
- **Excluir:** "O limite de "Lazer" deixa de existir. As despesas continuam no extrato."
- (`src/telas/metas/FormOrcamento.js`)

### 4.22 Relatórios
- **Objetivo:** ver padrões. (`src/telas/relatorios/Relatorios.js`; captura `09-relatorios.png`)
- **Estrutura:** "‹ Voltar" → "Relatórios" / "Veja padrões no seu dinheiro" → chips **Este mês · 3 meses · Ano** → rótulo do período ("Set – nov 2026") → **card "Receitas x despesas"**: legenda com bolinhas e **totais em texto** (Receitas R$ 11.000,00 / Despesas R$ 4.631,02); linha itálica "Planejado, fora dos totais: receitas R$ 300,00 · despesas R$ 500,00"; gráfico de barras pareadas por mês (receitas verde, despesas azul-marinho; eixo "Set Out Nov", só inicial em colunas estreitas) → **card de comparação** "Comparado a jun – ago 2026": "Despesas +R$ 3.631,02 (+363,1%)" (vermelho se despesa sobe ou receita cai), "Receitas +R$ 11.000,00 • sem base de comparação" → seção "Distribuição por categoria" → card com **rosca** (total no centro + "despesas") + **lista** (bolinha, nome, valor, %) + nota "Só despesas efetivas. Toque numa categoria para ver as transações no Extrato."
- **Interações:** tocar numa categoria destaca a fatia (as outras a 30%) e **abre o Extrato filtrado**; "Outras" expande/recolhe as categorias agrupadas (recuadas, cinza), cada uma também tocável.
- **Estados:** período vazio: "Nenhuma receita ou despesa efetiva em novembro de 2026. Os gráficos aparecem quando houver movimentações." (totais R$ 0,00, sem gráfico fictício); sem despesas: "Nenhuma despesa efetiva em …"; dado inválido: aviso "… Corrija ou exclua a transação no Extrato para ver o relatório." e **nenhum número**.

### 4.23 Ler comprovante (Scanner)
- **Objetivo:** capturar o comprovante para pré-preencher uma despesa. (`src/telas/ocr/Scanner.js`; captura `07-ler-comprovante.png`)
- **Estrutura:** "Ler comprovante" / "Fotografe o cupom ou recibo" → **área de prévia** 300 px (fundo `#E8EFF4`, ícone `line-scan` 48 ou a imagem) com faixa escura de progresso sobreposta na base ("Preparando a imagem…" → "Lendo comprovante…") → dica "Enquadre o comprovante inteiro, com boa luz e sem reflexo. O total e a data precisam aparecer." → faixa de erro → (erro de permissão, [MOBILE]) "Abrir Ajustes do iPhone" → (erro repetível) "Tentar de novo" → [MOBILE] "Abrir câmera" (primário) → "Escolher da galeria" (secundário; na web vira **"Escolher imagem"** primário + nota "Na versão web, escolha uma foto do comprovante salva no computador (JPG ou PNG).") → aviso info permanente de privacidade → link **"Preencher manualmente"** (sempre disponível).
- **Aviso de privacidade (1ª vez no aparelho, diálogo):** "A imagem será enviada ao servidor do FINORA e ao serviço OCR.space apenas para leitura e não será guardada. Você revisa todos os dados antes de salvar." — botão "Entendi, continuar".
- **Erros tratados com mensagem clara:** permissão, sessão expirada, imagem grande, limite de uso, serviço indisponível, demora, sem internet, nenhum texto lido. Sempre com a saída "Preencher manualmente".
- **Nada é salvo nesta tela; a imagem é descartada** ao seguir, ao trocar de imagem e ao sair.

### 4.24 Revisar leitura
- **Objetivo:** conferir e completar o que o OCR leu. (`src/telas/ocr/RevisarLeitura.js`)
- **Estrutura:** "Revisar leitura" / "Confira antes de salvar" → faixa de **sucesso** "Dados identificados pela leitura. Confira cada campo: a leitura pode errar." ou **info** "Alguns dados não foram lidos. Preencha os campos destacados e confira os demais." → ESTABELECIMENTO → VALOR IDENTIFICADO → DATA DA COMPRA (se não lida: faixa "Data não identificada — escolha a data da compra." + botão "Escolher a data (começa em hoje)") → CATEGORIA SUGERIDA → MÉTODO DE PAGAMENTO (**sem pré-seleção, obrigatório**) → CONTA (se houver mais de uma) → "Confirmar e salvar" → link "Ler outra imagem".
- **Destaque de campo não lido:** o campo vazio mostra borda vermelha + "Não identificado — preencha." (some quando o usuário preenche; erro de validação tem prioridade).
- **Salvar:** mesmo caminho do formulário manual (validação, integridade, duplicata, gravação idempotente, aviso de saldo); erro geral "Confira os campos destacados antes de salvar."; ao concluir volta ao topo da aba e abre o Extrato.
- **Divergência registrada:** método é **opcional** no formulário manual e **obrigatório** na revisão do OCR (decisão do autor).

### 4.25 Configurações (Ajustes)
- **Objetivo:** preferências e gestão. (`src/telas/ajustes/Configuracoes.js`; captura `11-ajustes.png`)
- **Estrutura:** "Configurações" / "Personalize sua experiência" → **card de perfil** (avatar 60 verde-claro com iniciais — "nome.sobrenome" → "NS"; nome 17 negrito; "Preferências e segurança") → faixas de erro → linha **Segurança** ("PIN, desbloqueio pelo iPhone e tempo • Ativada/Desativada", chevron) → [MOBILE] linha **Vibração** ("Reforçar avisos importantes", toggle) → [MOBILE] linha **Privacidade** ("Chacoalhe o celular para esconder ou mostrar os valores", toggle) → seção "Gerenciar": Contas bancárias · Categorias e métodos · Contas a pagar e a receber → seção "Dados de demonstração" (texto explicativo, avisos, botões "Carregar dados de exemplo" e "Apagar dados de exemplo") → botão secundário "Sair da conta" (confirmação "Você precisará entrar de novo com usuário e senha.").
- **Linha de configuração:** card de 79 px, título 15 negrito + descrição 12, à direita toggle ou chevron.
- **Toggles honestos:** gravam no servidor e refletem o valor **real** recebido; ficam **desabilitados** enquanto o perfil carrega ou com erro (para não mostrar um padrão como se fosse o real). Falha: "Não foi possível salvar a preferência. Verifique a internet e tente de novo."
- **Na web**, Vibração e Privacidade **não aparecem** (não existem no navegador).

### 4.26 Segurança
- **Objetivo:** configurar a proteção por PIN. (`src/telas/ajustes/Seguranca.js`; captura `12-seguranca.png`)
- **Resumo (etapa inicial):** card "PROTEÇÃO DO APP" + estado "Ativada" (verde) / "Desativada" + frase ("Pede o PIN sempre que você volta para o app." / "… depois de 5 min fora." / "Crie um PIN para o FINORA pedir antes de mostrar seus dados.") → nota "O bloqueio protege o uso do app. Seus dados continuam protegidos pelo login da sua conta." → (ativa) chips "BLOQUEAR AO VOLTAR PARA O APP": Imediato · 1 min · 5 min · 15 min → linha "Desbloqueio pelo iPhone" com toggle e descrição de disponibilidade → "Alterar PIN" (secundário) → "Desativar proteção" (perigo) | (inativa) toggle desabilitado + "Ativar proteção com PIN" → nota "Mudanças na proteção pedem a senha da sua conta."
- **Etapas:** "Confirme sua senha" (vale 5 min; "Por segurança, digite a senha da sua conta FINORA. Ela vale por 5 minutos.") → "Criar PIN"/"Novo PIN" (aviso "Não use o PIN do banco ou do cartão…", NOVO PIN, REPITA O PIN, seletor de tempo na ativação) → "Confirme seu PIN" (para ligar/desligar o desbloqueio pelo aparelho, com alternativa "Usar a senha da conta"). Todas com "Cancelar" (link) e "‹ Voltar" que retornam ao resumo **limpando os campos**.
- **Descrição do desbloqueio pelo aparelho por estado:** web "Disponível só no iPhone." · verificando "Verificando este aparelho…" · sem código "Configure um código no iPhone para usar." · proteção inativa "Ative a proteção com PIN primeiro." · disponível "Só neste aparelho. No Expo Go o iPhone pede o código do aparelho (não é Face ID)."

### 4.27 Configuração pendente e modo demonstração (só desenvolvimento)
- Sem as chaves do banco configuradas, o app mostra "Configuração pendente" com instruções, em vez de quebrar. Em desenvolvimento, oferece "Explorar telas (modo demonstração)" com dados de exemplo e a faixa fixa "MODO DEMONSTRAÇÃO · … nada é salvo". (`src/telas/ConfiguracaoPendente.js`, `src/componentes/Tela.js`)
- **Padrão reutilizável [ADAPTÁVEL À WEB]:** ambientes de demonstração/sandbox devem ter um **indicador permanente** para nunca confundir dados fictícios com reais.

---

## 5. Biblioteca de componentes

Os componentes ficam em `src/componentes/` e são importados de um ponto único (`index.js`). Funções de apresentação puras (formatação, tamanho de fonte, nível de orçamento) ficam separadas em `apresentacao.js` e `graficos.js` e têm testes automatizados. Para cada componente: propósito, variações, estados, comportamento, acessibilidade e potencial de reuso na web.

### 5.1 `Tela` — moldura de página
- **Propósito:** padronizar topo, margens, largura máxima e rolagem de todas as telas.
- **Anatomia:** (opcional) faixa do modo demonstração → linha da marca (texto "FINORA" **ou** botão "‹ Voltar" + `acaoDireita` opcional) → título (papel de cabeçalho) → subtítulo → conteúdo.
- **Props:** `titulo`, `subtitulo`, `onVoltar` (mostra "Voltar"), `acaoDireita`, `rolavel` (padrão true).
- **Comportamento:** área segura; rolagem que mantém toques com teclado aberto; arrastar fecha o teclado; no iOS ajusta o conteúdo para o teclado não cobrir o campo; sem barra de rolagem visível.
- **Decisão registrada:** o layout é em **fluxo** (não posição absoluta) — corrigiu o título longo que se sobrepunha ao subtítulo no protótipo. "Voltar" explícito existe porque **na web não há gesto de voltar**.
- **Reuso web:** alto como conceito (cabeçalho de página = título + subtítulo + ação). No desktop, a largura máxima de 480 **não** deve ser copiada (ver 12).

### 5.2 `Card` — superfície
- **Variantes:** `claro` (branco, raio 18, padding 16) e `escuro` (`#102D42`, raio 22, padding 21).
- **Sem borda e sem sombra.** Aceita qualquer conteúdo.
- **Reuso web:** alto. O "card escuro de destaque" é o padrão de maior impacto visual do FINORA.

### 5.3 `Botao`
- **Variantes:** `primario` (fundo `#102D42`, texto branco) · `secundario` (fundo branco, texto escuro) · `perigo` (fundo `#C93A4D`, texto branco) · `texto` (transparente, texto `#007A6B`, largura automática, altura mín. 44).
- **Props:** `titulo`, `onPress`, `icone` (à esquerda, 20 px, cor do texto), `carregando`, `desabilitado`.
- **Estados:** pressionado 0,8; desabilitado 0,45; carregando = indicador no lugar do texto e inativo (anunciado como "ocupado").
- **Layout:** largura 100%, altura mín. 49, raio 13, texto **centralizado** e que **quebra linha** em telas estreitas (em vez de vazar).
- **Hierarquia usada nas telas:** um primário por tela/etapa; ações alternativas em secundário; destrutivas em perigo e **por último**; ações leves/links em texto.
- **Reuso web:** alto. Ajustar: botões de largura total são próprios de mobile — no desktop, largura automática alinhada à direita do formulário.

### 5.4 `Campo` e `CampoValor`
- **`Campo`:** rótulo em maiúsculas acima → caixa branca 52 px raio 12 com borda 1,5 transparente → (opcional) ícone à esquerda, prefixo, texto de ajuda ou erro abaixo.
  - Foco: borda `#007A6B`. Erro: borda `#EF6674` + ícone + texto vermelho-escuro (região anunciada). Ajuda é substituída pelo erro.
  - O rótulo é o nome acessível; ajuda/erro viram a dica acessível.
  - Na web remove o contorno nativo do navegador e usa a própria borda de foco.
  - Suporta multilinha (`alturaCaixa`), `maxLength`, tipo de teclado e preenchimento automático.
- **`CampoValor`:** `Campo` com prefixo "R$", teclado numérico e **máscara estilo app de banco**: o usuário digita só dígitos e o valor "anda" da direita para a esquerda (8 → 0,08 → 0,89 → 8,99). Separador de milhar automático. Entrega **centavos inteiros** (ou `null` se vazio/zero). Sincroniza quando o valor muda por fora (edição, OCR).
- **Reuso web:** alto. A máscara de moeda é um dos padrões mais valiosos (evita ambiguidade vírgula/ponto). Na web, garanta que colar "1.234,56" funcione e que o cursor não salte.

### 5.5 `Seletor`
- **Propósito:** escolher uma opção numa lista (categoria, método, conta).
- **Fechado:** mesma aparência do campo, texto da opção (ou placeholder cinza) + `chevron-down`. Nome acessível "Categoria: Alimentação" / "nenhum selecionado"; dica "Abre a lista de opções".
- **Aberto:** **folha inferior** (modal com fade) sobre véu escuro a 45%; topo com o rótulo e "✕"; lista de opções em cartões brancos de 48 px; opção marcada em negrito com `check` verde. Toque no véu ou no ✕ fecha. Fecha o teclado antes de abrir (no iPhone ele cobria as últimas opções).
- **Detalhe de acessibilidade web:** o véu é um **irmão** da folha, não um contêiner — "na web um botão não pode conter outros botões".
- **Reuso web:** o conceito sim; a forma não. No desktop prefira **combobox/listbox** ancorado ao campo com busca para listas longas; mantenha a folha inferior só em telas estreitas.

### 5.6 `CampoData`
- **Propósito:** escolher uma data sem biblioteca de calendário (funciona igual no iPhone e na web).
- **Anatomia:** rótulo + (se não for hoje) link "Voltar para hoje" à direita → caixa com seta "‹" (dia anterior), texto central "Hoje • 12 de novembro de 2026" / "Ontem • …" / "Amanhã • …" / data por extenso, seta "›" (dia seguinte). Setas com 44×44.
- **Formato interno:** `AAAA-MM-DD` (texto, sem fuso).
- **Reuso web:** os **rótulos relativos** ("Hoje •", "Ontem •") e o atalho "Voltar para hoje" são ótimos. A navegação **só dia a dia** não serve para datas distantes — no web, combine com um date picker real e digitação.

### 5.7 `Chip` e `GrupoChips`
- **Visual:** pílula de 34 px, padding horizontal 13, texto 12. Ativo = fundo escuro + texto branco; inativo = branco + texto escuro. `expandir` ocupa largura igual (pares "Despesa | Receita", "Efetiva | Planejada", "Positivo | Negativo").
- **Papéis:** `button` (filtros independentes, com estado pressionado/selecionado) ou `radio` (dentro de um grupo com papel `radiogroup`, anunciado como "marcado/desmarcado"). Suporta `desabilitado` (0,5) e rótulo acessível diferente do visual (ex.: chip "Nubank ✕" lido como "Remover filtro de conta: Nubank").
- **Toque:** 34 px visuais, ampliados para 44 com `hitSlop` — **só no nativo**; na web o alvo continua com 34 px (limitação registrada).
- **Usos:** abas internas (Despesas/Receitas/Métodos; A pagar/A receber), filtros de tipo, períodos de relatório, situação, tempo de bloqueio, chips de filtros ativos removíveis.
- **Reuso web:** alto (segmented control / filter chips). Garanta 44 px de alvo também na web e papéis ARIA corretos (`radiogroup`/`radio` ou `aria-pressed`).

### 5.8 `Toggle`
- Trilho 38×23 (verde ligado, `#E2EBED` desligado), bolinha branca 17, desliza em 150 ms. Papel `switch` com estado `checked`/`disabled`; `aria-checked` para a web; área de toque ampliada.
- Usado em linhas de configuração (título + descrição à esquerda, toggle à direita).
- **Reuso web:** alto. O padrão "desabilitar o toggle até saber o valor real" é recomendável.

### 5.9 `ItemTransacao` — linha do extrato
- **Anatomia:** card branco (raio 18, altura mín. 69) → quadrado 42 com ícone (despesa ↗ em fundo rosa; receita ↙ em fundo verde-claro; transferência ⇄ em fundo cinza) → descrição negrito (até 2 linhas) + "Categoria • Método" (até 2 linhas) + selo ("Planejada", "Atrasada" em laranja, "Cancelada") → valor à direita, negrito 13: "− R$ 187,90" (vermelho-escuro), "+ R$ 4.500,00" (verde-escuro), transferência sem sinal (cinza).
- **Cancelada:** descrição e valor **riscados** a 60%.
- **Privacidade:** "− R$ •••••" (o sinal permanece).
- **Acessibilidade:** um único rótulo "Mercado, Alimentação • Pix, − R$ 89,90, Planejada" (ou "valor oculto"); o ícone é decorativo.
- **Sinal "−":** usa o caractere tipográfico U+2212, mais legível que o hífen.
- **Reuso web:** muito alto — é o padrão de linha mais completo do FINORA (tipo por ícone + cor + sinal + selo em texto). No desktop pode virar linha de tabela com as mesmas informações.

### 5.10 `Valor`
- Exibe centavos como "R$ 6.820,50" (formatação feita à mão para ser idêntica em todas as plataformas) e respeita o modo privacidade ("R$ •••••"). Centraliza toda exibição de dinheiro.
- **Reuso web:** essencial. Todo valor monetário deve passar por um componente único que conheça o estado de privacidade.

### 5.11 `BarraProgresso`
- `fracao` (0,66 = 66%); acima de 100% fica cheia e **vermelha** (`excedido`). Espessura 10 ou 6; trilho configurável (claro ou sobre escuro).
- **Acessibilidade:** papel `progressbar` com valor 0–100, **ou** `decorativa` (escondida) quando o texto ao lado já diz tudo — evita leitura duplicada.

### 5.12 `Aviso` — faixa de mensagem
- Variantes: `erro` (fundo `#FFF0F1`, texto/ícone `#C93A4D`, `alert-circle-outline`), `sucesso` (fundo `#E7F8F3`, `#007A6B`, `check-circle-outline`), `info` (fundo `#E8EFF4`, texto `#102D42`, `information-outline`). Raio 12, padding 16/12, ícone 20 + texto 14.
- Só `erro` é anunciado imediatamente (papel `alert`, região "polite"); info é texto comum.
- Não renderiza nada sem mensagem.
- **Reuso web:** alto (inline alert/callout).

### 5.13 `EstadoVazio`
- Ilustração própria 140×140 → título (18 negrito) → mensagem (13 cinza, máx. 280 de largura) → (opcional) botão **secundário** com a próxima ação. Centralizado.
- **Regra:** nunca mostra dados fictícios.
- **Reuso web:** alto. O diferencial do FINORA é a **mensagem contextual** (ver Extrato, 4.7).

### 5.14 `GraficoBarras`
- Pares de barras por mês, desenhados com elementos simples (sem SVG), altura 150, alturas proporcionais ao maior valor da série (valor > 0 tem no mínimo 2 px). Linha de base `#E2EBED`. Rótulo do eixo por mês ("Mai"; só a inicial se a coluna tiver menos de 26 px).
- **Cores:** receitas `#00B79C`, despesas `#102D42` (o verde-claro do protótipo tinha ~1,5:1 no branco e foi trocado).
- **Acessibilidade:** cada mês é **uma imagem com rótulo** "setembro de 2026: receitas R$ 1.200,00, despesas R$ 850,00"; o eixo é escondido. Os **totais exatos estão na legenda em texto**.

### 5.15 `GraficoRosca`
- SVG 150 px, anel 22, fatias começando às 12h no sentido horário, 2° de espaço, fatia mínima de 1°. Total no centro (fonte ajustável 15→9) + "despesas". `destaque` deixa as demais a 30%.
- A rosca é **escondida do leitor de tela**: a **lista abaixo** traz nome, valor e percentual de cada fatia.
- Até 5 categorias + "Outras" (cinza). Percentuais inteiros que **somam 100** (método do maior resto).
- **Cor fixa por categoria** (não muda com o ranking nem com o período); só troca quando duas fatias vizinhas ficariam iguais.

### 5.16 `CapaPrivacidade` e `Logo`
- **Capa:** cobre a tela inteira com o fundo e o logo quando o app vai para segundo plano/inativo e a proteção está ativa (miniatura do alternador sem valores). No iPhone a proteção real vem de um desfoque nativo, porque a capa desenhada chega tarde. **[MOBILE]**
- **Logo:** símbolo próprio (barras crescentes) + "FINORA" em Inter Bold escuro.

### 5.17 Componentes locais de tela (não exportados, mas padronizados)

| Componente | Onde | Descrição |
|---|---|---|
| Linha rótulo/valor | Detalhe da transação, Detalhe do compromisso | Rótulo 12 cinza à esquerda, valor 14 à direita (quebra alinhado à direita); lido como "Data: 12 de novembro de 2026". |
| Linha de configuração | Configurações, Segurança | Card 79 px: título 15 negrito + descrição 12; toggle ou chevron. |
| Linha de lista com selos | Contas, Categorias | Ícone/bolinha + nome + selos pílula 10 px + valor/chevron. |
| Selo de data | Contas a pagar | "25 OUT", 52 px de largura, fundo neutro ou laranja se atrasado. |
| Botão olho | Card de saldo | 44×44, `eye-outline`/`eye-off-outline`, rótulo "Esconder valores"/"Mostrar valores", dica "Vale para todas as telas do app". |
| Card de resumo expansível | Início | Card com link "Mostrar todas ⌄" com estado `expanded`. |
| Navegação de mês | Extrato | Setas circulares 44 + nome do mês + link "Todos os meses". |
| Teclado de PIN e pontos | Bloqueio | Ver 4.5. |
| Grade de escolha (cor/ícone) | Formulários de conta e categoria | Alvos 44 com borda escura de 2 px no marcado; papel `radiogroup`/`radio`. |
| Folha de filtros | Extrato | Ver 4.7. |

### 5.18 Diálogos do sistema (`confirmar`, `informar`)
- **Não são componentes visuais próprios:** usam o diálogo nativo (`Alert`) no celular e **`window.confirm`/`window.alert`** na web.
- `confirmar(titulo, mensagem, textoConfirmar)` → botões "Cancelar" + ação (estilo destrutivo) → retorna verdadeiro/falso.
- `informar(titulo, mensagem)` → um botão "OK". Usado para **sucesso** ("Transação salva") e avisos.
- **Fila única de diálogos:** só um diálogo aberto por vez; o próximo espera o anterior fechar; alertas de orçamento têm prioridade (passam à frente dos que esperam, sem derrubar o aberto). Criada para corrigir um problema real: o alerta de orçamento abria por cima de "Transação salva" e a vibração se perdia no iPhone.
- **Limitação importante na web:** `window.confirm` mostra "OK/Cancelar" — o texto do botão de ação ("Excluir", "Salvar mesmo assim") **se perde**. Ver 11.

### 5.19 Padrões com maior potencial de reuso num sistema financeiro web
1. `Valor` + estado global de privacidade (5.10, 9.3).
2. `ItemTransacao` (5.9): ícone de tipo + sinal tipográfico + selo de estado + riscado para cancelado.
3. `CampoValor` com máscara de centavos (5.4).
4. Card escuro de destaque com valor auto-ajustável (5.2, 3.3).
5. Painel de filtros com rascunho + "Ver N resultados" + chips de filtros ativos removíveis (4.7).
6. `EstadoVazio` contextual com ação de recuperação (5.13).
7. `Aviso` com três variantes e anúncio só para erro (5.12).
8. Barra de progresso com situação em texto ("Perto do limite • 82%") (4.20).
9. Gráficos com legenda numérica em texto e lista acessível (5.14, 5.15).
10. Campo com borda de foco/erro sempre presente (sem "pulo" de layout) (5.4).

---

## 6. Fluxos de UX

Cada fluxo abaixo está **[IMPLEMENTADO]**. "Diálogo" = confirmação do sistema (5.18). Mensagens entre aspas são literais.

### 6.1 Criar conta e acessar o sistema
- **Objetivo:** ter acesso aos próprios dados.
- **Etapas:** Login → "Criar conta" → preencher usuário, senha, confirmação (ajuda do nome visível o tempo todo; aviso de que não há recuperação de senha) → "Criar conta" (indicador) → **troca automática** para "Preparando sua conta…" → Início.
- **Decisões do usuário:** nome de usuário (regras explícitas no cadastro).
- **Validações:** por campo, no envio; servidor: nome já em uso.
- **Estados intermediários:** botão carregando → preparando conta → (erro) "Quase lá" com "Tentar de novo"/"Sair".
- **Cancelar/voltar:** "Já tem conta? Entrar" volta ao login.
- **Riscos de confusão:** sem e-mail, sem "esqueci minha senha".
- **Soluções adotadas:** aviso info antecipado; regras do nome como ajuda permanente; recusa de acento com mensagem (em vez de converter); mensagem única "Usuário ou senha incorretos." no login (não revela quais nomes existem).

### 6.2 Cadastrar uma receita
- **Etapas:** aba Adicionar → chip **Receita** (limpa a categoria) → VALOR (máscara) → DESCRIÇÃO → CATEGORIA (só de receita) → MÉTODO (Pix pré-selecionado; "Não informar" disponível) → DATA (hoje) → CONTA (se houver mais de uma) → SITUAÇÃO Efetiva → "Salvar transação".
- **Validações / integridade / duplicata / gravação:** como 4.8.
- **Sucesso:** diálogo "Transação salva — Salário: R$ 4.500,00." → formulário limpo → **Extrato** abre mostrando a nova transação no topo.
- **Riscos:** salvar como planejada sem perceber (não muda o saldo). **Solução:** o selo "Planejada" aparece no Extrato e o card de saldo não muda; o par Efetiva/Planejada é explícito no formulário.

### 6.3 Cadastrar uma despesa
- Igual a 6.2 com chip **Despesa** (padrão). Diferenças: categorias de despesa; após gravar, se a conta ficar negativa: "Atenção: Carteira ficou com saldo negativo (-R$ 50,00)." (**não bloqueia**); se a despesa cruzar 80/90/100% de um limite, um diálogo "Limite de gastos" aparece **depois** de "Transação salva" (com vibração no celular, se ligada).

### 6.4 Criar uma transação planejada e efetivá-la
- **Etapas (criar):** formulário → SITUAÇÃO **Planejada** → salvar. A transação aparece no Extrato com selo "Planejada"; **não** altera saldo, totais, limites nem relatórios realizados (aparece no relatório só na linha "Planejado, fora dos totais").
- **Atraso:** se a data passar sem efetivar, o selo vira **"Atrasada"** (laranja) — calculado, nunca gravado. Vencer **hoje** não é atraso.
- **Etapas (efetivar):** Extrato → tocar → Detalhe ("Efetivar" é o primário) → tela Efetivar com **data real = hoje**, valor e conta revisáveis → "Confirmar e efetivar" → "Transação efetivada — Aluguel agora conta no saldo."
- **Riscos:** efetivar com a data planejada errada; outro aparelho efetivar ao mesmo tempo.
- **Soluções:** revisão obrigatória dos três campos; conferência de situação no servidor ("Esta transação foi alterada em outro aparelho…").

### 6.5 Transferir valores entre contas
- **Etapas:** Adicionar → "Transferir entre contas" (ou Ajustes › Contas › "Transferir entre contas") → origem (padrão) e destino (outra) pré-selecionados → valor → data → descrição opcional → "Transferir".
- **Bloqueio útil:** com uma só conta, estado vazio "Você precisa de duas contas" + "Cadastrar conta".
- **Validações:** origem ≠ destino.
- **Resultado:** saldo das duas contas muda; **consolidado não muda**; não aparece em receitas/despesas nem em relatórios; no Extrato aparece com ícone ⇄, sem sinal, subtítulo "Origem → Destino".
- **Riscos:** usuário achar que transferência é despesa. **Solução:** nota explicativa na própria tela e visual neutro (cinza).

### 6.6 Criar e editar uma conta
- **Etapas:** Ajustes → Contas bancárias → "Nova conta" → nome, saldo inicial (+ sinal Positivo/Negativo), cor → "Criar conta" → volta à lista: "Conta criada — Nubank está pronta para usar."
- **Editar:** tocar na conta → mesmo formulário → "Salvar alterações".
- **Arquivar/Reativar:** diálogo explica o efeito ("Ela sai do saldo consolidado e das opções de novas transações. O histórico continua no extrato.").
- **Excluir:** só sem movimentações; com movimentações o diálogo **oferece arquivar** no lugar. A exclusão é lógica (o nome continua no histórico).
- **Riscos:** confundir saldo inicial com receita. **Solução:** nota explícita no formulário.

### 6.7 Criar categorias e métodos
- **Etapas:** Ajustes → Categorias e métodos → aba Despesas/Receitas/Métodos → "Nova categoria de despesa" → nome, cor, ícone (prévia ao vivo sobre a cor) → "Criar" → "Categoria criada — Pets está pronta para usar." (volta à lista).
- **Métodos:** só nome.
- **Arquivar:** some dos seletores de novas transações, continua no histórico. **Excluir:** só sem vínculos; senão oferece arquivar.
- **Riscos:** nomes duplicados com variação de acento. **Solução:** comparação normalizada ("Alimentação" = "alimentacao").

### 6.8 Configurar limites de gastos
- **Etapas:** aba Metas → "Novo limite" (ou tocar no card escuro sem orçamento → abre já como "Geral") → CATEGORIA (Geral ou categoria sem limite) → LIMITE MENSAL → "Criar limite" → "Limite criado — Lazer: R$ 300,00 por mês."
- **Editar:** tocar no card → só o valor muda; mostra "Gasto neste mês: R$ X." → "Salvar alterações". **Excluir** com confirmação.
- **Riscos:** criar dois limites para a mesma categoria. **Solução:** o seletor só lista categorias sem limite; validação "Essa categoria já tem um limite. Edite o limite existente."

### 6.9 Receber alertas de orçamento
- **Gatilho:** qualquer mudança nas transações (inclusive de outro aparelho) recalcula o consumo do mês.
- **Regra:** cada patamar (80, 90, 100%) avisa **uma vez por mês por limite**; se vários cruzarem juntos, **um** diálogo com todas as mensagens; o aparelho que registrar primeiro no servidor é o único que avisa.
- **Mensagens:** "Lazer atingiu 80% do limite: R$ 240,00 de R$ 300,00." · "Lazer atingiu o limite de R$ 300,00." · "Lazer passou do limite: R$ 330,00 de R$ 300,00 (excedido em R$ 30,00)." Com privacidade ativa: sem valores ("Lazer atingiu 80% do limite.").
- **Feedback:** diálogo "Limite de gastos" + vibração háptica [MOBILE] (se ligada), sempre **após** fechar o diálogo anterior.
- **Não bloqueia** nada. Na tela Metas, o card fica com texto e barra vermelhos.

### 6.10 Cadastrar contas a pagar e a receber
- **Etapas:** Início › atalho "Contas a pagar" (ou Ajustes) → chip A pagar/A receber → "Adicionar conta" → descrição, valor total, vencimento, categoria, conta prevista (opcional) → "Cadastrar" → "Conta cadastrada — Aluguel: R$ 1.000,00, vence em 25 de novembro de 2026."
- **Na lista:** ordem por vencimento; atrasadas com selo laranja; card escuro com total pendente e "N atrasadas · M próximas" (próximas = até 7 dias).
- **Riscos:** confundir "conta a pagar" (compromisso) com "conta" (bancária). Ambas se chamam "conta" na interface — ver 11.

### 6.11 Efetuar pagamentos parciais
- **Etapas:** Detalhe do compromisso → "Pagar" → valor (padrão = pendente; pode reduzir) → conta (padrão = prevista) → data → "Registrar pagamento" → "Pagamento registrado — Aluguel: R$ 400,00 em Nubank. Aparece no extrato." → o detalhe mostra Pago R$ 400 / Pendente R$ 600 e a liquidação na lista "Pagamentos".
- **Acima do pendente:** não grava; mostra a faixa explicativa e o botão "Aumentar total para R$ X e registrar" (opção **explícita**, gravada junto e de forma atômica).
- **Encerrar sem pagar o resto:** "Cancelar restante" (com confirmação), só se já houver pagamento.
- **Editar uma liquidação no Extrato:** o tipo fica travado e o valor não pode fazer a soma passar do total ("Os pagamentos de "Aluguel" passariam do total da conta (R$ 1.000,00)…").
- **Riscos:** pagar duas vezes; dois aparelhos pagando ao mesmo tempo. **Soluções:** id fixo por formulário; o servidor recalcula o pendente; aviso no detalhe se os pagamentos somarem mais que o total.

### 6.12 Filtrar o Extrato
- **Etapas:** Extrato abre no **mês atual** → busca por texto e/ou chip de tipo (efeito imediato) → setas de mês ou "Todos os meses" → "Filtros" → escolher situação/conta/categoria/método (o botão mostra "Ver N resultados" ao vivo) → aplicar → filtros viram chips "Nome ✕" acima da lista; "Filtros (N)" fica destacado.
- **Desfazer:** remover chips um a um; "Limpar filtros" no painel; "Limpar busca e filtros" no estado vazio.
- **Riscos:** "não encontro a transação" por causa do filtro de mês. **Solução:** estado vazio específico: "Nada encontrado em Novembro 2026 — Pode estar em outro mês…" + "Procurar em todos os meses".

### 6.13 Visualizar relatórios
- **Etapas:** Início → "Ver relatório →" → período (Este mês padrão; 3 meses; Ano = janeiro até o mês atual) → ler legenda, gráfico, comparação e distribuição → tocar numa categoria → **Extrato** abre filtrado por categoria + despesas efetivas + o mesmo período (mês ou "Período: set – nov 2026").
- **Comparação:** "Este mês" e "3 meses" × os meses imediatamente anteriores; "Ano" × **os mesmos meses do ano anterior**. Base zero: "sem base de comparação" (sem divisão por zero).
- **Riscos:** usuário achar que planejado entra no total. **Solução:** linha itálica "Planejado, fora dos totais".

### 6.14 Registrar uma despesa por leitura de comprovante
- **Etapas:** Adicionar → "Ler comprovante" → (1ª vez) diálogo de privacidade → câmera ou galeria (web: arquivo) → "Preparando a imagem…" (redução até ~1 MB) → "Lendo comprovante…" → **Revisar leitura** → completar campos destacados, escolher o método (obrigatório) → "Confirmar e salvar" → duplicata (se houver) → "Transação salva" → Extrato.
- **Saídas a qualquer momento:** "Preencher manualmente" (formulário normal), "Ler outra imagem", "‹ Voltar".
- **Erros:** mensagem específica + "Tentar de novo" quando faz sentido (sem conexão, demora, serviço, limite) + "Abrir Ajustes do iPhone" para permissão.
- **Riscos:** confiar cegamente na leitura. **Soluções:** aviso "a leitura pode errar"; campos não lidos vazios e destacados; nada inventado (nem data de hoje automática, nem categoria "chutada", nem método).

### 6.15 Ocultar valores financeiros
- **Etapas:** tocar no olho do card SALDO ATUAL → **todas** as telas passam a mostrar "R$ •••••" (inclusive o total no centro da rosca, alertas de orçamento e rótulos de leitor de tela "valor oculto"). Tocar de novo mostra.
- **[MOBILE]** Com "Privacidade" ligada em Ajustes, **chacoalhar** o celular alterna o mesmo estado (vibração curta de 100 ms, se ligada).
- **O que continua visível de propósito:** sinais (+/−), percentuais, alturas de barras/fatias (proporção), campos de digitação e as confirmações logo após salvar.
- **Duração:** só nesta abertura do app; reabrir ou trocar de conta volta a mostrar.

### 6.16 Configurar PIN e desbloqueio
- **Etapas:** Ajustes › Segurança → "Ativar proteção com PIN" → **senha da conta** (se não confirmada nos últimos 5 min) → "Criar PIN": PIN + repetição + tempo de bloqueio → "Ativar proteção" → resumo "Proteção ativada." → (opcional, [MOBILE]) ligar "Desbloqueio pelo iPhone" (pede o PIN do FINORA e a confirmação do aparelho).
- **Uso:** ao abrir o app ou voltar do segundo plano após o tempo → Tela de bloqueio.
- **Alterar PIN / mudar tempo / desativar:** pedem a senha (janela de 5 min). Desativar tem confirmação ("O PIN será apagado e o app deixará de pedir PIN. Seus dados não são alterados.").
- **Esqueci o PIN:** na tela de bloqueio → senha da conta → novo PIN ou desativar. Nenhum dado financeiro é tocado.
- **Riscos:** usuário reutilizar o PIN do banco; ficar preso fora. **Soluções:** aviso explícito; "Sair da conta" sempre visível na tela de bloqueio.

---

## 7. Regras financeiras relevantes para a interface

> ⚠️ **Estas são regras do FINORA**, documentadas para explicar decisões de interface. **Não as aplique ao projeto de destino sem validar com as regras de negócio dele.** Cada item marca o que é **[REGRA DE NEGÓCIO]** (significado financeiro) e o que é **[DECISÃO VISUAL]** (apresentação).

### 7.1 Representação do dinheiro e das datas
- **[REGRA DE NEGÓCIO]** Todo valor é **inteiro em centavos** (R$ 89,90 = 8990). Teto por lançamento: R$ 999.999.999,99. Somas que excederiam o inteiro seguro interrompem o cálculo.
- **[REGRA DE NEGÓCIO]** Datas de negócio são texto `AAAA-MM-DD` (comparáveis como texto, sem fuso); meses `AAAA-MM`.
- **[DECISÃO VISUAL]** Exibição `R$ 1.234,56`; negativo `-R$ 50,00` em saldos/avisos; em linhas de transação, sinal tipográfico "−"/"+" antes do "R$". Espaço não separável entre "R$" e o número onde o texto pode quebrar.

### 7.2 Saldo inicial
- **[REGRA DE NEGÓCIO]** É ajuste de abertura: entra no saldo da conta, **nunca** aparece como receita nem em relatórios. Pode ser zero ou negativo.
- **[DECISÃO VISUAL]** Campo de valor sem sinal + par de chips "Positivo"/"Negativo (devendo)" + nota explicativa.

### 7.3 Saldo atual e consolidado
- **[REGRA DE NEGÓCIO]** Saldo é **sempre calculado** (saldo inicial + receitas efetivas − despesas efetivas ± transferências efetivas), nunca armazenado.
- **[REGRA DE NEGÓCIO]** Consolidado = soma das contas **ativas** (arquivadas e excluídas fora).
- **[REGRA DE NEGÓCIO]** "Saldo atual" (Início e Contas) considera transações efetivas com data **até hoje**; efetiva com data futura passa a contar quando o dia chega.
- **[REGRA DE NEGÓCIO]** Variação do Início = saldo atual × saldo no último dia do mês anterior, 1 casa decimal; base **zero ou negativa → "Sem base de comparação"** (percentual sobre base negativa engana).
- **[DECISÃO VISUAL]** Saldo no card escuro, 34 px auto-ajustável; variação com ícone de tendência.

### 7.4 Receitas, despesas e situações
- **[REGRA DE NEGÓCIO]** Situações gravadas: `planejada`, `efetiva`, `cancelada`. **"Atrasada" é derivada** (planejada com data anterior a hoje).
- **[REGRA DE NEGÓCIO]** Só **efetivas** mexem em saldo, totais, limites e relatórios realizados.
- **[REGRA DE NEGÓCIO]** Campos obrigatórios: tipo, valor > 0, descrição (≤ 60), categoria, conta, data, situação. Opcionais: método, observação (≤ 200).
- **[REGRA DE NEGÓCIO]** Crédito é método informativo: despesa efetiva no crédito reduz a conta **na hora** (sem fatura).
- **[REGRA DE NEGÓCIO]** Cancelar mantém o registro (deixa de contar); **excluir apaga definitivamente** a transação.
- **[DECISÃO VISUAL]** Cancelada riscada a 60%; selos em texto; cores de receita/despesa; "Receitas"/"Despesas" do Início = só efetivas do mês corrente.

### 7.5 Transferências
- **[REGRA DE NEGÓCIO]** Muda as duas contas, **não** muda o consolidado, **não** é receita nem despesa, não tem categoria nem método, nasce efetiva. Origem ≠ destino.
- **[DECISÃO VISUAL]** Ícone ⇄, cor neutra, valor sem sinal, subtítulo "Origem → Destino"; aparecem em "Todas" no Extrato, não em "Despesas"/"Receitas".

### 7.6 Contas arquivadas e excluídas
- **[REGRA DE NEGÓCIO]** Arquivada: fora do consolidado e das opções de **novas** transações; histórico, saldo e relatórios continuam. Conta padrão não pode ser arquivada nem excluída.
- **[REGRA DE NEGÓCIO]** Excluir só sem movimentações (inclusive canceladas); exclusão é **lógica** (marca, não apaga).
- **[DECISÃO VISUAL]** Seção "Arquivadas" separada; sufixos "(arquivada)"/"(excluída)" em nomes no histórico e nos filtros; edição mantém o item arquivado já escolhido.

### 7.7 Categorias e métodos arquivados
- **[REGRA DE NEGÓCIO]** Arquivados somem dos seletores de novas transações; o histórico continua mostrando o nome. Excluir só sem vínculos (transações, compromissos, limites). "Outros" (despesa e receita) é reserva: não arquiva nem exclui. O **tipo** de uma categoria nunca muda.
- **[REGRA DE NEGÓCIO]** Nomes únicos após normalizar (sem acento, minúsculas, espaços), por tipo.
- **[DECISÃO VISUAL]** Selos "Reserva"/"Padrão"/"Arquivada"; filtros do Extrato ainda listam arquivados (marcados), porque o histórico existe.

### 7.8 Contas a pagar e a receber
- **[REGRA DE NEGÓCIO]** Compromisso **não é transação**; cada pagamento/recebimento é uma **transação efetiva ligada** (é ela que muda o saldo e aparece no Extrato).
- **[REGRA DE NEGÓCIO]** Pendente = total − soma das liquidações efetivas (mín. 0; 0 se cancelado). Situação derivada: cancelado · quitado · atrasado (vencimento < hoje e algo pendente) · pendente.
- **[REGRA DE NEGÓCIO]** Sem juros/multa; mudar vencimento não desfaz pagamentos; total não pode ficar abaixo do já pago; excluir só sem liquidações; "cancelar restante" só se parcial.
- **[DECISÃO VISUAL]** "Próximas" = vencem de hoje até +7 dias; "atrasadas" contadas à parte e cada conta conta uma vez.

### 7.9 Pagamentos parciais
- **[REGRA DE NEGÓCIO]** Várias liquidações, em contas diferentes, com datas passadas permitidas. Acima do pendente: **bloqueado**, salvo escolha explícita de aumentar o total (atômico).
- **[DECISÃO VISUAL]** Valor padrão = pendente; conta padrão = prevista; histórico de pagamentos no detalhe.

### 7.10 Limites e alertas
- **[REGRA DE NEGÓCIO]** Orçamento geral (todas as despesas) e por categoria de despesa, mensais, independentes; consumo = despesas **efetivas** do mês (calculado, nunca gravado); passar do limite é permitido; patamares 80/90/100% avisados uma vez por mês por limite; sobra não acumula.
- **[DECISÃO VISUAL]** Situação textual: normal (< 80%) · "Perto do limite" (≥ 80%) · "Limite atingido" (= 100%) · "Excedido em R$ X" (> 100%). Barra e texto vermelhos a partir de 80%. Percentual exibido = piso (63,9% → 63%).

### 7.11 Relatórios por período
- **[REGRA DE NEGÓCIO]** Períodos: mês atual; 3 meses (atual + 2 anteriores); Ano (janeiro até o mês atual). Só efetivas; transferências e saldo inicial fora. Planejado mostrado à parte, nunca somado.
- **[REGRA DE NEGÓCIO]** Comparação: diferença absoluta e %; base zero → "sem base de comparação". Ano × mesmos meses do ano anterior.
- **[DECISÃO VISUAL]** Até 5 categorias + "Outras"; percentuais inteiros somando 100; cor fixa por categoria; vermelho quando despesa sobe ou receita cai.

### 7.12 Transações duplicadas
- **[REGRA DE NEGÓCIO]** "Possível duplicata" = mesmo tipo + mesmo valor + data a até 1 dia de distância, ignorando canceladas e a própria transação editada. **Não bloqueia** (duas compras iguais acontecem).
- **[DECISÃO VISUAL]** Diálogo com a transação existente descrita ("Já existe "Mercado" de R$ 89,90 em 11 de novembro de 2026.") e "Salvar mesmo assim".
- **Prevenção técnica de duplicação acidental** (distinta do aviso): id gerado uma vez por formulário; repetir após erro de rede regrava o mesmo registro.

### 7.13 Saldo negativo
- **[REGRA DE NEGÓCIO]** Permitido. Após salvar uma despesa/transferência efetiva que deixa a conta (de origem) negativa: aviso "Atenção: Carteira ficou com saldo negativo (-R$ 50,00)." — **não bloqueia**.
- **[DECISÃO VISUAL]** Na lista de contas: valor vermelho + selo "Saldo negativo".

### 7.14 Integridade dos dados
- **[REGRA DE NEGÓCIO]** Se **qualquer** registro usado num cálculo for inválido (valor não inteiro, data malformada, conta inexistente…), o cálculo é **interrompido** — nunca vira zero em silêncio.
- **[DECISÃO VISUAL]** "Encontramos dados inválidos em N registro(s). Os valores não foram calculados para não exibir um resultado incorreto." + caminho para corrigir (Extrato). No Extrato, registros inválidos **continuam visíveis** para serem corrigidos.

### 7.15 Privacidade dos valores
- **[DECISÃO VISUAL]** É **só exibição**: valores reais, cálculos e dados no servidor não mudam. Não substitui o PIN. Estado temporário.

### 7.16 O que é decisão visual × regra obrigatória (síntese)

| Tema | Regra de negócio (FINORA) | Decisão visual (FINORA) |
|---|---|---|
| Efetivo × planejado | Só efetivo conta | Selos, linha "Planejado, fora dos totais" |
| Atraso | Derivado da data | Selo laranja "Atrasada"/"Atrasado" |
| Transferência | Não é receita/despesa | Cor neutra, sem sinal |
| Arquivado | Fora de novas escolhas e do consolidado | Seção separada, sufixo no nome |
| Duplicata | Critério tipo+valor+±1 dia | Diálogo não bloqueante |
| Saldo negativo | Permitido | Aviso pós-salvar + selo |
| Limite | Pode ultrapassar | 80% vira vermelho + texto |
| Dinheiro | Centavos inteiros | Máscara + fonte auto-ajustável |
| Integridade | Interrompe cálculo | Aviso + nenhum número |

---

## 8. Padrões de responsividade

### 8.1 Comportamento real do FINORA **[IMPLEMENTADO]**

| Aspecto | O que o FINORA faz |
|---|---|
| Estratégia | **Mobile-first, coluna única.** Não há breakpoints. |
| Web/desktop | A **mesma interface mobile**, centralizada com **largura máxima de 480 px** (`larguraMaxima`). Folhas inferiores também limitadas a 480. A barra de abas inferior ocupa a largura toda da janela. |
| Larguras testadas | 320, 375, 390 e 1280 px na web (Playwright): sem rolagem horizontal, sem erros de console, todo controle com nome acessível. |
| Valores grandes | Fonte reduz até caber (mín. 14); se nem assim, cards lado a lado **empilham**. Valor nunca cortado. |
| Textos longos | Descrições até 2–3 linhas; botões quebram linha; linhas rótulo/valor quebram alinhando à direita; chips quebram em várias linhas (`flexWrap`). |
| Listas | Itens com altura mínima e conteúdo flexível; em 320 px a descrição do item do extrato fica estreita (limitação registrada). |
| Gráfico de barras | Largura das barras calculada pela largura disponível (4–18 px); rótulo do eixo vira só a inicial em colunas < 26 px. |
| Rosca | Tamanho fixo de 150 px, centralizada. |
| Teclado (mobile) | Rolagem automática para o campo; arrastar fecha o teclado; salvar fecha o teclado antes dos diálogos; abrir seletor fecha o teclado. |
| Área segura | Respeita notch/indicador; a tela de bloqueio usa área segura completa + rolagem. |
| Recursos de hardware na web | Escondidos (Vibração, Privacidade por chacoalhar, câmera) ou desabilitados com explicação (desbloqueio pelo aparelho: "Disponível só no iPhone."). Nunca quebram. |

### 8.2 Sugestões de adaptação para o produto web de destino **[ADAPTÁVEL À WEB]**

> Estas são **recomendações**, não comportamento do FINORA.

| Largura | Navegação | Layout do conteúdo | Listas de transações | Formulários | Seletores / filtros |
|---|---|---|---|---|---|
| **Celular** (< 640) | Barra inferior de 4–5 itens (como o FINORA) ou menu compacto; ação "Adicionar" em destaque. | Coluna única, margem 16–24. Card de destaque no topo. | Linhas tipo `ItemTransacao`. | Uma coluna, botões de largura total. | Folha inferior (bottom sheet). |
| **Tablet** (640–1024) | Barra lateral recolhida (só ícones) ou superior. | 2 colunas para cards de resumo; conteúdo até ~720–840. | Linhas com mais metadados visíveis. | Uma coluna centralizada ou duas para campos curtos (valor + data). | Folha lateral (drawer) ou popover. |
| **Desktop** (1024–1440) | **Sidebar fixa** com as seções (Início, Extrato, Metas, Contas, Relatórios, Ajustes) + botão primário "Nova transação" no topo. | Grade de cards no dashboard (saldo + receitas + despesas lado a lado; "Onde você gastou" e "Contas a pagar" em colunas). | **Tabela** com colunas (Data, Descrição, Categoria, Conta, Método, Situação, Valor alinhado à direita), cabeçalhos ordenáveis, linha clicável. | Modal ou drawer lateral para criar/editar sem perder o contexto da lista; duas colunas; botões à direita. | Barra de filtros horizontal acima da tabela + chips de filtros ativos; painel avançado em drawer. |
| **Telas largas** (> 1440) | Igual ao desktop. | Limitar a largura útil (~1200–1320) e usar painéis laterais (ex.: detalhe da transação à direita da lista — layout mestre/detalhe). | Tabela + painel de detalhe. | Drawer lateral. | Filtros persistentes em coluna lateral. |

**Gráficos responsivos:** manter a regra do FINORA de **legenda com totais em texto** e lista acessível; em desktop, rosca + lista lado a lado; barras com largura proporcional e tooltip ao passar o mouse (ausente no FINORA). Eixo com rótulos curtos e abreviação automática.

**Teclado e mouse:**
- Ordem de tabulação seguindo a ordem visual; foco **visível** (o FINORA usa borda `#007A6B` em campos — estender a botões, chips e linhas clicáveis).
- `Esc` fecha modais/drawers e devolve o foco ao elemento que abriu; foco preso dentro do modal.
- Atalhos opcionais (ex.: `N` nova transação, `/` busca) — não existem no FINORA.
- Estados `:hover` sutis (o FINORA só tem "pressionado" por opacidade).
- Alvos de 44 px também no toque web (o `hitSlop` do FINORA não vale na web).

---

## 9. Segurança, privacidade e acessibilidade

### 9.1 Autenticação
- **[IMPLEMENTADO]** Nome de usuário + senha (internamente vira um identificador com domínio reservado `.invalid`; nenhum e-mail é coletado nem enviado). Senha mínima de 6; guardada só pelo provedor de autenticação.
- **[IMPLEMENTADO]** Mensagem de erro **única** para usuário inexistente/senha errada/formato inválido (não enumera contas). O cadastro precisa dizer "já em uso" (limitação inerente a nomes únicos).
- **[IMPLEMENTADO]** Sem recuperação de senha pelo app — **avisado no cadastro**. Num produto real isso exigiria e-mail/telefone verificado.
- **[IMPLEMENTADO]** "Sair da conta" sempre com confirmação.
- **[IMPLEMENTADO]** Ações sensíveis (ativar/alterar/desativar PIN, mudar tempo) exigem **reautenticação com a senha**, válida por 5 minutos, conferida também no servidor.
- **Por que gera confiança:** o usuário vê que ações perigosas pedem a senha de novo; erros não vazam informação; o aviso antecipado evita surpresa.

### 9.2 Bloqueio de sessão
- **[IMPLEMENTADO]** PIN 4–6 dígitos (hash com salt), mesmo PIN em todos os aparelhos; tempo de bloqueio Imediato/1/5/15 min.
- **[IMPLEMENTADO]** **Nenhum dado aparece antes da decisão de bloqueio:** tela neutra "Verificando o acesso…" enquanto o perfil carrega; sem internet e com marca local de proteção ativa, **bloqueia** (falha fechada). Ao bloquear, a interface com dados é **desmontada** (formulário não salvo se perde — custo aceito).
- **[IMPLEMENTADO]** Tentativas: 5 erros → espera de 30 s (contagem regressiva); 10 → só pela senha.
- **[IMPLEMENTADO]** O bloqueio **nunca prende o dono**: "Esqueci o PIN" e "Sair da conta" sempre visíveis.
- **[IMPLEMENTADO]** Logo após entrar com senha, não pede PIN (a senha vale mais).
- **[MOBILE]** Desbloqueio pelo código do aparelho; só a ida para segundo plano conta tempo (Central de Controle, seletor de fotos e o próprio pedido de código não bloqueiam); miniatura do alternador desfocada/coberta.
- **Limitações documentadas pelo próprio projeto:** o PIN protege a **interface**, não os dados (protegidos pelo login e pelas regras do servidor); o contador de tentativas é cooperativo (não há conferência do PIN no servidor); PIN curto não resiste a força bruta por quem já tem a sessão — por isso o aviso "Não use o PIN do banco ou do cartão".
- **Na web:** o bloqueio por PIN funciona; não há desbloqueio pelo aparelho. Para um produto web, o equivalente mais comum é **expiração de sessão por inatividade** + reautenticação — ver 12.

### 9.3 Privacidade de valores
- **[IMPLEMENTADO]** Estado global único (`oculto`); todas as formatações de dinheiro passam por funções que o respeitam: `brl()` → "R$ •••••" e `falado()` → "valor oculto" para leitor de tela.
- **Abrangência:** telas de consulta, rótulos acessíveis, total no centro da rosca, alertas de orçamento (sem valores). **Mantém** sinais, percentuais e proporções gráficas. **Não oculta** campos de digitação nem confirmações logo após salvar (decisão).
- **Por que gera confiança:** o usuário pode abrir o app em público, compartilhar a tela ou apresentar sem expor números, com um toque. **[ADAPTÁVEL À WEB]** — especialmente útil em compartilhamento de tela; considerar persistir a preferência por sessão.

### 9.4 Confirmação de ações destrutivas
| Ação | Confirmação | Texto explica a consequência? |
|---|---|---|
| Excluir transação | Sim | "será apagada definitivamente" |
| Cancelar transação | Sim | "continua no extrato, riscada, e deixa de contar no saldo" |
| Arquivar/Reativar conta, categoria, método | Sim | efeito no consolidado/novas transações e no histórico |
| Excluir conta/categoria/método/compromisso/limite | Sim | e, se houver vínculos, **oferece arquivar** em vez de excluir |
| Cancelar restante do compromisso | Sim | mostra quanto deixa de ser cobrado e o que já foi pago |
| Desativar proteção | Sim | "Seus dados não são alterados." |
| Sair da conta | Sim | "Você precisará entrar de novo…" |
| Carregar/apagar dados de exemplo | Sim | o que será criado/apagado e o que é preservado |

Padrão do texto: **título = verbo da ação**; **mensagem = consequência concreta, com o nome do item**; **botão = o mesmo verbo** ("Excluir", "Arquivar", "Cancelar transação"). Botões destrutivos vêm por último e na variante "perigo".

### 9.5 Prevenção de duplicatas
- Aviso de possível duplicata (regra de semelhança, não bloqueante) + id fixo por formulário (reenvio idempotente) + mensagem de prazo esgotado que orienta: "O servidor demorou a responder e não foi possível confirmar a gravação. Confira o extrato; tentar de novo não duplica."

### 9.6 Avisos financeiros
- Saldo negativo (pós-salvar), possível duplicata (pré-salvar), limite 80/90/100% (assíncrono, uma vez), pagamento acima do pendente (bloqueia com alternativa explícita), pagamentos somando mais que o total (aviso no detalhe), dados inválidos (bloqueia o cálculo). **Nenhum aviso informativo impede o usuário de registrar a realidade**, exceto quando registrar quebraria a consistência (acima do pendente, total abaixo do já pago).

### 9.7 Feedback de operações
- **Carregando:** indicador no botão (inativo) ou na área de conteúdo.
- **Sucesso:** diálogo curto com título no particípio + detalhe concreto ("Conta criada — Nubank está pronta para usar.", "Limite criado — Lazer: R$ 300,00 por mês."). Em seguida, navegação para onde o resultado é visível (Extrato, lista anterior).
- **Erro:** faixa vermelha acima do botão, mantendo o formulário preenchido; mensagens específicas por causa (sem conexão / demora / recusado / alterado em outro aparelho / não existe mais).

### 9.8 Tratamento de erros (mensagens-modelo)
- Leitura: "Sem conexão com o servidor. Os dados aparecem quando a internet voltar." · "Sem permissão para ler seus dados. Saia e entre de novo." · "Não foi possível carregar seus dados."
- Gravação: "Sem conexão com o servidor. Nada foi gravado — tente de novo quando a internet voltar." · "O servidor recusou a gravação: algum dado é inválido ou não pertence à sua conta. Nada foi gravado." · "Esta transação foi alterada em outro aparelho. Confira os dados e tente de novo." · "Esta transação não existe mais (foi excluída em outro aparelho)."
- Princípio: **dizer o que aconteceu com os dados** ("Nada foi gravado", "tentar de novo não duplica").

### 9.9 Estados de rede e sincronização
- **[IMPLEMENTADO]** Dados em tempo real (escuta contínua); alterações de outro aparelho aparecem sozinhas; telas de edição tratam "sumiu" e "mudou" com mensagens específicas.
- **[IMPLEMENTADO]** Prazo de 15 s por gravação e 20 s para preparar a conta.
- **Não há:** indicador global de "offline", fila offline, "última sincronização às…", nem atualização otimista explícita. Ver 11 e 12.

### 9.10 Acessibilidade **[IMPLEMENTADO]**
- **Contraste:** meta 4,5:1 em texto; cores de texto escurecidas (tabela em 3.2). Exceção consciente: placeholder (~2,25:1).
- **Não depender de cor:** sinais "+/−", selos textuais, situação de limite em texto, ícone de erro junto da mensagem, valores e % em texto nos gráficos.
- **Leitor de tela:** rótulos compostos por linha (um anúncio por item), ícones decorativos escondidos, cabeçalhos com papel de cabeçalho, regiões "polite" para erros, contador de resultados e progresso do scanner; gráficos com descrição por mês; rosca escondida + lista acessível; "valor oculto" no modo privacidade.
- **Papéis e estados:** botão, link, `switch` (checked), `radio`/`radiogroup` (checked), `progressbar` (valor), `expanded` em itens expansíveis, `selected`/`pressed` em chips, `disabled`/`busy` em botões.
- **Alvos de toque:** 44 px em setas, "Voltar", links de texto, olho, cores/ícones e linhas de relatório (também na web, por altura mínima com margens negativas para não mudar o visual). Exceção: chips (34 px na web).
- **Texto:** rótulos de aba 11 px (protótipo tinha 10); texto mínimo geral 12; selos 10 px.
- **Não verificado / ausente:** escala de fonte do sistema (Dynamic Type/zoom de texto) não foi documentada como testada; foco preso e `Esc` nos modais da web não foram verificados no código; não há modo escuro nem alto contraste.

---

## 10. Decisões técnicas

Relevantes para entender **por que** a interface se comporta como se comporta. **Não implicam** que o projeto de destino deva usar as mesmas tecnologias.

| Decisão | Efeito na UX |
|---|---|
| React Native + Expo + `react-native-web` (uma base para iPhone e web) | A web herdou a interface mobile (coluna de 480 px). |
| Banco em nuvem com escuta em tempo real | Atualização automática entre aparelhos; estados "carregando"/"erro de leitura" em toda tela. |
| Saldos e totais **derivados**, nunca armazenados | Editar uma transação antiga atualiza tudo; nenhum "saldo desatualizado". |
| Regras de negócio em **funções puras** separadas da interface, com testes (≈ 800 testes automatizados) | Mesmo cálculo em todas as telas; telas só apresentam. |
| Validação em camadas: formulário (mensagens por campo) → integridade/referências (antes de gravar) → regras do servidor | Mensagens amigáveis primeiro; servidor como garantia final. |
| `ErroIntegridade` interrompe cálculos | Telas mostram aviso em vez de número errado. |
| Gravações compostas atômicas (ex.: pagar + aumentar total) e com conferência de estado (concorrência) | "Alterada em outro aparelho" em vez de sobrescrever. |
| Id gerado no cliente uma vez por formulário | Reenvio não duplica. |
| Formatação de moeda feita à mão (não `Intl`) | Resultado idêntico em todas as plataformas. |
| Tema centralizado num arquivo | Identidade visual consistente; mudança em um lugar. |
| Gráficos desenhados à mão (sem biblioteca de gráficos) | Controle total de acessibilidade e cores; sem tooltips/zoom. |
| Contexto global só para sessão, bloqueio, privacidade e modo demonstração | Privacidade e bloqueio atravessam todas as telas. |
| Fila única de diálogos do sistema | Nunca dois diálogos sobrepostos; ordem previsível. |
| OCR via servidor intermediário que valida o login e limita uso; chave do serviço nunca no app | Mensagens específicas de limite/sessão/serviço; aviso de privacidade antes do envio. |
| Imagem do comprovante reduzida no aparelho e descartada | Privacidade; progresso "Preparando a imagem…". |

---

## 11. Análise crítica

### 11.1 Melhores decisões de UX/UI (com evidência)
1. **Honestidade dos números** — carregando ≠ zero; erro de leitura ≠ vazio; dado inválido ≠ número (`Dashboard.js`, `Contas.js`, `Relatorios.js`, `regras/integridade.js`). Em finanças, isso é a base da confiança.
2. **Cor + texto + sinal** — `ItemTransacao` e cards de limite nunca dependem só de cor.
3. **Contraste corrigido sobre o protótipo** — tokens separados para texto (`receitaTexto`, `despesaTexto`, `textoSuave`).
4. **Estados vazios contextuais com ação de recuperação** — principalmente no Extrato ("Procurar em todos os meses").
5. **Filtros com contagem antes de aplicar** e chips removíveis — evita "filtro no escuro" (`FiltrosModal.js`).
6. **Drill-down relatório → extrato** com exatamente as transações que formam o número (`paramsDoExtrato`).
7. **Fricção proporcional** — confirmação só em ações destrutivas; avisos não bloqueantes para situações legítimas (duplicata, saldo negativo, limite); bloqueio com alternativa explícita onde a consistência exige (pagar acima do pendente).
8. **Exclusão segura** — com histórico, o app oferece **arquivar** no lugar de excluir.
9. **Valores que nunca são cortados** — fonte auto-ajustável + empilhamento.
10. **OCR que não inventa** e marca o que não leu.
11. **Privacidade de valores** abrangente (inclusive leitor de tela e alertas).
12. **Seletores que escondem decisões inúteis** — o campo Conta só aparece com 2+ contas; Pix e Carteira pré-selecionados.
13. **Microcopy explicativa no ponto de decisão** — saldo inicial, transferência, arquivamento, limites ("Passar do limite é permitido…").

### 11.2 O que torna a interface intuitiva
- Toda tela tem **título + subtítulo** que dizem para que ela serve.
- **Um destaque por tela** (card escuro) e hierarquia tipográfica curta.
- Vocabulário do usuário ("Contas a pagar", "Onde você gastou", "Perto do limite"), não do sistema.
- Defaults inteligentes (hoje, conta padrão, Pix, valor pendente, mês atual).
- Feedback imediato e mensagens que dizem **o que aconteceu com os dados**.

### 11.3 Componentes com maior potencial de reutilização
`Valor` + privacidade · `ItemTransacao` · `CampoValor` · `Card` escuro de destaque · `Aviso` · `EstadoVazio` · `Chip` (com papéis corretos) · `BarraProgresso` com texto de situação · painel de filtros com rascunho · gráficos com legenda numérica.

### 11.4 Limitações do design atual
1. **Web = celular esticado:** largura máxima de 480 e barra de abas inferior também no desktop (`tema.js`, `Abas.js`). Desperdiça espaço e não usa padrões de desktop (tabela, sidebar, mestre/detalhe).
2. **Diálogos nativos para tudo:** sucesso, erro de fluxo e confirmação usam `Alert`/`window.alert`/`window.confirm` (`avisosNativos.js`). Na web: visual do navegador (fora da identidade), bloqueante, e **o texto do botão de ação se perde** ("Salvar mesmo assim", "Excluir" viram "OK").
3. **Sucesso exige toque em "OK"** — um toast/snackbar não bloqueante seria mais leve; a fila de diálogos existe justamente porque os diálogos se acumulavam.
4. **`CampoData` só dia a dia** — registrar algo de 3 meses atrás exige ~90 toques. Sem calendário, sem digitação.
5. **"Mostrar todas" mostra só 3** recentes no Início (`Dashboard.js`) — rótulo promete mais do que entrega; não há link para o Extrato filtrado.
6. **Lista do Extrato não é virtualizada nem paginada** (renderiza todos os itens num `ScrollView`); com histórico grande, risco de desempenho.
7. **Ambiguidade de "conta"** — "Contas" (bancárias) e "Contas a pagar e a receber" (compromissos) usam a mesma palavra; o formulário de compromisso chega a se chamar "Editar conta" e o botão "Adicionar conta".
8. **Chips com 34 px na web** (alvo menor que 44 fora do toque nativo).
9. **Placeholder com contraste baixo** (~2,25:1).
10. **Sem modo escuro, sem indicador offline, sem "última atualização"**.
11. **Excluir transação é definitivo e sem desfazer** (apenas confirmação).
12. **Bloqueio desmonta a interface** — formulário não salvo se perde ao bloquear (aceito por segurança, mas frustrante com tempo "Imediato").
13. **Gráficos sem interação de leitura** (sem tooltip/valor ao tocar na barra) — os valores só existem na legenda e no leitor de tela.
14. **Variação do saldo vs. mês anterior** pode confundir (compara saldo, não fluxo do mês); o texto ajuda, mas não explica a base.
15. **Inconsistência de método** — opcional no formulário manual, obrigatório na revisão do OCR.
16. **Cores das categorias se repetem** a partir da 8ª (paleta de 7).
17. **Sem busca nos seletores** — listas longas de categorias exigem rolagem.

### 11.5 Riscos de usabilidade ainda existentes
- Usuário salvar como "Planejada" sem querer e não entender por que o saldo não mudou (o selo ajuda, mas o card de saldo não sinaliza).
- Usuário procurar uma transação antiga e o Extrato abrir sempre no mês atual (mitigado pelo estado vazio).
- Perda de senha sem recuperação.
- Diálogo de duplicata na web com "OK/Cancelar" genéricos pode levar a erro.
- Em telas de 320 px, descrição espremida nos itens do extrato.

### 11.6 Padrões mobile que NÃO devem ser copiados diretamente para a web
| Padrão do FINORA | Por que não | Alternativa web |
|---|---|---|
| Coluna de 480 px no desktop | Desperdiça espaço; esconde informação | Grade responsiva, tabela, mestre/detalhe |
| Barra de abas inferior em telas largas | Fora do padrão desktop | Sidebar ou navegação superior |
| Folha inferior para seletores | Distância grande do mouse | Combobox/popover ancorado |
| Botões de largura total | Linhas de leitura longas no desktop | Botões com largura automática, alinhados |
| `hitSlop` para ampliar alvo | Não funciona na web | Padding/altura mínima reais |
| Data só por setas | Ineficiente com teclado/mouse | Date picker + digitação |
| `window.alert/confirm` | Fora da identidade, bloqueante, perde rótulos | Modal próprio acessível + toast |
| Chacoalhar, vibração, código do aparelho, capa do alternador | Inexistem no navegador | Atalho/ícone de privacidade; expiração de sessão |
| "Arrastar fecha o teclado" | Não se aplica | — |
| Pressionado só por opacidade | Falta `:hover`/`:focus-visible` | Estados de hover e foco visíveis |

### 11.7 Oportunidades de simplificação
- Unificar "linha de configuração", "linha de lista com selos" e "atalho" num único componente de linha com slots (esquerda/meio/direita).
- Unificar os vários "selos" (10, 12 px, variações de cor) num componente `Badge` com variantes (neutro, alerta, perigo, sucesso).
- Substituir diálogos de sucesso por **toast** e reservar o modal para confirmações.
- Trocar "Mostrar todas" (3 itens) por "Ver no extrato" que abre o Extrato filtrado.
- Renomear "Contas a pagar e a receber" para algo sem a palavra "conta" (ex.: "Compromissos", "Vencimentos").

### 11.8 Melhorias interessantes para um produto financeiro já publicado
- Desfazer (undo) após excluir/cancelar, via toast.
- Indicador de conectividade/sincronização e "atualizado agora".
- Edição em linha (inline) e ações em lote na tabela de transações (desktop).
- Busca com filtros salvos e período personalizado (planejados no FINORA, não implementados).
- Exportação CSV/PDF (planejada, não implementada).
- Tooltips nos gráficos; comparação mês a mês por categoria.
- Modo escuro com os mesmos pares fundo/texto validados por contraste.
- Persistir a preferência de privacidade por sessão.
- Recuperação de conta verificada (e-mail/telefone) — necessidade apontada pelo próprio projeto.

---

## 12. Recomendações de adaptação para sistemas web

> Orientações para o Codex aplicar **no projeto de destino**, sempre respeitando a arquitetura, o design system e as regras de negócio que já existem lá. Priorize por impacto/risco.

### Prioridade alta (confiança e clareza)
1. **Estados honestos:** nenhum valor "0" enquanto carrega; erro de leitura nunca vira "nenhum item"; dado inconsistente → aviso, não número.
2. **Componente monetário único** com formatação BRL consistente e suporte a privacidade (incluindo `aria-label` "valor oculto").
3. **Cor + sinal + texto** em toda transação e estado (ver `ItemTransacao`, 5.9).
4. **Pares de cor marca/texto** com contraste ≥ 4,5:1 para receita, despesa, alerta.
5. **Confirmação destrutiva com verbo e consequência** em modal próprio (não `window.confirm`), botão destrutivo por último; oferecer **arquivar** quando excluir apagaria histórico (se o domínio do destino permitir).
6. **Feedback de gravação** que diz o que aconteceu com os dados; envio idempotente; botão em estado "carregando".

### Prioridade média (eficiência)
7. **Filtros com prévia de resultados** + chips de filtros ativos removíveis + estados vazios contextuais com ação.
8. **Drill-down** de relatórios para a lista filtrada.
9. **Máscara de moeda em centavos** no campo de valor.
10. **Defaults inteligentes** e campos que só aparecem quando há escolha real.
11. **Rótulos relativos de data** ("Hoje •", "Ontem •") + date picker real.
12. **Avisos não bloqueantes** (duplicata, saldo negativo, limite) — se fizerem sentido no domínio do destino.

### Prioridade de layout web
13. Breakpoints com sidebar (desktop) e navegação inferior (celular); conteúdo com largura máxima ~1200–1320 em telas largas.
14. Extrato como **tabela** no desktop e **lista de cards** no celular, com a mesma informação.
15. Criar/editar em **drawer lateral** no desktop, tela cheia no celular.
16. Gráficos com legenda numérica em texto, alternativa acessível e tooltip.

### O que **não** fazer
- Não copiar tokens, textos ou fluxos do FINORA por cima do design system existente sem comparação.
- Não importar regras financeiras do FINORA (ex.: "transferência não é receita", "saldo negativo permitido", critério de duplicata, patamares 80/90/100) sem validar com o negócio do destino.
- Não introduzir React Native, Expo, Firebase ou qualquer dependência citada aqui só por causa deste documento.

---

## 13. Glossário de termos e componentes

| Termo | Significado no FINORA |
|---|---|
| **Efetiva** | Transação que já aconteceu; afeta saldo, totais, limites e relatórios. |
| **Planejada** | Transação prevista; não afeta nada até ser efetivada. |
| **Atrasada** | Planejada com data anterior a hoje (derivada, não gravada). |
| **Cancelada** | Mantida no histórico (riscada), não conta em nada. |
| **Efetivar** | Transformar planejada em efetiva, revisando data real, valor e conta. |
| **Transferência** | Movimento entre duas contas do usuário; não é receita nem despesa. |
| **Conta** | Conta financeira (Carteira, banco, poupança). |
| **Conta padrão / Carteira** | Conta criada automaticamente; não pode ser arquivada nem excluída. |
| **Saldo inicial** | Ajuste de abertura da conta; não é receita. |
| **Saldo consolidado** | Soma das contas ativas. |
| **Arquivar** | Tirar de novas escolhas (e do consolidado, no caso de contas) mantendo histórico. |
| **Exclusão lógica** | Conta marcada como excluída, mas mantida para o histórico. |
| **Compromisso** | "Conta a pagar" ou "conta a receber": valor total + vencimento; não é transação. |
| **Liquidação** | Pagamento/recebimento (parcial ou total) de um compromisso; gera uma transação efetiva ligada. |
| **Pendente** | Total do compromisso − liquidações efetivas. |
| **Quitado** | Compromisso com pendente zero. |
| **Cancelar restante** | Encerrar um compromisso parcialmente pago sem cobrar o resto. |
| **Limite / orçamento** | Teto mensal de despesas (geral ou por categoria). |
| **Patamar** | 80%, 90% ou 100% do limite, que gera alerta uma vez por mês. |
| **Categoria de reserva ("Outros")** | Categoria que não pode ser arquivada nem excluída. |
| **Método** | Forma de pagamento (Pix, Crédito, Débito, Dinheiro, Boleto, Transferência…), informativa. |
| **Possível duplicata** | Mesmo tipo + valor + data ±1 dia; gera aviso não bloqueante. |
| **Modo privacidade / valores ocultos** | Exibição "R$ •••••" em todo o app. |
| **Modo demonstração** | Ambiente de desenvolvimento sem banco, com dados fictícios e faixa de aviso. |
| **Dados de exemplo** | Dados fictícios marcados, carregáveis/apagáveis numa conta real. |
| **Drill-down** | Abrir o Extrato filtrado a partir de um número do relatório. |
| **Integridade** | Conferência de todos os dados antes de calcular; falha interrompe o cálculo. |
| **Tela** | Moldura padrão (marca/voltar, título, subtítulo, conteúdo). |
| **Card escuro** | Superfície `#102D42` de destaque do número principal da tela. |
| **Aviso** | Faixa inline de erro/sucesso/info. |
| **Estado vazio** | Ilustração + título + mensagem + ação quando não há dados. |
| **Chip** | Pílula de filtro/escolha (34 px). |
| **Selo** | Pílula pequena de estado ("Planejada", "Atrasado", "Padrão"). |
| **Seletor** | Campo que abre uma lista de opções (folha inferior). |
| **Folha inferior** | Modal ancorado na base da tela (bottom sheet). |
| **Item de transação** | Linha do extrato com ícone de tipo, descrição, detalhes, selo e valor. |
| **Linha rótulo/valor** | Par "Data — 12 de novembro de 2026" nos detalhes. |

---

## 14. Checklist para o Codex avaliar o projeto de destino

Use como roteiro de auditoria **antes** de propor mudanças. Para cada item, registre: existe? como? problema? proposta (respeitando a arquitetura do destino)?

### Design system
- [ ] Existe um arquivo/módulo central de tokens (cores, espaços, raios, tipografia)? Componentes usam valores soltos?
- [ ] Cores semânticas (receita, despesa, alerta, info) têm versão de **texto** com contraste ≥ 4,5:1 medido?
- [ ] Escala de espaçamento consistente (ex.: múltiplos de 4)? Quantos raios diferentes existem?
- [ ] Hierarquia tipográfica curta (título, seção, corpo, rótulo, pequeno, valores)?
- [ ] Existe um destaque visual claro para o número principal de cada tela?
- [ ] Estados de interação definidos: hover, foco visível, pressionado, selecionado, desabilitado, carregando, erro?

### Dinheiro e dados
- [ ] Todo valor monetário passa por **um** componente/função de formatação?
- [ ] Valores grandes cabem sem corte em telas estreitas?
- [ ] Receita/despesa distinguidas por cor **e** sinal **e/ou** texto?
- [ ] Estados "carregando" nunca exibem zero? Erros nunca exibem "vazio"?
- [ ] Há tratamento visível para dados inconsistentes?

### Navegação e layout
- [ ] Navegação adequada por largura (inferior no celular, lateral/superior no desktop)?
- [ ] Conteúdo aproveita telas largas (grade, tabela, mestre/detalhe) sem linhas de leitura excessivas?
- [ ] Listas longas são paginadas ou virtualizadas?
- [ ] Criar/editar preserva o contexto da lista no desktop?

### Formulários
- [ ] Campo de moeda com máscara e sem ambiguidade de separador?
- [ ] Rótulo sempre visível (não só placeholder)? Placeholder com contraste aceitável?
- [ ] Erros por campo com ícone + texto, anunciados ao leitor de tela? Erro geral perto do botão?
- [ ] Defaults úteis (hoje, conta mais usada) e campos condicionais quando só há uma opção?
- [ ] Seletor de data permite digitar e navegar meses?
- [ ] Envio idempotente (reenvio após falha não duplica)? Botão com estado carregando?

### Feedback e erros
- [ ] Sucesso comunicado sem bloquear (toast) e com opção de desfazer em ações destrutivas?
- [ ] Mensagens de erro dizem o que aconteceu com os dados?
- [ ] Confirmações destrutivas em modal próprio com verbo, consequência e nome do item?
- [ ] Alternativa a excluir (arquivar) quando há histórico?
- [ ] Avisos não bloqueantes para situações legítimas (duplicata, saldo negativo, limite)?

### Filtros, busca e relatórios
- [ ] Filtros mostram quantos resultados vão aparecer antes de aplicar?
- [ ] Filtros ativos visíveis e removíveis individualmente?
- [ ] Estado vazio sugere a próxima ação (ampliar período, limpar filtros, adicionar)?
- [ ] Gráficos têm totais em texto, alternativa acessível e não dependem só de cor?
- [ ] Números de relatório levam à lista de itens que os compõem (drill-down)?
- [ ] Planejado/previsto separado do realizado (se o domínio tiver esse conceito)?

### Segurança e privacidade na interface
- [ ] Ações sensíveis pedem reautenticação?
- [ ] Mensagens de login não revelam se o usuário existe?
- [ ] Expiração de sessão por inatividade e tela de bloqueio sem dados por baixo?
- [ ] Existe modo de ocultar valores (útil em compartilhamento de tela)?
- [ ] Nenhum dado financeiro aparece antes da autenticação/autorização estar decidida?

### Acessibilidade
- [ ] Navegação completa por teclado, ordem de foco lógica, foco visível?
- [ ] Modais com foco preso, `Esc` fecha e foco retorna?
- [ ] Alvos de ≥ 44 px no toque?
- [ ] Papéis/estados ARIA corretos (switch, radio, tabs, expanded, progressbar)?
- [ ] Ícones decorativos ocultos; itens de lista com rótulo único e completo?
- [ ] Zoom de texto 200% sem quebra; contraste AA em todo texto?

### Rede e sincronização
- [ ] Indicador de offline/erro de conexão?
- [ ] Conflitos de edição concorrente tratados com mensagem clara?
- [ ] Prazo (timeout) com orientação ao usuário?

---

## Apêndice A — Fontes consultadas

**Documentos**
- `Projeto/ESPECIFICACAO_FINANCEIRO_REACT_NATIVE.md` — especificação consolidada (v1 × depois).
- `Projeto/docs/superpowers/specs/2026-11-05-finora-design.md` — documento de design (decisões, tokens do protótipo, regras 7.1–7.11).
- `Projeto/docs/superpowers/plans/2026-11-05-finora.md` — plano das 18 tarefas, registros de execução, revisões de interface e limitações.
- `Projeto/finora/README.md` — funcionalidades, tecnologias, próximos passos.
- `Projeto/finora/docs/imagens/` — 14 capturas (Início, receitas expandidas, privacidade, extrato oculto, extrato, nova transação, ler comprovante, metas, relatórios, contas a pagar, ajustes, segurança, contas, bloqueio) + GIF.

**Código (fonte de verdade)**
- Tema: `src/tema/tema.js`.
- Componentes: `src/componentes/` (`Tela`, `Card`, `Botao`, `Campo`, `CampoValor`, `CampoData`, `Chip`, `Seletor`, `Toggle`, `ItemTransacao`, `Valor`, `BarraProgresso`, `Aviso`, `EstadoVazio`, `GraficoBarras`, `GraficoRosca`, `CapaPrivacidade`, `Logo`, `apresentacao.js`, `graficos.js`).
- Navegação: `src/navegacao/Abas.js`, `RootNavigator.js`; `App.js`.
- Telas: `src/telas/**` (auth, inicio, extrato, transacao, contas, ajustes, compromissos, metas, relatorios, ocr, `PreparandoConta`, `ConfiguracaoPendente`).
- Contextos: `src/contexto/AuthContext.js`, `BloqueioContext.js`, `PrivacidadeContext.js`, `ModoDemoContext.js`.
- Regras: `src/regras/` (auth, bloqueio, cicloBloqueio, cadastros, chacoalho, compromissos, contas, duplicata, filtros, inicio, integridade, ocr, orcamentos, pin, privacidade, relatorios, saldos, seguranca, totais, transacoes).
- Apoio: `src/servicos/confirmar.js`, `informar.js`, `avisosNativos.js`, `vibrar.js`; `src/dados/useColecao.js`, `alertasOrcamento.js`, `padroes.js`, `transacoesRepo.js` (mensagens de erro); `src/utils/datas.js`, `dinheiro.js`, `texto.js`.

**Não consultados de propósito:** `.env`, configurações de projeto do banco, código e segredos do servidor de OCR (fora do escopo de UX; restrição de não tocar em configuração sensível).

---

## Apêndice B — Catálogo de mensagens da interface

Textos literais úteis como referência de tom (direto, em segunda pessoa implícita, dizendo consequência).

**Validação de formulário**
- "Informe um valor maior que zero." · "O valor máximo é R$ 999.999.999,99." · "Informe uma descrição." · "Use no máximo 60 caracteres." · "Escolha uma categoria." · "Escolha uma conta." · "Escolha a data." · "Data inválida."
- "Escolha a conta de origem." · "Escolha a conta de destino." · "Escolha uma conta de destino diferente da origem."
- "Informe o nome da conta." · "Já existe uma conta com esse nome." · "Já existe uma categoria de despesa com esse nome."
- "O total não pode ser menor que o já liquidado (R$ 400,00)."
- "Escolha uma categoria ou o orçamento geral." · "Essa categoria já tem um limite. Edite o limite existente."
- "Use de 4 a 6 números." · "Repita o PIN." · "Os PINs não conferem."

**Sucesso**
- "Transação salva" · "Transação atualizada" · "Transação efetivada" · "Transação cancelada" · "Transação excluída" · "Transferência feita" · "Conta criada" · "Conta arquivada" · "Categoria criada" · "Conta cadastrada" · "Pagamento registrado" · "Limite criado" · "Proteção ativada." · "PIN alterado."

**Avisos**
- "Atenção: Carteira ficou com saldo negativo (-R$ 50,00)."
- "Possível duplicata — Já existe "Mercado" de R$ 89,90 em 11 de novembro de 2026. Salvar mesmo assim?"
- "Lazer passou do limite: R$ 330,00 de R$ 300,00 (excedido em R$ 30,00)."
- "Encontramos dados inválidos em 2 registro(s). Os valores não foram calculados para não exibir um resultado incorreto."

**Estados vazios**
- "Nenhuma transação ainda — Suas receitas e despesas aparecem aqui, da mais recente para a mais antiga."
- "Nada encontrado em Novembro 2026 — Pode estar em outro mês. Procure em todos os meses ou ajuste a busca e os filtros."
- "Sem gastos neste mês — Quando você registrar despesas efetivas, as categorias em que mais gastou aparecem aqui."
- "Você precisa de duas contas — Para transferir, cadastre outra conta além da Carteira (banco, poupança…)."
- "Tudo já tem limite — O orçamento geral e todas as categorias de despesa ativas já têm limite. Toque num limite para mudar o valor."

**Explicações no ponto de decisão**
- "O saldo inicial é o que a conta já tinha ao ser cadastrada. Ele entra no saldo, mas não conta como receita."
- "A transferência muda o saldo das duas contas, mas não o total: não é receita nem despesa."
- "Soma das contas ativas. Transferências entre elas não mudam este total."
- "Passar do limite é permitido: você recebe um aviso ao chegar a 80%, 90% e 100% (uma vez por mês)."
- "O bloqueio protege o uso do app. Seus dados continuam protegidos pelo login da sua conta."
- "Guarde sua senha: como o FINORA não usa e-mail, não há recuperação de senha pelo app."



