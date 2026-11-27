# Finanças da Família — especificação de redesign mobile premium

**Data:** 13/11/2026. **Estado:** proposta para revisão; nenhuma implementação autorizada por este documento.  
**Base do aplicativo:** revisão `243b7642c54afe1e707d8e0e87fdaeab7ffe17f0`.  
**Direção definida pelo usuário:** evolução premium do visual atual, preservando verde e creme.  
**Alvo principal:** navegador mobile entre 320 e 430 CSS px; adaptação até 800 px. Desktop permanece como está.

## 1. Escopo, fontes e nível de evidência

Esta especificação define telas, componentes, navegação, estados e critérios de aceite para uma futura evolução mobile. A única entrega desta etapa é este arquivo Markdown. Não altera CSS, componentes, APIs, banco, migrações, infraestrutura, configurações sensíveis ou deploy. Também não autoriza commits, instalação de dependências ou trabalho em produção.

### 1.1 Fontes e precedência

1. **Código atual do Finanças da Família:** fonte de verdade para funcionalidade, validações, cálculos e permissões.
2. [Auditoria do sistema atual](AUDITORIA_SISTEMA_FINANCEIRO_ATUAL.md): inventário, achados A01–A19 e hipóteses V01–V12; evidência estática, não teste de produção.
3. [PRODUCT.md](../PRODUCT.md) e [DESIGN.md](../DESIGN.md): intenção, identidade e compromissos existentes.
4. [FINORA_REFERENCIA_UX_UI_PARA_CODEX.md](../FINORA_REFERENCIA_UX_UI_PARA_CODEX.md): referência externa fornecida na raiz do repositório, com 1.394 linhas no momento da leitura. O código e as capturas do FINORA não estão disponíveis nesta análise; afirmações sobre ele são atribuídas ao documento, não verificadas independentemente.

Foram relidos os componentes de shell, diálogo, resumo, transações e importação, os contratos financeiros, a leitura/cache e validações relevantes. Não houve execução do app, testes, captura visual, consulta a dados reais ou acesso à produção. Os wireframes são textuais e usam placeholders sem números financeiros pessoais.

### 1.2 Como interpretar as decisões

| Marca | Significado |
| --- | --- |
| **Atual** | Comportamento observado no código local |
| **Proposta M** | Mudança visual ou de interação exclusivamente na superfície mobile, a revisar antes de implementar |
| **Correção C** | Defeito ou confiabilidade de comportamento compartilhado; trabalho separado, não incluído automaticamente em M |
| **Investigação V** | Hipótese que precisa de reprodução/configuração adicional |
| **Fora de escopo F** | Nova capacidade financeira, infraestrutura ou alteração de regra que exige aprovação específica |

As escolhas abaixo são recomendações do autor desta especificação, não decisões já aprovadas pelo usuário. A direção visual e as restrições vêm do pedido; a organização de quatro posições, os detalhes de componentes e os tokens complementares são propostas.

### 1.3 Invariantes obrigatórios

- Gastos/entradas continuam em centavos inteiros, BRL, com limites e validações existentes.
- Saldo continua **entradas do mês menos gastos do mês**, sem saldo inicial, acumulação bancária ou contas do FINORA.
- Despesas importadas continuam usando `referenceMonth` como competência quando informado, mesmo com data original diferente.
- Parcelamento continua condicionado a `isCard`, com até 60 parcelas, distribuição exata dos centavos, datas limitadas ao fim de cada mês e intervalo 2000–2200.
- Editar uma parcela continua afetando só aquela linha; excluir compra agrupada continua removendo todas as parcelas restantes, inclusive outros meses, mediante aviso.
- Importação preserva XLSX/XLS/CSV/PDF digital, leitura local, dois modos, prévia, seleção, edição, regras/semelhança determinísticas, confirmação e histórico.
- `allowIncome` continua vindo da família; sem permissão, não mostrar destinos/ações de entradas nem categoria de entrada.
- Cadastro/permissões e todas as autorizações permanecem no servidor; esconder ações não é controle de segurança.
- Administração de famílias e integrantes continua exclusiva do administrador reconhecido pela regra atual, sem promover `role=owner` a admin.
- D1, Drizzle, APIs, autenticação, Sites/Worker, migrações e estratégia de deploy permanecem os existentes.
- Todas as capacidades atuais da interface continuam acessíveis. Recursos encontrados somente na API não se tornam novas telas por consequência automática do redesign.

## 2. Diagnóstico atual

### 2.1 O que já oferece uma base utilizável

O aplicativo já tem paleta verde/creme, tokens CSS, shell responsivo, barras com valores textuais, componentes de painel/vazio/aviso, labels em boa parte dos formulários e um `DialogFrame` com tratamento de teclado. Há carregamento inicial no servidor, cache temporário por carteira/mês, atualizações otimistas nos cadastros e relatório com CSS de impressão. A evolução pode aproveitar essas estruturas.

As telas estão em `FinanceDashboard`, selecionadas por estado React, sem URL interna. Em até 800 px, a sidebar vira uma marca compacta, tabelas de gastos viram cartões e a navegação fica fixa embaixo. Formulários de criação são telas; edições são modais; alguns cadastros são expansões inline. Isso permite evoluir a apresentação sem substituir roteamento ou criar uma arquitetura paralela de dados.

### 2.2 Achados que influenciam a proposta

| Evidência | Classe | Consequência para o projeto |
| --- | --- | --- |
| `.side-note` é ocultada <=800; contém seletor/admin; Mais não os substitui — auditoria A01 | Confirmado por código | M01 deve dar acesso mobile à carteira e à administração autorizada |
| Tom do aviso inferido de palavras — A04; `finance-dashboard.tsx:435` | Confirmado por código | Não reproduzir a heurística no novo aviso mobile; eventual correção global fica em C |
| Edições duplicam modal sem trap/retorno de foco — A05 | Confirmado por código | Shell mobile de edição deve compartilhar comportamento acessível |
| Cards da prévia omitem pagamento/pessoa — A08 | Confirmado por código | Paridade de informação na revisão mobile é requisito |
| `setHouseholdIncome` muda flag sem recarregar arrays — A02 | Confirmado por código | A nova apresentação não deve esconder o problema; corrigir e validar separadamente antes de liberar esse fluxo |
| Exclusão de entrada sem captura de rejeição de rede — A03 | Confirmado por código | Estados de gravação precisam distinguir resposta recusada e resultado desconhecido; correção compartilhada em C |
| Agrupamento por prefixo de cartão difere de isCard — A06 | Confirmado por código | Não trocar agregação silenciosamente; preservar valores atuais até correção aprovada |
| Chips 34px e ícones 38px; texto auxiliar pequeno | Medidas confirmadas | Alvos móveis de 44–48px e hierarquia de texto legível |
| Estado React não restaura posição de lista/tela | Confirmado por estrutura | Propor retorno local com origem explícita, sem prometer restauração após refresh |
| Concorrência de totais de lote, resposta tardia e foco refeito — V01/V02/V07/V08 | Hipóteses | Reproduzir com fixtures; não tratar CSS como solução |
| Clipping, contraste composto e teclado virtual em 320px | Exigem observação | Critérios de aceite em navegador/dispositivo, sem declarar falha visual já reproduzida |

Não há justificativa para importar o backend do FINORA ou refazer o banco. A dívida mais relevante para esta fase é consistência de navegação, apresentação e estados, acompanhada de algumas correções de confiabilidade que têm escopo próprio.

## 3. Princípios e escolha de abordagem

### 3.1 Princípios de UX

1. **Contexto antes de ação:** família, mês e natureza do lançamento devem estar claros, sobretudo ao administrador.
2. **Um número principal por tela:** resultado do mês quando receitas permitidas; total de gastos caso contrário. Nunca chamar fluxo mensal de saldo bancário.
3. **Informação progressiva sem esconder o essencial:** formulário por grupos, metadados legíveis e revisão de importação completa; nenhum campo existente desaparece.
4. **Estados honestos:** loading não é zero; falha não é vazio; envio sem confirmação não é sucesso.
5. **Ações destrutivas deliberadas:** verbo, item e consequência claros. Sem gesto exclusivo de swipe, lixeira próxima do salvar ou promessa de desfazer inexistente.
6. **Consistência com contexto:** criar/editar compartilham anatomia, mas mantêm regras diferentes de manual/importado.
7. **Mobile é uma superfície do mesmo produto:** mesmos dados, domínio e permissões; desktop continua com sua sidebar, densidade, tabelas e fluxos atuais.
8. **Legibilidade sobre decoração:** verde e creme, bordas suaves, sombra só quando há sobreposição; movimento curto e interrompível, sem contadores animados de dinheiro.

### 3.2 Alternativas consideradas

| Abordagem | Ganho | Trade-off | Decisão proposta |
| --- | --- | --- | --- |
| A — Refinar CSS atual mantendo toda navegação | Menor mudança e familiaridade | Mantém rodapé condicional e problemas de acesso/admin/contexto | Útil como etapa inicial visual, insuficiente como proposta completa |
| B — Evoluir shell mobile, componentes e retorno local | Resolve acesso/admin, organiza ações e mantém arquitetura | Exige trabalho de estado de UI e adaptação de testes; consulta de entradas ganha um toque pelo menu | **Recomendada**, detalhada neste documento |
| C — Copiar cinco abas/pilhas do FINORA e unificar transações | Familiar a app nativo | Importa destinos que não existem, muda navegação e aproxima reescrita | Não adotar |

Não há seleção do usuário registrada para B; este arquivo a torna concreta e revisável. Implementação fica pendente de revisão desta proposta.

## 4. Identidade visual e tokens propostos

### 4.1 Cores

Os quatro pontos de identidade são mantidos sem alteração. As cores auxiliares propostas são restritas ao escopo mobile e justificadas abaixo. Não redefinir `:root` global nesta fase.

| Token conceitual mobile | Valor | Origem/finalidade |
| --- | --- | --- |
| canvas | `#F4F1E9` | Atual; preservar creme reconhecível |
| forest | `#112C25` | Atual; destaque financeiro e títulos de alta ênfase |
| primary | `#176A52` | Atual; botões, links, foco e seleção |
| primary-hover | `#11523F` | Atual; manter interação existente onde há ponteiro |
| paper | `#FFFFFF` | Atual; cards e campos |
| surface | `#FAFBF9` | Atual; área auxiliar de baixa ênfase |
| ink / ink-secondary | `#17231F` / `#34443E` | Atuais; texto e labels |
| muted-mobile | `#5D6C64` | Refinamento de #68766F, mais escuro para pequenos textos sobre creme/superfícies; validar contraste antes de aplicar |
| line | `#DBE3DE` | Atual; separação discreta de cards, não usar como único contorno de controle |
| field-line-mobile | `#788B7E` | Novo tom para fronteira funcional de campos; mais escuro para atingir >=3:1 em branco, creme e superfície clara |
| positive-text / positive-soft | `#176A52` / `#E1F0E8` | Atuais; sinal/valor positivo e superfície |
| negative-text / negative-soft | `#A9453B` / `#FAE9E6` | Atuais; despesas, erro e ação destrutiva, acompanhados de texto/ícone |
| warning-text / warning-soft | `#7A4B22` / `#FFF1DE` | Complemento para possível duplicidade/data divergente; evita confundir aviso revisável com erro |
| info-text / info-soft | `#34443E` / `#EEF2EF` | Neutros existentes; ajuda e contexto de importação |
| on-forest / on-forest-muted | `#FFFFFF` / `#C9DBD1` | Branco preservado + apoio legível no destaque verde, sem opacidade arbitrária |
| focus-mobile | `#176A52` | Reaproveita primária; anel 3px com espaçamento e camada clara quando necessário |
| scrim | `rgba(9,26,21,.56)` | Próximo do overlay atual, somente diálogos/folhas |

