# Contas a pagar e receber — interface (Fase 4.3)

Interface sobre `/api/commitments` e `/api/commitments/settlements`. Sem mudança de schema nem de regras financeiras. Única adição de backend: `summary` (somente leitura) no `GET /api/commitments`.

## Navegação

- Mobile: menu **Mais → Organizar → Contas a Pagar e Receber**. As quatro abas inferiores (Resumo, Extrato, Lançar, Mais) não mudam; a aba Mais fica ativa nesta tela.
- Desktop: item **Contas a pagar e receber** na barra lateral e no menu Mais do desktop. O cabeçalho padrão nomeia a tela; o seletor de mês é ocultado porque não se aplica.
- Voltar/Avançar: detalhe, cadastro, edição e baixa são diálogos empilháveis; o Voltar fecha o diálogo do topo. Os filtros ficam no histórico (`useMobileViewState`).
- A tela é montada para a família carregada (`key` = família) e só aparece quando os dados do painel pertencem à família selecionada.

## Tela

- Resumo por tipo em cartões claros, no padrão do Resumo: **saldo pendente** (restante, nunca o valor original) em vermelho para pagar e verde para receber, quantidade em aberto, atrasadas, parciais e selo discreto com o valor atrasado. Verde sólido fica reservado para a ação principal; cartões empilham até 520 px. Vem do `summary` calculado no servidor sobre **todo** o conjunto filtrado (não só a página carregada).
- Lista por vencimento: selo de data ("05 NOV", laranja quando atrasada), descrição (até 3 linhas), tipo, categoria, valor pendente em linha própria ("pendente de R$ X" se parcial; valor original em cinza se encerrada) e situação (Pendente, Parcial, Atrasada, Quitada, Cancelada).
- Filtros: tipo (Todas, A pagar, A receber — oculto sem entradas), situação (em aberto, atrasadas, pendentes, parciais, quitadas, canceladas, todas) e vencimento (qualquer data, este mês, próximos 30 dias, personalizado).
- Paginação por cursor ("Carregar mais contas"). Estados de carregamento, vazio, erro com nova tentativa e avisos de sucesso.

## Cadastro e edição

Tipo (somente no cadastro; "A receber" desabilitado sem entradas), descrição, valor total, vencimento e categoria compatível com o tipo (opcional). Na edição o tipo é fixo e o valor não pode ficar abaixo do já pago/recebido (validação local + servidor). Erros preservam os dados digitados; fechar com alterações pede confirmação.

## Detalhe

Restante (cartão claro, valor na cor do tipo) e situação em destaque; valor original, pago/recebido, restante, vencimento, categoria e situação; histórico das baixas (data efetiva, valor, tipo de lançamento, forma de pagamento, integrante e nº do lançamento no Extrato), somente leitura. Ações exibidas apenas quando o backend permite: registrar baixa (pendente/parcial), editar, cancelar conta/restante (com confirmação), reativar (cancelada com saldo) e excluir (somente sem baixas, com confirmação). Recebíveis de famílias sem entradas ficam somente para consulta.

## Registro de pagamento/recebimento

- Valor (padrão = restante informado pelo servidor), atalho "Quitar o restante", data efetiva (padrão hoje, sem datas futuras), forma de pagamento (pagamentos), integrante e categoria quando o compromisso não tem uma.
- Prévia em centavos inteiros: valor contabilizado, tipo/data do lançamento e saldo que restará.
- Aviso de que a baixa não pode ser desfeita nesta versão e confirmação explícita obrigatória.
- **Segurança:** uma chave de idempotência por diálogo (tentativa lógica), reutilizada em todos os envios. Bloqueio de envio duplicado. Timeout, falha de rede, 5xx ou resposta inválida → estado **incerto**: campos bloqueados e "Tentar novamente" reenvia exatamente o mesmo corpo e a mesma chave. Repetição (`replayed`) mostra "já estava registrado" sem nova movimentação. 409/404 mostram a mensagem do servidor e recarregam o compromisso; conflito de chave bloqueia o formulário e pede conferência.
- Nada é considerado confirmado antes da resposta validada do servidor; saldos exibidos sempre vêm da API.
- **Retorno automático:** após confirmação (ou repetição) do servidor, o formulário e o detalhe fecham e a tela volta à lista com a mesma família e os mesmos filtros, recarregada, exibindo "Pagamento/Recebimento de R$ X registrado." O valor do aviso é renderizado no momento da exibição e respeita a privacidade (versão falada com "valor oculto"). O detalhe fecha somente depois que o formulário de baixa desmontou, para que a restauração do conteúdo inerte dos diálogos empilhados aconteça na ordem correta. Falha ou resultado incerto não fecham nada nem anunciam sucesso.
- **Operação sem confirmação:** após timeout/resposta perdida, a operação (chave e corpo exatos) fica registrada por família no `sessionStorage` e em memória, sobrevivendo a navegação, fechamento dos diálogos e recarregamento. A linha mostra "Confirmação pendente"; o detalhe avisa e troca a ação por "Resolver pagamento/recebimento pendente" (exclusão oculta) — nenhuma nova baixa independente é oferecida para esse compromisso. Reabrir o formulário sempre retoma a mesma operação, com campos bloqueados, e oferece apenas "Verificar no servidor" (consulta o histórico, que expõe a `idempotencyKey` de cada baixa somente à própria família) e "Enviar com a mesma identificação" (grava no máximo uma vez ou devolve a baixa existente). "Ainda não encontrada" **não** é prova de que a operação nunca será gravada (a requisição original pode estar em trânsito); não há descarte. O estado pendente só termina com sucesso inequívoco (confirmada, repetida ou encontrada pela chave), com recusa definitiva da única requisição enviada com a chave, ou quando o compromisso deixa de existir (404; o ID nunca é reutilizado, então a original não pode mais ser gravada). Uma recusa 4xx de um reenvio mantém a pendência, pois a requisição original ainda pode chegar. O backend não possui cancelamento definitivo de uma chave, e nenhum foi criado.