Nenhum token azul/verde-água do FINORA é importado. Não criar dark mode. O card principal fica verde profundo também com resultado negativo; sinal “−” e texto “Resultado negativo no mês” explicitam o estado. Isso preserva a identidade e evita uma grande mancha vermelha. Trata-se de proposta visual mobile; não muda sinal, valor ou regra. Despesas continuam com vermelho em texto; não há novos bloqueios por saldo negativo.

Foi calculado contraste sRGB de pares opacos por luminância relativa, sem renderização do aplicativo: muted-mobile sobre creme **4,90:1**; primária sobre branco **6,52:1**; negativo sobre negative-soft **4,96:1**; warning-text sobre warning-soft **6,61:1**; on-forest-muted sobre forest **10,30:1**. O contorno inicialmente estudado #8A9B90 foi rejeitado por atingir só 2,93:1 no branco; a proposta foi escurecida para #788B7E, que resulta em **3,63:1 no branco, 3,21:1 no creme e 3,49:1 em surface**.

Esses cálculos não certificam o contraste de componentes renderizados. Exigir 4,5:1 para texto normal, 3:1 para texto grande elegível e elementos funcionais não textuais pertinentes. Medir todos os pares reais, incluindo estado desabilitado/foco e scrim; ajustar só tokens auxiliares se necessário e registrar justificativa. Placeholder também deve ser legível; não copiar a exceção de baixo contraste descrita no FINORA.

### 4.2 Tipografia e números

Manter a stack atual: Inter se disponível, ui-sans-serif, fontes do sistema. Não introduzir download de fonte nesta fase. Não depender de Inter para alinhamento; testar Segoe UI, San Francisco e fonte Android disponível.

| Papel | Tamanho/linha propostos | Peso |
| --- | --- | --- |
| Título da página | 26/32px; 24/30 em 320–359 quando preciso | 700 |
| Título da seção | 18/24px | 650–700 |
| Corpo e campo | 16/24px | 400; destaque 600 |
| Label de campo | 14/20px, caixa normal | 600 |
| Ajuda/metadado | 13/18px | 400–500 |
| Badge informativo | 12/16px; não contém única instrução essencial | 600 |
| Navegação inferior | 12/16px | 600 |
| Valor principal | 32/38px, responsivo até 28/34 | 700 |
| Valor de card secundário | 22/28px | 700 |
| Valor de lista | 18/24px | 700 |

Usar rem equivalentes na implementação para respeitar preferências de texto; numerais tabulares e `Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'})` existentes. Sem máscara de digitação centavo-a-centavo nova: preserva `parseMoneyInput` e a expectativa atual de vírgula/ponto. Manter inputMode decimal e colagem, sem converter silenciosamente valor.

**Valores nunca com reticências ou abreviações K/M.** Na largura estreita: primeiro empilhar cards/valor abaixo da descrição; depois reduzir apenas entre tamanhos aprovados. Para valores agregados acima do máximo por registro, usar largura integral e separar visualmente prefixo/sinal do montante se necessário, sem quebrar dígitos de modo ambíguo. Se ainda faltar espaço com zoom, permitir rolagem localizada do valor completo com indicação acessível, nunca overflow hidden. Testar explicitamente números de até 20 caracteres formatados e zoom 200%.

### 4.3 Espaçamento, medidas e camadas

| Grupo | Tokens propostos |
| --- | --- |
| Espaço | 4, 8, 12, 16, 20, 24, 32px; 48px só separação maior |
| Margem lateral | 16px em 320–359; 20px em 360–430; 24px em 431–800 |
| Card | padding 20px; 16px quando linha compacta; gap interno 12px |
| Distância de seções | 24px; campos 20px; label-campo 8px |
| Raios | 9px ações pequenas, 14px campos/botões/cards compactos, 20px cards principais/diálogos; pill 999 só chips/badges |
| Altura de campo | min 52px, cresce com conteúdo e zoom |
| Botão primário/secundário | min 48px, texto pode quebrar, padding 12px 16px |
| Ação icon-only | área real 44x44px mínima, preferível 48x48px; SVG 20–24px |
| Item de lista | min 96px com metadados; altura automática, sem cortar conteúdo |
| Chips interativos | min 44px; sem hitSlop fictício do React Native |
| Barra inferior | itens min 60px + padding 8px + safe-area; altura real considerada na reserva do conteúdo |
| Topo | fluxo natural, sem altura fixa para nome de família/título |
| Sombra | cards sem sombra; overlay `0 12px 32px rgba(17,44,37,.14)`; rodapé por borda superior |
| Camadas | conteúdo 0, toolbar 10, navegação 20, scrim 80, diálogo 90; avisos não cobrem campo/ação |

### 4.4 Movimento

Preservar 160ms/210ms e easing atual `cubic-bezier(.2,.8,.2,1)`. Usar 160ms para cor/estado e 210ms para entrada/saída de diálogo com opacity e deslocamento de no máximo 8px. Sem springs, slide de tela amplo, bounce, contagem animada de dinheiro ou barra com atraso decorativo.

Com reduced motion, mudanças instantâneas ou fade de até 80ms sem deslocamento, skeleton estático e scroll de retorno sem smooth. Não usar timeout de animação para liberar ação ou processar resposta. Gesto de arrastar folha é dispensável; fechar sempre tem botão e Escape. Não instalar biblioteca de motion para esses efeitos.

## 5. Arquitetura de navegação mobile

### 5.1 Quatro posições estáveis

**Resumo | Gastos | Lançar | Mais**, independentemente de allowIncome. São três destinos e uma ação; Lançar não deve receber `aria-current=page` como se fosse uma tela de listagem. Quando abre seletor, usar aria-haspopup dialog/aria-expanded. A ação tem botão verde com rótulo, sem ocupar espaço maior que seus pares.

- **Resumo:** consulta mensal, cards e distribuições.
- **Gastos:** histórico, filtros/paginação e importação.
- **Lançar:** sem receitas, abre diretamente Nova saída; com receitas, escolha curta Nova saída/Nova entrada, depois formulário.
- **Mais:** página curta de utilidades reais: Entradas (condicional), Categorias, Relatório; Administração e Trocar carteira só para administrador. Sem itens vazios para futuras funcionalidades.

Entradas também tem link explícito “Ver entradas” no card de receitas do Resumo. Isso reaproveita o mesmo destino e dados. Não há gesto obrigatório ou toque em card sem affordance. Não há inclusão de Metas, Contas, Compromissos ou Ajustes genéricos sem conteúdo existente.

**Trade-off:** consulta de entradas exige dois acionamentos pela barra em vez de um, mas continua a um acionamento a partir do Resumo. A barra de quatro itens aumenta área por item em 320px e não muda de composição por família. Se o usuário preferir manter Entradas sempre no rodapé, a alternativa é conservar cinco posições nas famílias com receitas; não implementar ambas nem adicionar preferência de navegação.

### 5.2 Topo e seleção de carteira

Linha de marca discreta > nome completo da família (pode quebrar linha) > título/período. Administrador vê badge “Administrador” e botão “Trocar carteira” com chevron junto ao contexto; membro comum vê apenas nome. O nome não se confunde com conta bancária.

Trocar carteira abre diálogo curto com select nativo rotulado e Confirmar/Cancelar; os nomes vêm de `data.households`, nunca digitados como ID. O diálogo diz que a mudança afeta consulta e próximos lançamentos. Antes de aplicar, resolver formulário sujo/importação/emissão pendente conforme 5.4. Após sucesso, ir ao Resumo da nova família mantendo o mês consultado; limpar filtros, seleções, edições e rascunhos da família anterior. Em erro, permanecer com a família confirmada anteriormente, sem misturar header novo e dados antigos.

### 5.3 Mapa completo

```text
Entrada /
├─ carregando identidade/dados -> skeleton sem totais inventados
├─ 401 -> Login necessário -> Tentar novamente (sem criar login novo)
├─ 403 -> Acesso não autorizado -> orientação + Tentar novamente
├─ erro de leitura -> Tentar novamente
└─ carteira autorizada
   ├─ topo -> Período -> mês/ano -> Aplicar ou Cancelar
   ├─ topo admin -> Trocar carteira -> Confirmar -> Resumo
   ├─ Resumo
   │  ├─ Ver gastos -> Gastos, mesmo mês
   │  ├─ Ver entradas [allowIncome] -> Entradas, mesmo mês
   │  ├─ cartões / por categoria / por pagamento -> leitura completa
   │  └─ Ver relatório -> Relatório, mesmo mês
   ├─ Gastos
   │  ├─ Filtros -> rascunho categoria/pagamento -> Ver N gastos
   │  ├─ chips ativos -> remover / limpar
   │  ├─ Anterior / Próxima -> paginação existente, 50
   │  ├─ Editar -> edição mobile -> Salvar / Cancelar -> Gastos na origem
   │  ├─ Excluir -> confirmação -> todas parcelas quando agrupado
   │  └─ Importar arquivo -> fluxo e histórico abaixo
   ├─ Lançar
   │  ├─ Nova saída [direto sem allowIncome]
   │  │  ├─ Categoria -> select / criar inline
   │  │  ├─ Pagamento -> select / criar inline
   │  │  ├─ Parcelas [pagamento isCard]
   │  │  └─ Salvar -> Gastos do mês de consulta (regra atual)
   │  └─ Nova entrada [allowIncome] -> categoria/criar -> Salvar
   │     └─ permanece no formulário com confirmação (regra atual)
   └─ Mais
      ├─ Entradas [allowIncome]
      │  ├─ filtros categoria -> aplicar / limpar
      │  ├─ Editar -> salvar / cancelar -> origem
      │  └─ Excluir -> confirmação -> origem
      ├─ Categorias
      │  ├─ natureza [allowIncome] -> entradas / saídas / todas
      │  ├─ Criar -> Salvar / Cancelar
      │  ├─ Editar -> Salvar / Cancelar
      │  └─ Excluir -> confirmação / bloqueio se vinculada
      ├─ Relatório -> Imprimir / salvar PDF (window.print)
      ├─ Administração [isAdmin]
      │  ├─ selecionar carteira -> contexto compartilhado
      │  ├─ Criar família -> nome / allowIncome / 1–20 integrantes
      │  ├─ Permissões por família -> toggle allowIncome
      │  └─ Integrantes da selecionada -> adicionar / editar / remover
      └─ Trocar carteira [isAdmin] -> mesmo diálogo do topo

Importar arquivo
├─ configuração: destino / full ou minimal / padrões opcionais
├─ escolher XLSX/XLS/CSV/PDF digital
├─ tabular -> mapear colunas -> prévia
├─ PDF -> extração de texto -> prévia ou erro
├─ prévia: seleção / 50 por página / avisos / detalhes completos
│  ├─ editar linha -> salvar revisão / cancelar
│  ├─ edição em massa -> aplicar a selecionados
│  ├─ trocar arquivo -> confirmar descarte se houver revisão
│  └─ confirmar importação -> envio -> sucesso / erro / resultado desconhecido
└─ histórico do mês de destino
   ├─ ver itens -> 50 por página -> ocultar
   └─ excluir lote -> confirmação -> resultado

Rota não encontrada -> 404 -> Voltar ao painel
```

Profundidade típica: Mais > destino, Gastos > editar, Gastos > importação. Administração separa suas tarefas em seções/telas locais, mas não cria um nível de autorização novo. Edição de categoria em formulário financeiro continua inline; não encaminhar à página Categorias e perder o rascunho.

### 5.4 Voltar, cancelamento e estado local

**Proposta de estado de UI, não mudança de domínio:** guardar contexto de origem em memória por família/mês: tela, filtros aplicados, página e referência do item/scroll. Não guardar valores/formulários em localStorage, sessionStorage, query string, analytics ou logs. Não incluir descrições financeiras em títulos da aba/URLs.

| Evento | Comportamento proposto |
| --- | --- |
| Abrir edição | Capturar origem; voltar/cancelar retorna ao mesmo filtro/página/posição e foco no acionador |
| Salvar edição | Manter origem; se item sair do filtro/mês, avisar o motivo e focar cabeçalho da lista; ajustar página ao último intervalo válido |
| Salvar nova saída | Preservar destino atual Gastos, sem trocar mês automaticamente; se data inicial fora do mês, mensagem informa onde foi lançada |
| Salvar nova entrada | Preservar comportamento de permanecer; mostrar confirmação e link Ver entradas, sem navegação automática nova |
| Abrir/fechar filtro | Draft separado; cancelar descarta só alterações do painel; lista mantém filtro aplicado |
| Navegar com formulário/revisão alterados | Diálogo “Descartar alterações?” com Continuar editando / Descartar; não apagar silenciosamente |
| Voltar após só consultar | Retorno imediato, sem confirmação desnecessária |
| Trocar mês | Limpar filtros conforme comportamento atual; se rascunho existe, confirmar descarte antes. Não transportar filtro de outra família |
| Requisição de escrita em andamento | Impedir novo envio e troca de contexto até resposta ou estado de resultado desconhecido; fechar visualmente não significa cancelar gravação |
| 401/403 durante fluxo | Suspender ações e retirar dados da superfície; não reaplicar draft automaticamente em nova identidade |
| Redimensionar cruzando 800px | Mesmos dados/rascunho, sem remontagem que dispare escrita; desktop recupera seu fluxo/layout atual |
| Refresh/fechar aba | Estado em memória pode se perder; não prometer recuperação; beforeunload apenas se apropriado e sem depender do texto customizado do navegador |

Fase M usa retorno explícito da UI e pilha local curta. Não introduz router, URLs ou interceptação global de `history` nesta entrega. Voltar físico/do navegador mantém a semântica atual e pode sair da página; não alegar que equivale ao novo botão Voltar. Integrar history para formulários seria opção funcional separada, a validar antes de implementar.

## 6. Wireframes textuais das telas

Todos os valores entre colchetes são dados existentes, nunca exemplos a semear no banco. Estrutura é em fluxo, altura automática e rolagem vertical. Componentes de tela principal exibem rodapé; edição/importação imersiva usa topo Voltar e ações da tarefa, deixando o rodapé fora da área interativa para evitar saída acidental. Acesso aos outros destinos retorna ao sair da tarefa.

### 6.1 Resumo

```text
[Marca Finanças da Família]
[Família atual] [Trocar carteira — só admin]
Visão geral
[Calendário  Novembro de 2026  Alterar]

┌ Resultado do mês ──────────────────┐
│ [± R$ valor completo]              │
│ Entradas menos gastos neste mês    │
│ [Resultado negativo — se <0]       │
└────────────────────────────────────┘
[Entradas +R$ total] [Gastos −R$ total]
[Ver entradas]      [Ver gastos]

Cartões
[Nome do cartão] [R$ gastos do mês]
[Demais cartões em lista, sem swipe obrigatório]
[Cartões somados — quando já aplicável]

Distribuição por categoria
[Nome completo]             [R$ total]
[barra proporcional à maior categoria]
Distribuição por pagamento
[Nome humano]               [R$ total]
[barra + texto]
[Ver relatório]
[Resumo | Gastos | Lançar | Mais]
```

Sem allowIncome: card principal “Gastos do mês”, sem resultado/entradas nem espaço reservado vazio. Não mostrar um saldo negativo presumido a partir de somente gastos. Resultado positivo/zero mantém legenda e sinal da regra atual; zero confirmado só aparece após sucesso da leitura.

Em 320–359px, cards Entradas/Gastos ficam empilhados. A partir de 360px podem ficar lado a lado se os dois valores completos couberem; fallback empilha ambos, preservando simetria. Não limitar visualização às três maiores categorias; manter todas as linhas atuais. Cartões passam de carrossel para lista compacta, removendo descoberta por gesto e preservando todos os totais. Gráfico continua relativo ao maior, sem novos percentuais, projeções ou comparação com mês passado. Até correção C de agrupamento, preservar agregação atual e não corrigir valores com CSS.

### 6.2 Gastos

```text
[Família]                     [Período]
Histórico de gastos
[Total filtrado: R$ ...] [N gastos]
[Filtros (N)]              [Importar]
[Categoria escolhida ×] [Pagamento ×]

┌ [Descrição do gasto, quebra linha] ┐
│ − R$ valor completo               │
│ Data: [data ou Não informada]     │
│ Categoria: [nome ou Sem categoria]│
│ Pagamento: [nome ou Não informado]│
│ Pessoa: [nome ou Não informado]   │
│ [Importado — se lote existente]   │
│ [Editar]                 [Excluir]│
└───────────────────────────────────┘
[Anterior] Página X de Y [Próxima]
[Resumo | Gastos | Lançar | Mais]
```

Descrição e valor em linhas separadas como base mobile, sem disputa de largura. Todos os metadados permanecem legíveis; não esconder pagamento/pessoa atrás de novo detalhe. Editar/Excluir são botões independentes 44px, sem transformar o card inteiro em botão com botões aninhados. “Importado” só quando `importBatchId` existe. Não inferir badge de parcela por parse da descrição; preservar sufixo atual e aviso de exclusão quando grupo conhecido.

Manter ordem crescente e 50 itens por página. Paginação fica após lista, sem infinite scroll ou busca nova. Total filtrado representa todas as páginas do filtro, não apenas os 50 visíveis. Não apresentar soma parcial como total mensal. Se vazio sem filtro: “Nenhum gasto neste mês” + Lançar saída/Alterar período. Se filtro sem resultados: “Nenhum gasto corresponde a estes filtros” + Limpar filtros. Em erro, manter mensagem/retry em vez de vazio.

### 6.3 Filtros de gastos e entradas

Folha/dialog curto, conteúdo rolável e rodapé em fluxo que permanece alcançável. Não usar altura fixa que corte opções. Até 80% da altura dinâmica visível quando couber; com teclado/zoom, pode ocupar viewport inteira.

```text
Filtrar gastos                         [Fechar]
Categoria
[select: Todas as categorias / categorias atuais]
Pagamento
[select: Todos os pagamentos / pagamentos atuais]
[Limpar rascunho]     [Ver N gastos]
```

Contagem usa o mês completo já carregado e a mesma função do filtro da lista; não conta só página corrente. Nenhuma consulta global a outros meses. Fechar/Escape descarta draft e mantém aplicado; Aplicar atualiza lista, total e chips e vai para página 1. Chips removem um filtro aplicado e recalculam; “Limpar filtros” remove ambos. Resultado zero é aplicável; botão “Ver 0 gastos” continua ativo, acompanhado de orientação.

Entradas usa o mesmo padrão só com categoria, incluindo a opção legada Sem categoria quando o código já a oferece. Não adicionar filtros por pessoa, texto ou “Todos os meses” nesta fase. Novas opções Sem categoria/Não informado para despesas são uma melhoria funcional útil apontada na auditoria, mas ficam separadas para aprovação; não são escondidas como mudança visual.

### 6.4 Nova saída

```text
[Voltar]                         [Família]
Nova saída
Consulta atual: [mês do painel]

Valor (R$)
[0,00 — input decimal, valor digitado]
Onde foi gasto?
[Descrição, até 160 caracteres]

Organização
Categoria (opcional)
[Sem categoria / opções]  [+ Criar]
[se aberto: label Nome da categoria, campo,
 Adicionar categoria / Cancelar]

Pagamento
[Selecione um pagamento] [+ Criar]
[se aberto: Nome; Permite parcelamento;
 Adicionar pagamento / Cancelar]
Parcelas [apenas se isCard]
[Número 1–60]
O valor total será dividido entre os meses.

Integrante atribuído (Quem lançou?)
[nome atual / integrantes autorizados]
Data do gasto
[date nativo editável]
[Aviso se data não é do mês consultado]
[Erro de campo / erro de envio]
[Salvar gasto]
[Cancelar e voltar]
```

Manter pessoa atual e data de hoje conforme código, categoria opcional e pagamento sem pré-seleção inventada. Não selecionar Pix automaticamente nem omitir seletor quando só há um integrante: isso mudaria defaults e descoberta nesta fase. Rótulo da pessoa mantém associação com campo atual e ajuda explica que é atribuição escolhida, não prova de autoria de auditoria.

Criações inline são pequenas áreas expandidas no fluxo; não abrir outro modal sobre edição. Inputs associados a labels e campos filhos não impedem submit do pai quando expansão está fechada. Se expansão aberta e não salva, não interpretar botão Salvar gasto como Adicionar categoria/pagamento. Evitar form aninhado; `type=button` nas ações inline.

Sem simulador financeiro novo de parcelas. Texto informa que a primeira parcela usa a data informada; pode haver parcelas em outros meses. Manter cálculo exato da API. Validação por campo ocorre ao sair de campo preenchido e ao enviar; não anunciar erro a cada tecla. No erro, foco no primeiro inválido e valores preservados. Salvando mantém texto “Salvando gasto…” com spinner opcional e aria-busy; retorno otimista não equivale a confirmação definitiva.

### 6.5 Editar gasto — manual, importado e parcela

Mesma anatomia de Nova saída em tela mobile imersiva com Voltar/Cancelar, usando os campos e validações atuais de PATCH. Não criar endpoint novo. Desktop continua no modal atual.

- **Manual:** descrição, pagamento, pessoa e data obrigatórios; categoria opcional.
- **Importado:** detalhes podem ficar ausentes; “Mês de destino” obrigatório e separado da data original. Ajuda: “Este mês determina onde o gasto será somado.” Preservar valor/descrição e todas as opções atuais.
- **Parcela:** texto “Você está editando apenas esta parcela” quando grupo é conhecido. Não oferecer recalcular compra ou editar grupo.
- **Mudança de mês/filtro:** retorno à origem com mensagem “Gasto atualizado. Ele não aparece nesta consulta porque o período ou filtro mudou.” Não mover automaticamente toda a família de mês.

Salvar alteração deve exibir feedback perto da ação, não aviso atrás de overlay. Fonte da verdade é resposta da API, não um total calculado apenas com input. Correções de race/delta de lote ficam em investigação C/V separada.

### 6.6 Entradas