## Integrações

Após uma baixa confirmada (ou repetida), os detalhes e a lista são recarregados. Ao fechar o detalhe, o painel invalida os caches e recarrega Resumo, Extrato e Relatórios, e repassa `affectedMonths` à fila de alertas da Fase 3.3. A entrega ocorre ao fechar o detalhe porque o diálogo modal torna o restante da página inerte: assim o aviso de meta é anunciado e pode ser dispensado. Falhas nos alertas aparecem separadamente e não afetam a baixa; o servidor garante um único aviso por patamar.

## Privacidade e acessibilidade

Valores ocultos (olho no cabeçalho, mobile) em textos e rótulos acessíveis (`valor oculto`). Linhas com rótulo completo para leitor de tela, foco gerenciado nos diálogos, teclado, rótulos e mensagens de erro associados aos campos, áreas de toque ≥ 44 px, layout sem rolagem horizontal a partir de 320 px.

## Verificação

- `tests/commitment-presentation.test.mjs`: navegação, linha e resumo (inclusive privados), validação estrita das respostas, filtros, datas, ações permitidas, prévia, chave de idempotência e classificação de envios (confirmado, repetido, recusado, conflito de chave, incerto, timeout).
- `tests/commitments.test.mjs`: `summary` sobre todo o conjunto filtrado e com saldos restantes.
- Validação de navegador (Playwright) somente numa cópia descartável do D1 local servida em porta própria; o D1 da revisão não recebe dados de teste.

## Estornos (Fase 4.4.2)

- **Histórico:** cada baixa mostra data, valor, forma de pagamento, integrante e nº do lançamento. Baixas estornadas permanecem visíveis, em ordem cronológica, com selo "Estornado", valor riscado e "Ver estorno" (justificativa, data e autoria vindas do backend) e a explicação de que não compõem o valor pago/recebido. Não há estorno de estorno.
- **Ação:** "Estornar pagamento/recebimento" aparece somente na linha de cada baixa elegível (válida, de conta utilizável — inclusive cancelada); não existe botão genérico. Estilo discreto em vermelho, distinto das ações de pagamento.
- **Formulário:** conta, tipo, valor e data efetiva originais (somente leitura), registro de origem, explicação do efeito na competência original ("não é uma exclusão"), justificativa obrigatória (3–300 caracteres, mesma normalização do servidor) e confirmação explícita. Botão de perigo, bloqueio de clique duplo.
- **Segurança:** uma chave por intenção de estorno, reutilizada em todo reenvio e preservada por família no `sessionStorage` (fechamento, navegação e recarregamento). Resultado incerto → campos bloqueados, "Verificar no servidor" (consulta o histórico) ou "Enviar com a mesma identificação"; sem descarte. Como o banco permite um único estorno por baixa, a pendência termina quando o histórico mostra a baixa estornada (inclusive ao reabrir o detalhe), com 201/200, com 409 "já foi estornada", com 404 ou com a recusa definitiva da única tentativa. Recusas 4xx de um reenvio mantêm a pendência.
- **Após confirmação:** os diálogos fecham e a tela volta à lista (mesmo fluxo aprovado das baixas), com filtros e família preservados, aviso discreto "Estorno do pagamento de R$ X registrado" (com privacidade) e recarga de Resumo, Extrato, Relatórios e Metas; `affectedMonths` (competência original) é repassado à fila de alertas. Alertas já emitidos permanecem.
- **Exclusão:** contas com qualquer baixa — inclusive estornada — não oferecem "Excluir conta", como no backend.

## Operações pendentes por pessoa (correções pré-publicação)

- **Isolamento:** pagamentos e estornos sem confirmação ficam em `sessionStorage` com a chave `ff-commitment-pending:<família>:<pessoa>` / `ff-reversal-pending:<família>:<pessoa>`. "Pessoa" é um identificador opaco (`viewerKey`, os primeiros 128 bits do SHA-256 do e-mail autenticado), enviado pelo servidor em `/api/finance`. Outra pessoa conectada na mesma aba nunca vê, retoma nem reenvia essas operações. Sem identificador válido, as pendências ficam só em memória.
- **Justificativa do estorno:** fica só em memória e nunca vai para o navegador. Depois de recarregar a página, a pessoa digita a justificativa de novo para reenviar com a mesma chave. "Verificar no servidor" não precisa dela. Isso não cria risco de duplicidade: o banco aceita um único estorno por baixa, e uma chave já gravada com outra justificativa é recusada (409) e resolvida pela verificação do histórico.
- **Logout:** o aplicativo não tem botão de saída próprio; a rota `/signout-with-chatgpt` pertence à plataforma. As pendências de outras pessoas **não são apagadas automaticamente**. Apagá-las removeria a proteção de quem as criou contra pagar duas vezes, caso volte à mesma aba antes de confirmar. Decisão: priorizar evitar duplicidade. A exposição é limitada porque o `sessionStorage` é por aba e some ao fechá-la, as pendências contêm só identificadores, valores e datas (nunca a justificativa) e ficam invisíveis para as outras pessoas.