```text
[Voltar para Mais ou Resumo] [Família/mês]
Entradas
[Total do mês: + R$ ...] [N entradas]
[Nova entrada]
[Distribuição por categoria: barras e valores]
[Filtros (N)] [chip de categoria ×]
[Total filtrado: R$ ...] [N resultados]

[Descrição]
[+ R$ valor]
[Categoria / Data / Integrante, com labels]
[Editar] [Excluir]
```

Não acessível sem allowIncome; não mostrar card vazio de receitas nesse caso. Total do mês e total filtrado têm labels distintos. Manter todas as entradas atualmente carregadas sem introduzir corte de “recentes”, paginação ou ordenação nova. Se volume real exigir paginação/virtualização, medir e propor separadamente; não exibir botão de próxima página inexistente.

Se permissão mudar durante uso, encerrar formulário/consulta com mensagem de permissão e voltar ao Resumo, sem reaproveitar campos de categoria incompatível. Tratamento de evento remoto depende da próxima resposta/leitura disponível; não prometer sincronização instantânea inexistente.

### 6.7 Nova entrada e editar entrada

```text
[Voltar] [Família]
Nova entrada / Editar entrada
[Valor (R$)]
[Descrição, até 160]
[Categoria de entrada obrigatória] [+ Criar]
[Integrante]
[Data]
[Ajuda/erros associados]
[Salvar entrada / Salvar alterações]
[Cancelar]
```

Mesma escala de campos da saída, sem pagamento ou parcelas. Não tornar categoria opcional para imitar método do FINORA. Após nova entrada, manter formulário com comportamento atual de limpar valor/descrição/data e confirmação, acrescido de Ver entradas como link explícito proposto. Após editar, retornar à lista da origem. Troca de tipo não é um toggle dentro do formulário; Lançar escolhe tipo antes, evitando categoria inválida e perda de dados.

### 6.8 Mais

```text
[Marca / Família / Período]
Mais
[Entradas                 >] [só allowIncome]
[Categorias               >]
[Relatório                >]

Administração [somente isAdmin]
[Gerenciar famílias e integrantes >]
[Trocar carteira                 >]
[Carteira selecionada: nome completo]

[Resumo | Gastos | Lançar | Mais]
```

Não incluir logout/login/segurança com ações que não estão conectadas hoje ao produto. Não inferir autorização pela viewport ou papel owner. Sem itens desabilitados “em breve”. Mais é página simples, não uma folha inferior com várias camadas de folhas.

### 6.9 Categorias

```text
[Voltar para Mais] [Família]
Categorias
[Entradas] [Saídas] [Todas] [só allowIncome]
[Nome da nova categoria]
[Usar em: Saídas/Entradas] [só allowIncome]
[Adicionar categoria]

[Inicial decorativa] Nome completo
[Badge Entrada/Saída, só quando diferencia]
[Editar] [Excluir]
[Edição inline: Nome / Tipo / Salvar / Cancelar]
```

Uma coluna, nomes podem quebrar, sem corte obrigatório por ellipsis. Grupo de filtro com estado acessível; manter todos como default quando há receitas, saída quando não. Edição inline preserva regra de bloqueio de mudança de tipo com vínculos. Exclusão explica a consequência, com erro local se 409. Não oferecer arquivar, mesclar, recolorir ou transferir lançamentos. Nome único continua por família independentemente da natureza; não prometer que dois nomes iguais serão aceitos por serem tipos diferentes.

### 6.10 Relatório

```text
[Voltar para Mais] [Família / mês]
Relatório mensal
[Imprimir / salvar PDF]

Gastos
[linhas de leitura: descrição, valor e metadados]
[Total de gastos]
Entradas [só allowIncome]
[linhas de leitura]
[Total de entradas]
[Resultado do mês / Entradas menos gastos]
```

Leitura mobile pode usar os cards atuais em modo readonly, sem ações. Botão dispara o mesmo window.print; PDF é opção do navegador, não download garantido pela aplicação. Não adicionar relatório anual, rosca, porcentagens, comparação com mês anterior ou drill-down por categoria nesta fase. Link Ver relatório no Resumo mantém o mesmo mês e não aplica filtros da lista.

**Impressão é superfície protegida:** preservar A4 retrato, margens 14mm, todas as linhas do mês, totais e restauração de tabela; novos wrappers mobile não entram no impresso. Não alterar as regras finais `@media print` para atender à estética do celular. Qualquer necessidade técnica de mexer em print exige revisão específica e regressão comparativa antes de integrar.

### 6.11 Importação — moldura geral e configuração

Tarefa imersiva dentro do destino Gastos, com indicação “Importar gastos” e Voltar para gastos. Não empilhar todo o histórico abaixo de uma prévia de 5.000 linhas sem uma entrada clara. Manter histórico acessível por ação “Histórico de importações”, que troca painel local sem destruir revisão; voltar à revisão retoma página e seleções em memória. Sem persistência de arquivo fora do fluxo atual.

```text
[Voltar para Gastos] [Família]
Importar gastos
1 Arquivo   2 Conferência   3 Resultado
Etapa tabular pode inserir “Relacionar colunas”
[Histórico de importações]

Mês de destino [input month]
Como importar? [radios]
( ) Completa — detalhes podem ser conferidos
( ) Não trazer detalhes — local e valor no destino
Pagamento padrão [opcional, só full]
Pessoa padrão [opcional, só full]
[Escolher arquivo]
XLSX, XLS, CSV ou PDF digital. Até 10 MB/5.000 linhas.
PDF precisa conter texto; não há leitura de imagem/OCR.
```

Escolher arquivo abre input nativo com accept atual; não exigir drag/drop em celular nem prometer câmera/OCR. Nome de arquivo quebra linha e fica em memória. Ajuda de privacidade: “O arquivo é lido neste aparelho. As linhas para conferência são enviadas ao servidor; o arquivo original não é armazenado por este fluxo.” Não afirmar que o conteúdo permanece exclusivamente no dispositivo.

Modo minimal não oferece detalhes que serão anulados; explica competência. Mês de destino é independente do mês de consulta e permanece visível em todas as etapas. PDF pode ir diretamente à conferência; stepper não mostra etapa fantasma concluída de mapeamento.

### 6.12 Importação — mapeamento

```text
[Voltar à configuração]
Relacionar colunas
[Nome do arquivo / primeira aba lida]
Valor * [select de cabeçalhos]
Local/descrição [opcional]
Data [opcional, só full]
Somente a coluna de valor é obrigatória.
[Preparar conferência]
```

Manter heurísticas de mapeamento atual e somente primeira aba. Não sugerir seletor de planilhas, mapeamento de categoria ou pessoa do arquivo sem implementação existente. Campo Valor vazio desabilita avançar com explicação textual. Preparando evita cliques repetidos; erro preserva mapeamento. Voltar não reinterpreta silenciosamente outro arquivo.

### 6.13 Importação — prévia e ações em massa

```text
[Voltar à configuração] [Destino: mês]
Conferir gastos
[Arquivo já importado — aviso quando aplicável]
[N selecionados de M] [R$ total selecionado]
[Selecionar todos os valores válidos]
[Editar selecionados — modo full]

[checkbox Importar esta linha] [Linha N]
[Descrição ou Não informado]
[R$ valor ou Corrigir valor]
Data: ...   [divergência quando houver]
Categoria: ... [sugerida/criar quando aplicável]
Pagamento: nome humano / Não informado
Pessoa: nome / Não informado
[Possível duplicidade / crédito / valor inválido]
[Editar linha]

[Anterior] Página X de Y [Próxima]
[Trocar arquivo]     [Confirmar importação]
```

Manter 50 linhas por página; seleção/totais são globais ao arquivo, não à página. Barra de resumo pode ficar sticky apenas se não ocupar grande parte do viewport; em teclado/zoom volta ao fluxo. Rodapé de tarefa nunca sobrepõe último card ou paginação. Em minimal, não exibir metadados anulados como se fossem dados importados.

No modo full, card mostra os mesmos dados da tabela desktop, incluindo pagamento e pessoa. Sugestão aparece como “Categoria sugerida: ...”; nova categoria como “Será criada: ...”. Não declarar confiança percentual ao usuário: o classificador é heurístico determinístico, não probabilidade. Não alterar regra de aprendizado.

Edição em massa abre seção recolhível dentro da tarefa, com Categoria/Pagamento/Pessoa e “Aplicar a N selecionados”; opções “Manter atual” preservadas. Mostra quais campos foram escolhidos para aplicar. Não cria seleção só da página nem muda a semântica global do código. Créditos/estornos/duplicados iniciam desmarcados conforme API; checkbox de negativo/valor inválido continua desabilitado.

Selecionar todos mantém a regra atual de valores positivos, que pode reativar linhas positivas com aviso de crédito/duplicidade. Antes do botão, exibir explicação não bloqueante: “A seleção pode incluir linhas com avisos. Revise antes de confirmar.” Não tornar seleção impossível nem inventar bloqueio financeiro novo.

### 6.14 Importação — editar linha

Tela de tarefa curta sobre a revisão, com retorno explícito e foco no card de origem. Reaproveitar campo/validação do fluxo existente, sem trocar parser de valores.

```text
[Voltar à conferência]
Editar linha N
[Local/descrição] [Valor]
[Data / Categoria / Ou criar categoria / Pagamento / Pessoa]
(detalhes só full)
[Salvar alteração da prévia]
[Cancelar]
```

“Salvar” aqui **não grava despesa no banco**: recalcula prévia. Dizer isso junto da ação. Erros aparecem na tela de edição, não atrás dela. Nova prévia pode recalcular avisos e desmarcar duplicidade; mostrar mudança relevante e preservar o restante das revisões conforme contrato atual. Não oferecer cadastro de pagamento/pessoa nesta etapa se não existe hoje.

### 6.15 Importação — confirmação, resultado e histórico

Antes de enviar, manter resumo da seleção/total/destino e avisos presentes. Botão “Confirmar importação” continua sendo o consentimento final; não acrescentar um segundo modal de “tem certeza?” para toda importação. Durante envio, não permitir duplo clique/troca de carteira; não simular porcentagem sem sinal real. Sucesso só após 201, com quantidade/total do lote retornado.

```text
Importação concluída
[N gastos adicionados ao destino]
[Total confirmado]
[Ver histórico de importações]
[Importar outro arquivo] [Voltar para gastos]
```

Voltar para gastos mantém o mês de consulta anterior. Se destino difere, texto informa e ação específica “Consultar mês de destino” pode aplicar esse período mediante toque explícito; não mudar automaticamente. A conclusão deve sobreviver à atualização da lista pai, sem desmontar antes de ser lida. Essa é mudança de ciclo de UI a planejar; não inferir sucesso só por refresh.

```text
[Voltar à tarefa de importação / Gastos]
Histórico de importações
[Mês de destino]
[Nome do arquivo]
[N itens · autor · data]
[R$ total atual do lote]
[Ver itens / Ocultar itens] [Excluir importação]
  [Itens: descrição, valor, data, categoria, pagamento, pessoa]
  [Anterior] Página X de Y [Próxima]
```

Histórico usa GET existente por mês; itens têm 50 por página no servidor. Converter chave de pagamento para nome humano já disponível no cadastro; fallback “Pagamento não encontrado”, sem exibir `pagamento_UUID` como nome. Não adicionar paginação de lotes fictícia se API retorna todos.

Exclusão de lote: diálogo com nome, quantidade atual conhecida e consequência de remoção dos gastos vinculados, inclusive se item mudou de mês. Avisar limpeza possível das categorias criadas sem uso, sem prometer desfazer todo aprendizado. Categoria preexistente não é removida. Em erro, manter lote e mensagem; sem retirar otimisticamente todos os itens antes da confirmação.

### 6.16 Administração mobile

```text
[Voltar para Mais]
Administração
[Administrador autorizado]
[Carteira selecionada: nome]
[Trocar carteira]

[Criar família                         >]
[Funcionalidades por família           >]
[Integrantes da carteira selecionada    >]
```

Tarefas administrativas são três telas locais sob a mesma autorização/API, evitando formulário de várias famílias junto de integrantes de outra carteira sem contexto. Antes de enviar sempre mostrar família alvo ou “Nova família”. Não guardar listagem de e-mails em armazenamento persistente.

**Criar família:** nome até 80; checkbox permitir entradas; lista inicial de 1–20 integrantes, cada bloco com labels Nome/E-mail e Remover linha (somente se mais de uma). Adicionar integrante respeita máximo. Salvar cria via POST atual; primeiro owner não vira admin global. Sucesso seleciona família e volta a Resumo como já ocorre. Não criar convites automáticos, novas categorias padrão ou pagamentos padrão.

**Funcionalidades por família:** lista de famílias com nome completo, texto “Somente gastos” ou “Entradas e gastos” e checkbox/switch acessível. Envio identificado por família, sem alternar visualmente até confirmação. Ajuda informa que desabilitar receitas não apaga histórico. Ao reativar a carteira corrente, correção C deve garantir leitura atualizada antes de exibir totais; não preencher receitas com zero provisório. Não alterar allowIncome em banco de teste real nesta etapa.

**Integrantes:** contexto da família fixo no topo; formulário Nome/E-mail; lista com nome/e-mail, Editar e Remover. Limite 20, unicidade global e proteções do próprio admin/último integrante mantidos. Editar em tela mobile: explica efeito da troca de e-mail e mostra validações existentes; não reatribui histórico por nome. Remover exige confirmação com pessoa/família e “O histórico de lançamentos será mantido”; sem “Excluir conta” que sugira apagar identidade externa.

Membro comum não vê o agrupamento Administração, Trocar carteira ou e-mails de outros integrantes. Falha 403 obtida por qualquer caminho não vira tela de administração parcialmente utilizável. Não usar nome, role ou botão escondido como substituto de requireAdmin.

### 6.17 Telas de acesso, erro, vazio e diálogos secundários

| Superfície | Conteúdo proposto e ações |
| --- | --- |
| Carregamento inicial | Marca atual, texto “Carregando seu painel”; sem dados antes de decidir acesso |
| Consulta de mês/carteira | Skeleton da anatomia real + “Carregando [mês]”; não mostrar total anterior com rótulo novo |
| 401 | Login necessário, explicação atual, Tentar novamente; não inventar botão OAuth funcional |
| 403 | Acesso não autorizado, orientação de cadastro atual e Tentar novamente; sem enumerar famílias inacessíveis |
| Erro de leitura | Mensagem contextual e retry; não converter arrays desconhecidos em vazio |
| 404 | Marca, título e Voltar ao painel preservados, escala mobile |
| Mês vazio | Explicação + registrar ou alterar período, conforme capacidade existente |
| Filtro vazio | Explicação + limpar filtro; não prometer Todos os meses |
| Sem categorias | Criar primeira categoria daquele tipo; saída continua aceitando Sem categoria |
| Sem pagamento | Criação inline com ajuda; não inventar pagamento padrão |
| Sem importações | Explicação e escolher arquivo; erro de histórico não é ausência de lotes |
| Seletor de período | Select mês, ano 2000–2200, Hoje, Aplicar e Cancelar; Hoje altera rascunho, não aplica sozinho |
| Seletor Lançar | Duas ações somente se allowIncome; cancelar fecha sem draft novo |
| Exclusão de gasto | Nome, valor da linha, todas parcelas quando grupo; cancelamento inicialmente focado |
| Exclusão de categoria | Nome/tipo e regra de bloqueio por vínculos; erro 409 local |
| Exclusão de entrada | Nome/valor e caráter definitivo; diálogo mobile próprio, preservando DELETE atual |
| Remover integrante | Nome/família e preservação do histórico; regras do servidor intocadas |
| Excluir lote | Nome/quantidade e consequência dos itens vinculados; sem promessa de rollback de aprendizado |
| Descartar alterações | Continuar editando / Descartar, sem executar escrita financeira |

## 7. Componentes e padrões de implementação futura

### 7.1 Evolução compatível com o que existe

Nomes abaixo são contratos conceituais; não exigem biblioteca ou arquivo para cada nome. Reusar componentes atuais com variante mobile explícita ou adaptadores locais pequenos. Evitar duplicar todo o dashboard ou manter duas árvores de dados montadas com handlers ativos.

| Componente/padrão | Base atual | Contrato proposto mobile |
| --- | --- | --- |
| MobileShell / Header | app-shell, PageHeader, BrandMark | família/período/título em fluxo, voltar opcional e ação autorizada |
| FinancialCard / Money | FinancialSummary, Metric, formatMoney | primary/income/expense, semântica e valor completo; estados loading/error/success distintos |
| ActionButton | classes primary/secondary/danger e IconButton | variant, busy, disabled e label explícitos, alvo real 44–48 |
| FormField / MoneyField | labels/inputs existentes | label persistente, descrição/erro IDs, required compatível com contexto; formato atual |
| NativeSelect | select atual | labels e tamanho; manter nativo para listas neste ciclo, sem combobox custom obrigatório |
| MobileTaskFrame | telas/forms e diálogos existentes | criar/editar longo em área imersiva, topo Voltar, erro perto da ação e saída suja protegida |
| ShortDialog | DialogFrame | período/escolha/confirmar curto, foco estável, background inert, Escape e retorno |
| FilterPanel / Chip | filtros/selects atuais | draft separado, contagem, aplicar/cancelar; chip removível com nome acessível |
| TransactionItem | ExpenseTable/IncomeTable mobile | descrição/valor/metadados completos e ações separadas; readonly para relatório |
| Badge | tag/row-warning | neutral/positive/negative/warning, texto explícito; sem novos status financeiros |
| SemanticNotice | StatusNotice | tone explícito, erro persistente local e sucesso não bloqueante; nenhuma análise de palavras |
| Skeleton / EmptyState | LoadingSkeleton/EmptyState | anatomia estável e vazio específico; sem criar números de exemplo |
| Bars | Bars | nome/valor/barras já existentes, wrap e alternativa textual; sem donut novo |
| Pagination | import-pagination | total de páginas, intervalo/quantidade quando conhecido; sem prometer paginação backend de gastos |
| ImportRow / BulkEditor | PreviewCards/table/workspace | paridade de campos, seleção global, readonly/busy e avisos preservados |
| AdminRow | feature-toggle/managed-members | alvo e família explícitos, busy por operação e sem expor e-mail a membro comum |

### 7.2 Diálogos, folhas e formulários

Escolher superfície pelo conteúdo: mês/tipo/filtros/confirmar são diálogos curtos; editar gasto/entrada/importado/integrante usa tarefa de tela inteira em mobile; criar categoria/pagamento no formulário é expansão inline. Mais e Administração são páginas. Não colocar seletor de categoria custom dentro de folha dentro de formulário modal. Select/date nativos são a primeira escolha nesta fase.

Quando conteúdo de diálogo ultrapassa viewport/teclado, corpo rola e ações continuam alcançáveis sem sobrepor. Capturar foco no elemento adequado, nunca em ação destrutiva por default; bloquear interação no fundo, restaurar foco se acionador ainda existe, senão ao título da origem. Escape fecha quando seguro; envio pendente exibe estado e não é cancelado por Escape como se nada estivesse ocorrendo.

### 7.3 Exemplo apenas documental de isolamento de estilos

```css
/* Proposta, não aplicada. Não substituir tokens globais. */
@media screen and (max-width: 800px) {
  .mobile-premium-surface {
    --mobile-space-section: 1.5rem;
    --mobile-radius-card: 1.25rem;
    --mobile-text-muted: #5d6c64;
  }
  .mobile-premium-surface .mobile-action {
    min-block-size: 3rem;
  }
}
```

`screen` exclui impressão; prefixo evita atingir `.primary`, `main`, `input`, `table` ou :root desktop. Isso não é solução completa: novos wrappers também precisam ser neutros fora da media query e não aparecer no impresso. Escolha do mecanismo de escopo é detalhe de implementação futuro, desde que satisfaça as regressões. Não alterar PRODUCT/DESIGN nesta etapa para afirmar que propostas já foram adotadas.

## 8. Estados de interação e conteúdo de feedback

### 8.1 Matriz de estados

| Estado | Visual/semântica | Dados e ação |
| --- | --- | --- |
| Padrão | texto legível, borda funcional, ação nomeada | dado confirmado ou draft explicitamente identificado |
| Hover | leve mudança de fundo/borda, só em ponteiro compatível | nenhuma ação exclusiva por hover |
| Focus-visible | anel contínuo contrastante e scroll sem ocultar foco | não remover outline sem alternativa equivalente |
| Pressionado | mudança breve de cor; sem deslocar layout | evento único, sem double-submit |
| Selecionado | texto + indicador/check + fundo, aria-pressed/checked conforme controle | filtro aplicado distinto de rascunho |
| Desabilitado | aparência atenuada mas explicação legível | disabled nativo; motivo quando não óbvio |
| Lendo | skeleton sem montante ou mensagem de carregamento | não usar zero nem vazio; ações dependentes bloqueadas |
| Enviando | texto “Salvando…”, aria-busy e bloqueio por operação | não disparar de novo; captura contexto original |
| Sucesso confirmado | aviso verde não bloqueante, role status | só após resposta válida; ação Ver resultado quando útil |
| Validação local | campo/ícone/texto, aria-invalid/describedby | nenhum request enviado; pode dizer “Revise o campo” |
| Recusa do servidor | erro perto da ação e mapeamento de campo somente quando conhecido | preservar draft e regra retornada; não decodificar mensagem por palavras para tom |
| Falha de leitura | erro/retry, sem total inventado | pode tentar GET; sem afirmar conexão offline só por fetch rejeitado |
| Resultado de escrita desconhecido | aviso de cautela persistente e orientação para conferir lista/histórico | não dizer “Nada foi gravado” nem repetir POST automaticamente |
| Sem resultado real | vazio específico | próximo passo disponível e verdadeiro |
| 401/403 | estado de acesso sem conteúdo financeiro por baixo | interromper tarefas dependentes, sem autorizar pela UI |

### 8.2 Mensagens exemplares compatíveis com o domínio atual

- Sucesso: “Gasto salvo.”, “Entrada atualizada.”, “Categoria criada e selecionada.”
- Período divergente: “O gasto foi registrado em [mês da data]. A consulta continua em [mês do painel].” Para importado usar o mês de destino, não a data original.
- Resultado mensal: “Entradas menos gastos deste mês. Não representa saldo bancário acumulado.”
- Rede incerta: “Não foi possível confirmar a gravação. Confira os gastos antes de tentar novamente.” Para importação, “Confira o histórico de importações antes de reenviar.”
- 429: “Muitas solicitações. Aguarde antes de tentar novamente.” Respeitar Retry-After existente, sem countdown fictício quando header ausente.
- 409 categoria: exibir mensagem de vínculo/duplicidade retornada, dentro do contexto de excluir/editar.
- Excluir parcela: “Todas as parcelas restantes desta compra serão excluídas, inclusive as de outros meses.” Não afirmar quantidade/total que o payload não contém.
- Erro de prévia: “Não foi possível preparar a conferência. Revise o arquivo ou tente novamente.” Se parser fornece erro específico, preservá-lo sem expor stack.

Não copiar do FINORA “tentar de novo não duplica”: a idempotência dele usa ID fixo por formulário, enquanto o Finanças da Família não tem esse contrato. Não adicionar fila de POSTs offline, undo ou timeout com reenvio automático. Não criar mensagem “alterado em outro aparelho” sem detecção real de versão/conflito.

Sucesso pode ficar em notice inline dispensável pelo usuário, sem modal/OK obrigatório. Erro permanece até correção, novo envio ou fechamento explícito. Não mover foco para todo aviso de sucesso; usar live region uma vez. Evitar toasts flutuantes sobre o rodapé; não é necessário instalar Sonner.

## 9. Responsividade e preservação do desktop

### 9.1 Contrato por largura

| Faixa em CSS px | Aplicação desta proposta |
| --- | --- |
| 320–359 | Uma coluna, margem 16px, cards financeiros empilhados, valor em linha própria, ações podem empilhar |
| 360–430 | Uma coluna, margem 20px; par de cards apenas se valores completos couberem |
| 431–600 | Margem 24px, sem esticar formulário em colunas; cards de leitura podem usar mais espaço |
| 601–800 | Tablet compacto: largura útil até 760px, resumo pode ter dois blocos de leitura lado a lado; rodapé permanece; formulários em uma coluna confortável |
| >=801 | **Experiência atual integralmente preservada**, inclusive adaptação desktop existente em 1100; nenhum novo max-width 480 ou drawer desktop |
| Impressão | Layout e resultados atuais preservados, independente da largura que abriu print |

Tablets com viewport >=801 continuam na experiência atual nesta fase, mesmo que sejam dispositivos touch. Boa adaptação aqui não autoriza redesenhar 834/1024px. Não usar user-agent ou pointer:coarse para vazar novo layout a um desktop touch. Testar 800/801 e mudança de orientação.

### 9.2 Teclado, áreas seguras e zoom

- Main/scroll reserva altura real da navegação inferior mais safe-area; último campo/ação não fica encoberto.
- Usar svh/dvh com fallback sem travar alturas; layout em fluxo, scroll-margin para campos focados.
- Em tarefa imersiva, rodapé principal não compete com teclado. Ações do formulário em fluxo; sticky só se testado e sem cobrir campo/ajuda.
- Não bloquear zoom, pinch ou escala de texto; inputs >=16px como base evita zoom automático comum do iOS.
- Nome longo de família, categoria/descrição até limites atuais, e-mail até 254 e nome de arquivo até 255 devem quebrar sem overflow horizontal da página.
- Campo de data/arquivo usa controles nativos e aceita teclado. Não depender de arrastar para fechar teclado.
- `safe-area` ajuda apenas quando metadados/runtime permitem; validar em iPhone real antes de afirmar suporte ao recorte/home indicator. Não alterar metadata global sem revisar efeito fora do mobile.

### 9.3 Barreira de escopo desktop

M não muda seletores globais, defaults de componentes compartilhados ou fluxo desktop. A variante mobile deve ser uma apresentação dos mesmos dados e handlers compatíveis, com comportamento acessível específico de sua superfície. Não duplicar fetch ou executar efeito uma vez por árvore escondida. Resize não pode salvar nem descartar rascunho.

Corrigir parser de mensagens globalmente, fluxo de allowIncome, rollback de rede ou critério de cartão pode mudar desktop funcionalmente: isso está em C e exige aprovação separada de escopo, testes e preservação do visual. Aprovar M não inclui aprovação implícita de C. Se uma correção C for pré-requisito para fluxo novo seguro, bloquear apenas a entrega daquela fatia até decisão, sem esconder o defeito sob novo layout.

### 9.4 Equivalência ao cruzar 800/801px

Manter um estado lógico da tarefa e dados compartilhados, com apresentação adaptativa; não copiar o draft entre duas árvores montadas. Cruzar breakpoint não equivale a navegar, salvar, cancelar ou aplicar filtro. Uma pequena memória de superfície conserva o ponto mobile enquanto a pessoa apenas consulta o equivalente desktop. Se houver navegação explícita no desktop, ela passa a ser a origem válida ao voltar ao mobile; não ressuscitar uma tela anterior sobre a tarefa que a pessoa escolheu.

| Superfície em <=800 | Apresentação em >=801 | Retorno a <=800 sem nova navegação |
| --- | --- | --- |
| Mais | Resumo desktop atual, sem nova entrada Mais na sidebar | Retoma Mais; não dispara consulta extra apenas por resize |
| Resumo/Gastos/Entradas/Categorias/Relatório | Tela atual correspondente | Mesma tela e contexto |
| Seletor Lançar/período | Mesmo diálogo curto já existente no desktop | Mantém draft não aplicado e diálogo |
| Trocar carteira mobile aberto | Suspende diálogo mobile; sidebar desktop mostra somente família confirmada, sem novo overlay | Retoma draft não aplicado; seleção explícita na sidebar invalida esse draft |
| Nova saída/Nova entrada | Formulário desktop atual correspondente, mesmos campos/draft | Retoma tarefa mobile |
| Editar gasto/entrada/integrante | Modal desktop atual correspondente, com os mesmos valores de edição | Retoma tela de tarefa mobile; não abre segundo editor |
| Administração: índice/criar/permissões/integrantes | Painel admin atual completo, focando/rolando até o bloco equivalente, sem novos tabs desktop | Retoma a subseção mobile anterior se não houve outra escolha |
| Filtros mobile com draft aberto | Controles desktop atuais mostram apenas filtros já aplicados; draft fica suspenso em memória sem overlay novo | Reabre draft suspenso; alteração explícita de filtro desktop invalida esse draft |
| Configuração/mapeamento/prévia de importação | Mesmo passo do ImportWorkspace desktop atual | Retoma passo/página/seleções |
| Editor de linha em tela mobile | Diálogo atual de edição de prévia no desktop | Retoma edição mobile; mesmo draft |
| Histórico aberto enquanto revisão está suspensa | Workspace desktop atual, histórico visível e revisão preservada; foco no histórico | Retoma painel histórico e acesso à revisão suspensa |
| Resultado de importação | Conclusão do workspace atual, sem nova navegação desktop | Retoma conclusão mobile |
| Confirmação destrutiva já aberta | Conserva a mesma instância até fechar; não inicia outra confirmação ou outro request | Nunca substituir ou duplicar confirmação já aberta por resize |

Não migrar um `window.confirm` nativo já aberto: ele termina sob controle do navegador. Novas confirmações só consultam a superfície no momento de abrir e seguem o padrão desktop atual quando abertas em >=801. A continuidade de um diálogo mobile já aberto durante resize é uma exceção transitória para não perder a ação; não muda o fluxo de quem começou no desktop. Para as telas/diálogos adaptativos, manter foco no campo equivalente; se controle deixou de existir, focar título adequado sem executar ação. A passagem de quatro posições mobile para sidebar desktop não cria ou remove permissão.

## 10. Acessibilidade — requisitos verificáveis

1. Lang pt-BR, um h1 por tela ativa, headings em ordem e landmark main. Marca decorativa não duplica anúncio do nome.
2. Navegação com nome, destino ativo por aria-current; Lançar como ação com estado de diálogo, sem role tab mal implementado. Elementos escondidos fora da superfície não recebem foco.
3. Labels persistentes; required/optional explicados. Input de valor com nome acessível, ajuda e unidade sem duplicação confusa.
4. Erros por campo com aria-invalid e aria-describedby, resumo focável no submit se houver múltiplos; nenhuma instrução só por cor.
5. Diálogos com título/descrição, foco inicial estável, Escape, trap, fundo não interativo e retorno ao acionador. Cancelar em foco inicial nas confirmações destrutivas.
6. Botões de 44x44px no mínimo, primários/inputs de 48–52px, espaçamento entre Editar e Excluir; hitSlop nativo não vale na web.
7. Chips informam estado por aria-pressed; escolha única pode usar radio nativo com label, evitando recriar navegação por setas sem necessidade.
8. Itens de transação têm ordem de leitura descrição, natureza/valor, metadados e ações. Não colocar todos os filhos aria-hidden só para criar rótulo único que apague botões.
9. Barras são decorativas quando nome/valor já são lidos; não usar progressbar de orçamento para distribuição financeira que não representa progresso. Nome e total completos disponíveis como texto.
10. Valores negativos/positivos com sinais e rótulos; badges somente para fatos existentes. “Importado” não significa confirmado pelo banco se item ainda é prévia.
11. Reduced motion respeitado inclusive em scroll imperativo; skeleton sem animação quando solicitado.
12. Zoom de texto 200% sem perda; reflow a 320 CSS px; foco não obscurecido por toolbar/rodapé; contraste medido em estados reais.
13. Testar teclado, VoiceOver/Safari e TalkBack/Chrome no escopo disponível; registrar plataforma/limitação. Não declarar conformidade só por atributos presentes.

## 11. Adaptações fundamentadas no FINORA

Referências de seção são do documento fornecido; caminhos `src/...` citados por ele não estão neste repositório.

| Padrão documentado | Fonte FINORA | Adaptação proposta | O que permanece diferente |
| --- | --- | --- | --- |
| Um card principal e valores nunca cortados | 3.3, 4.6, 5.2 | Resultado mensal em verde profundo, cards secundários e fallback de empilhamento | Sem saldo consolidado, contas ativas ou variação mensal nova |
| Tokens disciplinados | 3.1–3.6 | Escala curta mobile, aliases de cores atuais, pares semânticos | Mantém creme/verde, bordas finas atuais e desktop; não copia “sem borda em tudo” |
| Filtros com draft/contagem/chips | 4.7, 6.12 | Categoria/pagamento existentes e contagem sobre mês completo; ações de aplicar/cancelar | Sem busca, situação, conta ou Todos os meses |
| Loading/erro/vazio distintos | 4.6, 5.13, 11.1 | Skeleton existente melhor alinhado, sem R$0 durante loading, vazio contextual | Não importar validador de integridade financeira nem tempos do Firebase |
| Feedback semântico | 5.12, 9.7, 11.4 | Tone explícito no mobile, erro junto da ação, sucesso não bloqueante | O próprio FINORA usa alert/confirm e sucesso modal; isso não será copiado |
| Campo sempre rotulado e erro local | 5.4, 9.10 | Field com label/ajuda/erro, parser atual e controle nativo | Sem máscara bancária nova, sem descrição limitada a 60 como no FINORA |
| Seletor acessível / data útil | 5.5–5.7, 11.6 | Select/date nativos, área de toque real, contexto e Hoje no período | Não bottom sheet para todo seletor nem navegação dia a dia obrigatória |
| Item com natureza/valor/metadados | 5.9 | Saída −, entrada +, todos os dados do contrato mobile | Sem planejada/cancelada/transferência, sem novo detalhe obrigatório |
| Confirmação com consequência | 9.4, 11.6 | Diálogo mobile com verbo/nome e aviso de todas parcelas ou lote | Sem arquivar/undo: o domínio atual usa exclusão definitiva |
| Revisão sem inventar dado | 6.14 | Prévia de arquivos atual, ausências explícitas, erro e confirmação | Não OCR, câmera, upload de imagem ou API do scanner do FINORA |
| Retorno de contexto por pilha | 2.4, 5.1 | Origem de UI em memória e retorno à lista | Sem React Navigation, sem copiar pilhas/rotas nativas ou mudar desktop |
| Privacidade global de valores | 5.10, 9.3 | Reconhecer como possível capacidade futura, fora desta fase | Não adicionar olho/PIN/sensores ou prometer proteção de sessão |
| Drill-down de relatório | 6.13, 12 | Manter como oportunidade futura, não incluir em M | Relatório atual tem tabela/print mensal, sem filtros analíticos novos |
| Idempotência e rede | 4.8, 9.5, 9.9 | Copiar honestidade do feedback, conferir estado antes de reenviar | Não prometer idempotência, sync em tempo real ou timeout seguro sem backend |

O FINORA é referência crítica: o documento registra chips web de 34px, contraste insuficiente de placeholder, foco web de modal não verificado, descrição espremida em 320px e limite desktop 480px. A proposta evita transportar essas limitações. Não há argumento de que ele seja globalmente melhor que o sistema atual.

## 12. Priorização por impacto, complexidade e risco

Complexidade é relativa: baixa = CSS/componente localizado; média = coordenação de estado/fluxos existentes; alta = vários fluxos/concorrência/prova de regressão. Não são estimativas de dias. P1 é alta prioridade de produto; P2 é melhoria importante; P3 refinamento. Não há incidente P0 estabelecido.

### 12.1 Pacote M — propostas mobile

| ID | Proposta | Prioridade / impacto | Complexidade | Risco de regressão | Dependência/limite |
| --- | --- | --- | --- | --- | --- |
| M01 | Acesso admin e troca de carteira por topo/Mais | P1 / desbloqueia tarefa mobile | Média | Alto: contexto de família | requireAdmin existente; isolamento e limpeza de estado |
| M02 | Quatro posições estáveis e retorno explícito | P2 / orientação e alvos maiores | Média | Médio: hábito/navegação | Confirmar proposta; não altera desktop/history global |
| M03 | Cards, valores completos, espaços/tipos | P2 / leitura financeira | Baixa–média | Médio: overflow/totais | Mesmas fórmulas e limites; sem agregação nova |
| M04 | Campos/ações acessíveis e task frame mobile | P1 / concluir tarefas e teclado | Média | Alto: submit/draft/resize | Manter parsers e contratos |
| M05 | Feedback mobile com tone explícito e erro local | P1 / confiança | Média | Médio: leitores/estados | Não inferir por palavras; C se afetar componente global |
| M06 | Filtros draft, contagem e chips atuais | P2 / consulta mais clara | Média | Médio: draft versus aplicado | Mesmas opções/ordem, 50 gastos |
| M07 | Prévia mobile com todos os campos e revisão protegida | P1 / evitar erro de conferência | Média–alta | Alto: seleção e unmount | Sem mudar classificadores; etapa de sucesso persistente |
| M08 | Confirmação consistente no mobile | P1 / prevenção destrutiva | Média | Alto: parcelas/lotes | Mesmo DELETE, sem undo/arquivamento |
| M09 | Categorias/Mais/relatório ajustados | P2 / consistência e acesso | Baixa–média | Médio: print/natureza | Print e regras intactos |
| M10 | Tablet compacto, safe-area, zoom e movimento | P2 / acessibilidade/responsividade | Média | Médio: 800/801 e teclado | >=801 e print baseline protegidos |

### 12.2 Pacote C — correções compartilhadas, aprovação própria

| ID | Origem | Trabalho a propor separadamente | Impacto/risco |
| --- | --- | --- | --- |
| C01 | A02 | Recarregar receitas/categorias ao reativar allowIncome e evitar número incompleto | P1; pode mudar comportamento desktop; pré-requisito para liberar esse fluxo com confiança |
| C02 | A03/A10 | Capturar rede, recuperar exclusão otimista e bloquear envio por operação globalmente | P1; muda handlers compartilhados, exige testes de falha/retorno |
| C03 | A04/A05 | Corrigir notices e semântica/foco de modais no desktop também | P1/P2; ultrapassa desktop funcional intocado apesar de manter visual |
| C04 | A06 | Unificar critério de cartão por cadastro e revisar labels/totais apresentados | P2; decisão de apresentação agregada com efeito no desktop |
| C05 | V01/V02/V06/V07/V09 | Reproduzir/corrigir concorrência e contrato de resultado/idempotência quando necessário | Investigação prioritária; pode exigir backend, fora de M |
| C06 | V03/V04 e A18 | Decidir integridade/proveniência e semântica de allowIncome em DELETE | Regra/contrato; não “resolver” no CSS ou esconder ação apenas |

#### Dependências explícitas de liberação por fluxo

M pode organizar componentes, drafts, mensagens locais e retorno da superfície mobile, mas não pode afirmar garantias de escrita que o handler compartilhado não entrega. Não duplicar validação financeira ou construir um segundo serviço de API como atalho para evitar aprovação C. Quando um handler não expõe resultado suficiente, o adaptador visual não consegue inventá-lo: a fatia permanece sem liberação até C correspondente.

| Fluxo/fatia | Trabalho local permitido em M | Correção necessária para cumprir todos os aceites de envio |
| --- | --- | --- |
| Resumo, listas, filtro e relatório somente leitura | Layout, draft de filtro, contagem, vazio/erro e navegação sobre respostas existentes | Nenhuma C obrigatória para apresentação; reativação de receitas é exceção abaixo |
| Trocar carteira/retornar de tarefa | Estado da superfície, origem e proteção contra descarte; seleção usa caminho autorizado atual | C05/V07 se teste de escrita pendente + troca revelar resposta aplicada em contexto errado; não liberar esse cenário sem reconciliação comprovada |
| Novo gasto/nova entrada | Campos/labels, busy já existente, feedback confirmado e de falha no mobile | C02 para contrato explícito de resultado desconhecido/reconciliação; o fluxo atual tem catch, mas não comprova idempotência |
| Editar gasto/entrada; CRUD de categorias/pagamentos/integrantes; criar família | Anatomia, acessibilidade e draft na apresentação mobile | C02 para captura de rede e busy uniforme dos handlers; C05 apenas para cenários concorrentes que dependam de backend |
| Excluir gasto/categoria | Confirmação mobile, foco e busy/erro local já existentes | Nenhuma C para aparência do fluxo existente; resultado incerto/concorrência material depende de C02/C05 e deve ser registrado como limite até resolver |
| Excluir entrada/integrante/lote | Diálogo mobile equivalente, sem mudar alcance do DELETE | C02 para recuperação de rejeição e resultado desconhecido; excluir entrada tem rollback incompleto confirmado |
| Alterar allowIncome | Exibir configuração/estado e busy por alvo, sem cálculo novo | C01 obrigatória antes de liberar reativação da carteira corrente; C02 para falha de rede uniforme |
| Importar: configurar/mapear/revisar | Paridade de dados, labels, seleção/draft/histórico suspenso | Nenhuma C para passos sem persistência; parser/regras intocados |
| Importar: confirmar e concluir | Continuidade da superfície mobile durante refresh e conclusão legível | C02 para resultado de commit desconhecido; C05 se houver contrato novo de idempotência. Sem estes, não alegar reenvio seguro |
| Arrumar avisos/foco no desktop | Fora de M | C03, opt-in explícito; novo mobile não autoriza substituir defaults desktop |

Os critérios da seção 14 cobrem o produto final proposto e suas dependências, não significam que todas as linhas possam ser entregues só com M. Na ausência de aprovação C, entregar apenas fatias M independentes revisáveis; não declarar o redesign integral pronto nem publicar os fluxos dependentes com falsas garantias. Essa decisão não bloqueia a produção deste documento.

### 12.3 Fora desta fase, sem aprovação implícita

F01: contas/saldo inicial/transferências/conciliação. F02: orçamento/metas/compromissos/planejadas/canceladas/recorrência. F03: OCR/câmera/sensores/PIN/biometria/ocultar valores. F04: arquivamento, soft delete, undo ou reversão histórica de aprendizado. F05: novas telas de gestão de pagamentos, embora PATCH/DELETE existam na API. F06: busca textual, filtros adicionais, Todos os meses, relatórios multimestre, drill-down e exportação de dados além de print. F07: idempotência de API, fila offline, tempo real ou troca de stack. F08: URL/history navegável de formulários ou persistência de drafts.

Esses itens não são perguntas obrigatórias para concluir esta especificação. Apenas exigem autorização se forem desejados depois. Nenhum deve ser implementado para “completar o premium”.

## 13. Estratégia incremental futura

Esta sequência descreve como reduzir risco depois da aprovação; não é ordem de execução agora. Cada fatia deve ser revisável e validada antes da próxima. Não incluir migração, deploy ou publicação como consequência automática.

| Fase | Entrega futura | Critério de saída |
| --- | --- | --- |
| 0 — Baseline | Registrar telas/layout desktop e print com fixtures isoladas, mapa de contratos e cenários atuais | Estado conhecido, sem dados reais; confirmar 800/801 e permissões |
| 1 — Fundação mobile | Tokens locais, alvos/tipografia, card/value/field/notice mobile | Sem alteração visual/funcional >=801; contraste/zoom e sem duplicar requests |
| 2 — Navegação e admin | Mais, topo/carteira, rodapé escolhido, acesso autorizado e retornos | Todas tarefas acessíveis com e sem allowIncome; não mistura contextos |
| 3 — Consulta | Resumo, Gastos/Entradas, filtros/contagem/chips e paginação | Mesmos conjuntos, ordem e totais da baseline para cada fixture |
| 4 — Formulários e confirmações | Criar/editar, inline creation, discard/erros/foco | Mesmos payloads e validações; rede/descarte/resize testados; C necessário aprovado antes |
| 5 — Importação | Config/mapa/prévia completa, edição/bulk, resultado e histórico | Mesmas linhas/seleções/centavos e competência, sem enviar duas vezes |
| 6 — Fechamento mobile | Categorias/relatório/acesso/404, tablet, teclado, safe-area e reduced motion | Matriz de regressão completa e sem diferença desktop/print não autorizada |

Antes de cada fase, verificar se depende de C. Não modificar regra compartilhada apenas para fazer snapshot passar. Evitar ampliar a cobertura de estética de desktop por reutilizar token global. Se necessário refatorar componente compartilhado, manter default atual e provar que adaptação mobile não alterou handlers/markup significativo do desktop. Revisão de PR futura deve distinguir M e C em títulos/descrição.

Não é requisito adicionar uma biblioteca de UI, sheet, formulário, toast ou gráficos. O conjunto atual cobre os fundamentos. Componentes acessíveis customizados só se o controle nativo existente não cumprir necessidade concreta e houver teste adequado.

## 14. Critérios de aceite e matriz de regressão

São verificações **futuras**, não executadas nesta especificação. Usar ambiente descartável com contas/famílias sintéticas e banco isolado; nenhuma fixture vem de dados reais. A inicialização atual pode gravar bootstrap mesmo durante GET, portanto não testar contra produção nem banco local habitual sem isolar.

### 14.1 Matriz de apresentação e interação

| Cenário | Aceite |
| --- | --- |
| 320/360/390/430px | Sem rolagem horizontal da página; nome/valor/metadados/ações legíveis e campos alcançáveis |
| 600/768/800px | Tablet compacto aproveita largura sem coluna artificial de 480 e mantém todas as ações |
| 801/1024/1280/1440px | Layout, sidebar, tabelas, botões e fluxos equivalentes à baseline desktop; sem novo rodapé/limite ou mudança de defaults |
| Resize 800 <-> 801 durante edição | Sem perda de dados, envio duplicado, draft cruzado ou foco preso invisível |
| Texto 200%, reflow 320, nomes máximos | Sem truncar dinheiro, e-mails, ações ou erro; layout cresce em altura |
| Valor máximo por registro e soma maior | Mostra valor completo, sem K/M/ellipsis, incluindo sinal |
| Teclado iOS/Android | Campo, erro e ação acessíveis por scroll; rodapé não cobre conteúdo; zoom permitido |
| Reduced motion | Sem deslocamentos/smooth scroll imperativo; informação permanece perceptível |
| Leitor de tela/teclado | Ordem, rótulos/estado e foco corretos nos filtros, diálogos e listas; fundo de modal não acessível |
| Print de viewport 390 e 1280 | Mesmas linhas/totais e A4 da baseline, sem shell/ações mobile; sem corte por wrapper novo |

### 14.2 Cenários de domínio preservado

| Cenário | Aceite |
| --- | --- |
| Membro normal versus admin | Normal sem seletor/admin/e-mails; admin acessa tudo autorizado no mobile |
| Família A versus B | Nenhum dado/draft/opção anterior aparece após troca; requests mantêm header correto; 403 sem fallback indevido |
| allowIncome false | Sem link/form/categoria/valor de entrada; Resumo só gastos; Lançar direto saída |
| allowIncome true | Entrada/lista/categoria e saldo correto acessíveis; sem capacidade nova de fatura |
| Reativação com receitas antigas | Após C01 aprovado, só exibir saldo quando nova leitura completa; sem zero transitório apresentado como real |
| Gasto manual sem categoria | Salva com null e apresentação Sem categoria, mantendo demais campos obrigatórios |
| Receita sem categoria ou pessoa inválida | Mesma recusa e dados preservados; não relaxar regra para seguir FINORA |
| Parcela com resto e fim de mês | Mesma soma de centavos/datas; valor sintético de 1.000 centavos em 3 mantém 334/333/333 |
| Editar parcela/excluir compra | Edição só uma; exclusão remove todas restantes com aviso explícito, inclusive meses fora da consulta |
| Importado sem detalhes | Valor válido e competência preservados; UI não inventa data/pessoa/pagamento |
| Importado com data divergente | Mostra data original/aviso e soma no referenceMonth escolhido |
| Filtros e 51/101 gastos | Mesmos registros e totais em todas páginas, contagem antes de aplicar; cancelar não aplica draft |
| Receita legada sem categoria | Opção atual Sem categoria quando pertinente; sem esconder registro |
| Categoria vinculada e duplicada | Mesmos 409; sem oferecer excluir forçado ou arquivar inexistente |
| Renomear/remover integrante | Mesma autorização e histórico mantido; não reescrever person dos lançamentos |

### 14.3 Importação e falhas

| Cenário | Aceite |
| --- | --- |
| XLSX/XLS/CSV/PDF digital | Fluxos existentes e worker PDF funcionam; sem biblioteca nova necessária |
| Primeira aba e cabeçalhos | Mesma leitura/mapeamento, valor obrigatório e detalhes opcionais |
| PDF sem texto/arquivo ilegível | Erro e alternativa verdadeira; nenhum lote confirmado |
| Acima de 10MB/5.000 linhas ou JSON inválido | Mesmo limite/rejeição; UI não esconde aviso nem promete processamento ilimitado |
| Negativo/estorno/duplicidade/valor ausente | Avisos/seleções iniciais iguais; revisão possível conforme regra atual |
| Seleção global e bulk em páginas distintas | Totais/contagem incluem selecionados de todas as páginas, não só visíveis |
| Editor de linha | Salva prévia, não despesa; cancelamento não perde demais revisões; erro aparece na própria edição |
| Troca arquivo/mês/carteira com revisão | Confirma descarte antes; cancelar conserva revisão; sem transferir dados de família |
| Sucesso + refresh pai | Resultado permanece legível até ação do usuário; histórico e listas refletem batch confirmado |
| Excluir item/lote | Mesmo alcance da API; confirmações nomeiam alvo; não prometer rollback de regra aprendida |
| 400/403/409/413/415/429/500/503 | Erro correspondente em contexto, sem ícone/status de sucesso; retry só quando apropriado |
| Fetch rejeita depois de submit | Texto de resultado desconhecido; sem “Nada foi gravado”/“retry não duplica”; não reenvia automaticamente |
| Duplo toque e resposta tardia | Uma operação ativa por formulário, resultado reconciliado com origem; investigar V07 antes de alegar proteção completa |

### 14.4 Provas a coletar

- Comparação de payloads e resultados dos cenários de domínio; não usar apenas regex de código como prova de fluxo.
- Testes unitários úteis para contagem de filtros, estados/contexto e semântica de notice, sem espelhar CSS.
- Integração local dos endpoints existentes e testes de navegador das tarefas críticas quando ambiente seguro estiver disponível.
- Capturas comparáveis desktop/print e mobile com fixtures; revisão visual limitada a rodada batida e confirmação após correções.
- Resultado real de build/lint/testes e checagem de tipos, com falhas preexistentes separadas de regressões. Não declarar tsc aprovado com base apenas no build.
- Registro explícito das plataformas não testadas; sem declarar WCAG ou paridade de produção por inspeção de markup.

## 15. Proteção de produção e riscos residuais

| Risco | Proteção exigida na etapa futura |
| --- | --- |
| Um token mobile alterar desktop | Escopo screen <=800 com prefixos; comparação >=801 e defaults intactos |
| Compartilhar componente mudar comportamento desktop | Separar M de C; não substituir handler global silenciosamente; gate de aprovação C |
| Draft/resultado de uma família aparecer em outra | Contexto de origem explícito; limpeza antes de confirmar troca e bloqueio durante envio |
| “Premium” esconder metadados/ações | Paridade completa da lista/prévia; nenhuma ação exclusivamente por gesto/hover |
| Valor mensal parecer saldo bancário | Rótulo/ajuda claros, sem termos do FINORA de conta/consolidado |
| Inclusão de nova regra no fluxo de confirmação | Mesmos payloads, competência e limites; validar qualquer alteração de contrato separadamente |
| Reenvio duplicar importação/gasto | Não prometer idempotência; conferir resultado; backend idempotente é F/C separado |
| GET de teste escrever bootstrap | Ambiente e D1 descartáveis, sem apontar para produção |
| Arquivo ou dado financeiro vazar por debug | Não gravar linhas/arquivos em logs, URLs, analytics ou screenshots reais |
| Descarte de prévia por desmontagem | Workspace mantém estado local ao alternar histórico/revisão e conclusão durante refresh |
| Print ser afetado por CSS de mobile | Media screen, wrappers neutros no print e fixture longa em duas viewports |
| Confiança excessiva no documento FINORA | Atribuição de fonte; não afirmar implementação/capturas verificadas aqui |

Nenhuma etapa desta especificação exige deploy, mudança de secrets, schema ou migrações. Um futuro pedido de implementação é autorização diferente de publicação. Rollback futuro deve usar o mecanismo de versão existente e remover a fatia mobile de forma revisável, sem restauração de banco ou comando Git destrutivo automático. Não introduzir feature flag de infraestrutura apenas para esta proposta.

## 16. Decisões pendentes e aprovações realmente necessárias

### 16.1 Revisão da proposta, antes de implementar M

O ponto de produto mais relevante é a barra de **quatro posições estáveis**, com Entradas em Mais e no card do Resumo. É uma escolha de navegação, não financeira. A alternativa de cinco posições nas famílias com receitas preserva acesso direto a Entradas mas mantém composição condicional. O arquivo recomenda quatro; a implementação deve aguardar a escolha/revisão do usuário.

Os demais detalhes de M estão suficientemente especificados para revisão conjunta: telas completas, task frame para edição longa, filtros com draft/contagem, contexto em memória, tokens mobile e metadados completos. Eles não autorizam execução nesta etapa. Ajustes finos de padding/ícone dentro dos limites de acesso/contraste podem ser resolvidos na implementação futura sem rodada de permissão para cada valor.

### 16.2 Aprovação separada de escopo

- **C01–C06:** se desejadas, correções de lógica compartilhada/backend e seu efeito funcional no desktop precisam ser explicitamente incluídos em outro pedido. Não são absorvidas pela aprovação do visual mobile.
- **F01–F08:** qualquer capacidade nova descrita na seção 12.3 precisa de decisão específica. Não há necessidade de aprovar/rejeitar todas agora para revisar M.
- **Produção:** publicação, migrações, configuração ou acesso a dados reais continuam fora desta especificação e dependem de solicitação futura própria.

Não há questão aberta de stack, banco, paleta ou cálculos: o pedido já as resolve. Não foi necessária informação pessoal ou financeira real para formular a proposta.

## 17. Rastreabilidade dos arquivos analisados

| Área | Fonte local e contribuição |
| --- | --- |
| Identidade/contexto | `PRODUCT.md`, `DESIGN.md`: famílias, princípios, verde/creme e padrões atuais |
| Inventário/certeza | `docs/AUDITORIA_SISTEMA_FINANCEIRO_ATUAL.md`: F01–F19, A01–A19, V01–V12 |
| Referência externa | `FINORA_REFERENCIA_UX_UI_PARA_CODEX.md`: seções 2.4; 3; 4.6–4.9; 5; 6.12–6.14; 9.4–9.10; 11; 12 |
| Shell/telas/handlers | `app/components/finance-dashboard.tsx`: tabs, formulários, permissões de UI, notice e fluxos; `app/components/app-shell.tsx`: sidebar/header/mobile |
| Primitives | `app/components/ui.tsx`: Panel, EmptyState, StatusNotice, LoadingSkeleton, DialogFrame |
| Dinheiro/listas/gráficos | `app/components/finance-summary.tsx`, `transactions.tsx`, `app/lib/finance-ui.ts` |
| CSS/responsividade | `app/globals.css`: tokens, campos, tipografia, 1100/800/430 e print; `app/layout.tsx`: contexto da superfície web registrado na auditoria |
| Dados/cache/competência | `app/lib/finance-client.ts`, `finance-months.ts`, `app/lib/server/finance-data.ts`, `app/page.tsx` por auditoria |
| Importação | `app/components/imports/{file-step,column-mapper,preview-table,preview-cards,import-workspace,import-history}.tsx`; validação/tipos/parsers/classificador em `app/lib/imports/` |
| Regras e autorização | `app/lib/validation.ts`, APIs finance/admin/imports, `db/tenancy.ts`, `db/schema.ts`, expense-deletion — contratos inspecionados na auditoria, pontos relevantes reconferidos |
| Infra e qualidade | `package.json`, worker/vite/build, tests e scripts — base registrada na auditoria, sem nova execução nesta etapa |

Este documento propõe uma superfície mobile mais clara e consistente a partir das capacidades reais. Não registra mudanças como concluídas, não certifica comportamento em produção e não substitui a validação dos riscos técnicos antes da implementação correspondente.
