# Auditoria do sistema financeiro atual — Finanças da Família

**Data:** 13/11/2026, referência de calendário America/Sao_Paulo.  
**Repositório:** Fluxo-de-caixa. **Revisão local:** `243b7642c54afe1e707d8e0e87fdaeab7ffe17f0`.  
**Finalidade:** registrar a implementação atual para uma futura comparação com o FINORA, sem implementar melhorias ou escolher antecipadamente um vencedor.

## 1. Resumo executivo

O produto implementado é um painel web financeiro compartilhado por família, denominado **Finanças da Família**. Não é apenas um controle individual: possui separação de carteiras, integrantes autorizados e um administrador global. O núcleo cobre gastos, receitas opcionais, parcelas, categorias, pagamentos, resumo mensal, relatório imprimível e importação de Excel/CSV/PDF digital com conferência e categorização determinística.

A aplicação concentra a experiência em uma única rota `/`, com telas alternadas por estado React. O frontend usa React/TypeScript e CSS próprio; a API segue Route Handlers compatíveis com Next App Router, compilados por Vinext/Vite para Cloudflare Workers. Drizzle acessa Cloudflare D1/SQLite. O servidor carrega o mês corrente e seus vizinhos; o navegador mantém cache temporário em memória e atualiza alguns lançamentos de forma otimista.

As bases que merecem ser preservadas são a representação monetária em centavos, a distribuição exata dos restos no parcelamento, a validação compartilhada, os filtros por família, a separação explícita entre data da compra e mês contábil importado, o processamento local de arquivos e as barreiras de privacidade em respostas e logs. Isso não comprova que a produção esteja configurada corretamente: a identidade depende de cabeçalhos fornecidos por uma borda confiável, cuja configuração não está demonstrada no repositório.

Os principais problemas confirmados por leitura são:

1. **Administração inacessível pela navegação mobile:** seletor de família e entrada administrativa ficam ocultos em até 800 px, sem substitutos no menu inferior.
2. **Reativação de receitas com dados incompletos:** alterar `allowIncome` atualiza a flag local, mas não busca receitas/categorias que foram omitidas no carregamento anterior. O resumo pode temporariamente mostrar saldo incorreto até outra leitura.
3. **Recuperação de rede inconsistente:** várias operações não possuem `try/catch`; a exclusão otimista de receitas não restaura o item quando `fetch` rejeita.
4. **Erros visualmente classificados como sucesso:** o tom do aviso depende de palavras da mensagem. Mensagens começando com “Informe”, “Selecione”, “Falha” e “Essa” podem receber estilo e semântica de sucesso.
5. **Acessibilidade desigual nos diálogos:** há um componente com contenção/restauração de foco, mas as edições de gasto, entrada e integrante o duplicam sem essas proteções.
6. **Pagamentos com duas definições de cartão:** o gráfico agrupa por prefixo legado `cartao`, enquanto indicadores e parcelamento usam `isCard`.
7. **Limitações de confiabilidade:** 24 arquivos de testes são encontrados, porém parte relevante verifica texto-fonte por expressões regulares; não há evidência de uma suíte E2E de navegador ou de cobertura visual automatizada.

Existem ainda hipóteses concretas sobre concorrência, integridade de totais dos lotes e referências de categorias, detalhadas adiante sem tratá-las como incidentes de produção. Não foi demonstrada vulnerabilidade explorável de produção nesta auditoria.

## 2. Método, limites e leitura das evidências

### 2.1 O que foi feito

- Inventário de arquivos versionáveis, incluindo arquivos ocultos relevantes e exclusão de dependências, caches e artefatos gerados.
- Leitura de páginas, componentes, quatro módulos de API, regras de negócio, autenticação, schema, oito migrações SQL, configuração de build e Worker.
- Inspeção da estrutura da suíte, testes representativos, scripts de segurança e documentação de produto/design/planos.
- Rastreamento dos fluxos do JSX até a API e persistência, com confronto entre intenção documentada e implementação.
- Consulta Git somente de leitura para registrar revisão e estado inicial; o estado inicial estava limpo.
- Criação deste documento como única alteração intencional.

### 2.2 O que não foi feito

Não foram iniciados servidores, builds, testes, migrações ou scripts do projeto. Não foram consultados dados financeiros, arquivos de ambiente, secrets, controles da hospedagem ou o banco de produção. Não houve navegação autenticada, captura visual, simulação em dispositivo, instalação de dependências, deploy ou comandos Git de escrita.

O motivo técnico para não iniciar a aplicação é concreto: `requireHousehold` pode cadastrar família/integrantes, vincular identidade e reassociar registros legados durante uma leitura. Além disso, não foi estabelecido um ambiente de execução com rede externa bloqueada, ambiente limpo, fonte somente leitura e limites de recursos para código do projeto. A orientação de segurança utilizada exige esses controles para execução. A análise estática e a documentação continuaram normalmente.

O carregador auxiliar de contexto do Impeccable foi tentado, mas não executou a análise porque o mecanismo não estava instalado e exigiria instalação/cache fora do escopo. `PRODUCT.md` e `DESIGN.md` foram lidos diretamente. O detector visual não rodou.

### 2.3 Vocabulário de certeza e situação

| Termo | Significado neste documento |
| --- | --- |
| Implementado | Caminho de código existente, conectado à interface/API quando indicado; não significa validado em produção |
| Parcial | Parte do recurso existe, mas há lacuna de interface, integração ou consistência |
| Planejado/adiado | Intenção explícita em documentação, sem implementação correspondente encontrada |
| Não encontrado | Não localizado no escopo; não é uma promessa de produto nem necessariamente um defeito |
| Confirmado por código | Condição demonstrada por fluxo, seleção, cálculo ou CSS; não implica reprodução em navegador |
| Requer validação | Resultado depende de concorrência, runtime, configuração externa ou observação visual ainda não executada |

**Prioridade:** P1 = impacto alto em tarefa, correção de informação ou integridade; P2 = impacto moderado, inconsistência ou contorno disponível; P3 = manutenção/polimento. P0 seria interrupção generalizada ou comprometimento grave comprovado; nenhum foi estabelecido. As prioridades de produto não são classificação de gravidade de vulnerabilidade.

### 2.4 Como localizar as referências

Caminhos são relativos à raiz do repositório; links locais partem de `docs/`. Referências `arquivo:linha` usam a revisão registrada. Símbolos e descrições acompanham os números para que o documento seja compreensível sem abrir o código. CSS está compactado em linhas extensas: seletores são referências mais úteis que colunas.

## 3. Stack real e arquitetura

### 3.1 Tecnologias declaradas

Versões abaixo vêm de `package.json`; intervalos são declarações, não comprovação das versões instaladas ou publicadas.

| Camada | Tecnologia/declaração | Uso efetivo |
| --- | --- | --- |
| UI | React/React DOM `^19.2.8` | Componentes funcionais, hooks, lazy/Suspense |
| Convenções web | Next `^16.3.4` | App Router, metadata, headers, Link e Route Handlers |
| Compilação/runtime web | Vinext `^1.0.0-beta.9`, Vite `^8.2.2` | Scripts dev/build/start e compilação para Worker |
| Linguagem | TypeScript `5.9.3` | Tipos compartilhados, configuração strict/noEmit |
| Persistência | Drizzle ORM `0.45.2`, D1/SQLite | Consultas tipadas, SQL parametrizado e batch |
| Arquivos tabulares | SheetJS `xlsx` 0.20.3 via URL de tarball | Leitura no navegador de XLSX/XLS/CSV |
| PDF | `pdfjs-dist ^6.3.289` | Extração de texto de PDF digital, worker carregado por URL de bundle |
| Hospedagem | Cloudflare Vite plugin `^1.58.0`, Wrangler `^4.137.0` | Binding local, Worker, D1, otimização de imagens |
| Estilos | CSS próprio; Tailwind/PostCSS 4.2.1 declarados | `globals.css` contém o sistema visual efetivo; não se observou UI montada por classes utilitárias Tailwind |
| Qualidade | ESLint 9.39.4; Node test runner | Regras Next/TS, testes `.test.mjs` e strip-types |
| Requisito local | Node `>=22.13.0` | Parte dos testes usa `node:sqlite`; compatibilidade precisa ser verificada na versão concreta |

`drizzle.config.ts` importa `drizzle-kit`, mas esse pacote não aparece nas dependências diretas declaradas. Não há scripts `db:generate` ou `db:migrate` em `package.json`. Isso limita a reprodutibilidade do fluxo de geração descrito em exemplos; não prova falha do deploy gerenciado.

### 3.2 Diagrama lógico em texto

```text
Pessoa autenticada
  -> borda ChatGPT Sites (login e cabeçalhos de identidade externos ao app)
  -> Worker: contexto + cotas D1 + proteção de respostas
      -> Vinext/App Router
          -> GET /: Home -> loadFinanceData -> FinanceDashboard
          -> APIs: validação HTTP -> requireHousehold/requireAdmin -> D1
  -> FinanceDashboard no navegador
      -> cache em memória por carteira/mês
      -> telas por estado React + CRUD via fetch
      -> importador lazy -> leitura local -> prévia API -> confirmação API
```

Não há backend separado, servidor Express, job assíncrono financeiro, fila, websocket ou integração bancária encontrados. O código de domínio executa no mesmo Worker que o roteamento.

### 3.3 Estrutura e responsabilidade

| Caminho | Responsabilidade e observação |
| --- | --- |
| `app/page.tsx` | Rota principal, SSR dinâmico, mês de São Paulo e fallback para carregamento cliente |
| `app/components/finance-dashboard.tsx` | Orquestra telas, dezenas de estados, formulários, cálculos e chamadas de escrita; 476 linhas, várias com JSX extenso |
| `app/components/app-shell.tsx` | Sidebar, navegação inferior e cabeçalho/período |
| `app/components/ui.tsx` | Painel, vazio, ícone de ação, aviso, skeleton e diálogo |
| `app/components/transactions.tsx` | Gastos em tabela/cartões por CSS; entradas em lista de artigos |
| `app/components/finance-summary.tsx` | Saldo/entradas/gastos, métricas e barras |
| `app/components/imports/` | Configuração, mapeamento, prévia desktop/mobile, edição e histórico de lotes |
| `app/lib/finance-*` | Contratos UI, formatação/agregação, cache e agrupamento mensal |
| `app/lib/imports/` | Parsers, tipos, validação, fingerprint e classificação |
| `app/lib/server/` | Leitura financeira, exclusão de parcelas, batch, HTTP, identidade, imagens, cotas e observabilidade |
| `db/` | Binding D1, schema e contexto/autorização/bootstrap |
| `drizzle/0000` a `0007` | Histórico SQL de evolução; journal JSON está vazio |
| `worker/index.ts` | Fronteira externa do runtime e otimização de imagens |
| `build/` | Política de variáveis e empacotamento Sites |
| `examples/d1/` | Exemplo de notas, fora do roteamento ativo; não é funcionalidade financeira |
| `tests/`, `scripts/` | Testes Node e verificações auxiliares de segurança |
| `public/` | Marca, imagem social, SVGs do template e metadados de descoberta |
| `docs/`, `PRODUCT.md`, `DESIGN.md` | Auditoria anterior, specs, planos e intenção de produto/design |

Não foi encontrado `AGENTS.md` no inventário do projeto. Não foi localizada configuração CI em `.github/workflows`.

### 3.4 Inicialização, leitura e cache

`Home` marca a rota como `force-dynamic`, obtém cabeçalhos e monta um `Request` para reutilizar `loadFinanceData`. O mês inicial é calculado explicitamente em America/Sao_Paulo. A leitura agrupa mês atual e até dois adjacentes em sete consultas D1: categorias, despesas, receitas, integrantes, pagamentos, famílias disponíveis ao administrador e permissão da família ativa.

Falha inicial é capturada e gera `initial_finance_load_failed`; a página entrega o dashboard sem dados para que o navegador tente a API. Isso evita transformar toda falha inicial em página fatal, mas não distingue visualmente login de indisponibilidade até a resposta cliente.

`createFinanceClient` ([fonte](../app/lib/finance-client.ts)) mantém cache por `household:month`, TTL de cinco minutos, máximo de seis entradas e deduplicação de requisições pendentes. O payload SSR é inserido no cache inicial. Escritas invalidam antes e depois; uma geração impede que leitura anterior repovoe cache após escrita. Não há persistência financeira em localStorage encontrada, sincronização entre abas, polling ou invalidação entre pessoas distintas. Assim, uma aba pode manter dados de outra sessão de uso da família por até o TTL ou até uma ação local de atualização. Isso é limitação de frescor, não falha de isolamento entre famílias.

## 4. Modelo de dados e persistência

### 4.1 Entidades implementadas

Fonte principal: [db/schema.ts](../db/schema.ts). IDs normais são inteiros autoincrementais; lotes e categorias criados na importação recebem inteiros aleatórios seguros gerados pelo servidor.

| Entidade | Campos e restrições importantes | Relações/semântica |
| --- | --- | --- |
| `households` | id, name, slug único, allowIncome boolean default false, createdAt | Carteira e unidade de isolamento |
| `household_members` | id, householdId obrigatório, userId opcional único, email obrigatório globalmente único, displayName, role default member, createdAt | Cada e-mail pertence a uma família; não existe associação N:N de usuários/famílias |
| `categories` | id, householdId nullable legado, name, kind default expense; unique householdId+name | Categorias de entrada/saída; nome único na família independentemente do tipo |
| `payment_methods` | id, householdId, key, name, isCard, createdAt; unique por família+nome e família+key | Permite parcelamento quando isCard; não guarda número de cartão, vencimento ou fechamento |
| `expenses` | id, householdId nullable, amountCents obrigatório; description/categoryId/paymentMethod/person/occurredAt opcionais; installmentGroupId, importBatchId, referenceMonth, importFingerprint, createdAt | Despesa manual ou importada; parcela é uma linha normal com grupo |
| `incomes` | id, householdId obrigatório, amountCents, description, categoryId opcional no schema, person, occurredAt, createdAt | API exige categoria válida, mas banco admite receita legada sem categoria |
| `import_batches` | família, nome/hash/tipo do arquivo, mode, referenceMonth, autor id/nome, padrões, itemCount, totalCents, createdAt | Resumo materializado de um lote; autor id vira null ao excluir integrante |
| `category_rules` | família, categoryId, pattern, source default learned, createdAt/updatedAt; unique família+pattern | Aprendizado privado por descrição normalizada |
| `import_batch_categories` | importBatchId, categoryId; par único | Proveniência de categorias criadas em lote; lote excluído em cascata |
| `request_rate_limits` | bucketKey PK, hits, expiresAt; índice de expiração | Contadores técnicos; não são lançamentos financeiros |

Relacionamentos: família tem muitos integrantes, categorias, pagamentos, gastos, receitas, lotes e regras. Categoria tem muitos gastos/receitas/regras. Lote tem muitos gastos e vínculos de categorias. `expenses.importBatchId` tem `ON DELETE CASCADE`; `import_batches.importedByMemberId` tem `ON DELETE SET NULL`.

`expenses.person`, `incomes.person` e `expenses.paymentMethod` são texto, não FKs para integrante ou pagamento. A categoria é FK por ID simples, sem vínculo composto com família; o isolamento adicional é mantido nas validações da aplicação. `installmentGroupId` não referencia uma tabela de compras: é um identificador de agrupamento. Não há conta bancária, ledger de partidas dobradas, moeda por registro ou entidade fatura.

### 4.2 Índices e garantias

Despesas possuem índices por família/data, família/categoria/data, família/pagamento/data, família/mês de referência, família/fingerprint, lote e família/grupo de parcelas. Receitas possuem índices família/data e família/categoria/data. Lotes indexam família/mês e família/hash. Regras indexam família/padrão de maneira única.

Esses índices apoiam filtros e operações existentes. Não houve `EXPLAIN`, medição de volume ou benchmark, portanto não se atribui desempenho real a eles. Não há `CHECK` no schema para valores positivos, enum de tipo/role, intervalo de datas ou limite de integrantes. As validações de domínio ficam principalmente na API. Nomes únicos usam a colação padrão, sem normalização case-insensitive explícita no banco; `Mercado` e `mercado` podem divergir do comportamento de deduplicação por lowercase da importação.

### 4.3 Migrações — apenas inspecionadas

| Arquivo | Evolução |
| --- | --- |
| `0000_financas.sql` | Categorias e gastos originais, campos então obrigatórios |
| `0001_multi_family.sql` | Famílias, integrantes, tenant nullable nos legados e índices por família |
| `0002_custom_payments.sql` | Formas de pagamento com chave e flag cartão |
| `0003_household_income.sql` | Permissão allowIncome e receitas |
| `0004_income_categories.sql` | kind em categoria e categoryId em receitas |
| `0005_import_batches.sql` | Lotes, regras, proveniência e reconstrução de expenses com campos opcionais; desliga/religa foreign_keys no script |
| `0006_request_rate_limits.sql` | Contadores persistentes de cotas |
| `0007_expense_installments.sql` | Grupo de parcelas e recuperação de séries legadas por múltiplos critérios |

O journal `drizzle/meta/_journal.json` tem `entries: []`, apesar dos arquivos SQL. O build copia a pasta de migrações para o pacote de hospedagem. O mecanismo efetivo que seleciona/aplica migrações no destino é externo; não se pode concluir que migrações estejam ausentes em produção nem que o journal vazio impeça o fluxo Sites. Não foram executadas migrações.

### 4.4 Bootstrap com escrita durante autenticação

`db/tenancy.ts:98` e `:110` implementam bootstrap local e inicial. Local cria a carteira de ambiente local e administrador de desenvolvimento; hospedado só tenta preparar a família inicial se o e-mail autenticado aparece na configuração inicial. Em seguida associa categorias e despesas com householdId null à família preparada e recria meios de pagamento legados por suas chaves.

Além disso, `resolveHousehold` pode atualizar `userId` do integrante ao reconhecer identidade. Portanto **GET não significa ausência absoluta de efeitos no banco** nesta arquitetura. A reformulação não deve disparar leituras de teste contra produção sob a suposição de que são totalmente passivas. Configurações reais, dados legados e execução efetiva desse bootstrap não foram inspecionados.

## 5. Regras financeiras e validações

### 5.1 Valores e saldo

- Moeda de apresentação: BRL, locale pt-BR, formatada por `Intl.NumberFormat`.
- Persistência e somas: centavos inteiros em `amountCents`; não há float monetário de armazenamento.
- Valor manual permitido: 1 a 99.999.999.999 centavos, isto é, R$ 0,01 a R$ 999.999.999,99.
- `parseMoneyInput` recebe string, aceita formatos brasileiros e decimal com ponto, remove prefixo R$, rejeita sinal, exponencial, zero, mais de duas casas e formatos inválidos. Usa BigInt na conversão antes de retornar Number.
- Gastos e entradas são armazenados positivos; a natureza depende da tabela. Não há estorno financeiro negativo manual.
- `totalGastos = soma(amountCents das despesas do mês efetivo)`.
- `totalEntradas = soma(amountCents das receitas visíveis do mês)`.
- `saldoDoMes = totalEntradas - totalGastos`.
- O saldo **não** é saldo bancário acumulado, não transporta mês anterior e não inclui saldo inicial, aplicações, transferências ou conciliação.
- Totais de filtros usam apenas o subconjunto; resumo e relatório usam o mês completo, sem herdar filtros da lista.
- Zero recebe sinal positivo no saldo. Barras são relativas ao maior total do grupo, com largura mínima visual de 4%; não representam percentual do total nem eixo temporal.

Referências: `app/lib/validation.ts`, `app/lib/finance-ui.ts`, `finance-dashboard.tsx:124` e `:138`, `finance-summary.tsx`.

### 5.2 Datas e competência

Datas manuais válidas: calendário real em `YYYY-MM-DD`, de 2000 a 2200. Mês em `YYYY-MM` no mesmo intervalo. Receita é somada por `occurredAt`. Gasto usa **referenceMonth quando presente**; na ausência usa o mês de `occurredAt`. Importação pode preservar uma data fora do mês de destino, exibindo aviso na prévia e contabilizando no destino escolhido.

Leituras aceitam o mês principal e no máximo seus dois vizinhos, todos válidos. O cliente limita adjacentes nas fronteiras 2000/2200. O mês padrão do SSR é São Paulo; os auxiliares cliente `today()`/`monthKey()` usam o fuso do navegador e o default de GET `/api/finance` usa UTC. Essa diferença é real no código; o impacto depende de fuso e horário de acesso.

### 5.3 Parcelamento

Apenas pagamento cadastrado com `isCard` permite mais de uma parcela. Entre 1 e 60, inteiro, e quantidade não pode superar o total em centavos. A última data deve caber no intervalo até dezembro de 2200.

Para total T e N parcelas: base = floor(T/N), resto = T mod N. As primeiras `resto` parcelas recebem um centavo a mais; a soma permanece T. Exemplo sintético de regra, não dado pessoal: 1.000 centavos em três parcelas produz 334, 333 e 333.

Cada parcela tem data mensal calculada a partir da data original, limitada ao último dia do mês alvo. Descrição recebe ` (i/N)` e grupo recebe UUID. Inserções são divididas para até 100 parâmetros por statement (`chunkD1InsertValues`, oito valores por linha, até 12 linhas por statement) e enviadas em batch.

Editar parcela modifica **somente a linha escolhida**, sem redistribuir as demais. Excluir qualquer parcela de compra manual agrupada remove **todas as parcelas restantes do grupo**, inclusive meses diferentes. O diálogo avisa isso. Gastos importados não entram na exclusão de série. Não há opção “somente esta parcela” ou “esta e próximas”. O valor do diálogo é o da parcela, não o total completo da compra.

### 5.4 Texto, identidade e cadastros

Normalização NFC, trim e espaços repetidos; caracteres de controle e bidi/invisíveis são rejeitados, preservando texto literal e apóstrofos. Descrição até 160 caracteres, categoria/pagamento até 60 e contendo letras, nomes até 80 e contendo letras, e-mail até 254 com validação de estrutura. Descrições podem ser exclusivamente numéricas. Não há sanitização por remoção de palavras SQL: segurança vem de parâmetros e escape React.

Gasto manual exige valor, descrição, pagamento pertencente à família, integrante por nome válido e data; categoria é opcional, mas se informada deve ser de saída da família. Entrada exige valor, descrição, categoria de entrada, integrante e data, além de allowIncome. Importados aceitam ausências de detalhes. Categorias não podem mudar de tipo se houver lançamentos vinculados daquele tipo. Categoria/pagamento em uso não podem ser excluídos pelas regras da API. Limite de família: 1 a 20 integrantes nos fluxos administrativos, com e-mails sem repetição.

### 5.5 Importação e categorização

Arquivo até 10 MiB, até 5.000 linhas; JSON de prévia/confirmação também até 10 MiB. Formatos aceitos: XLSX, XLS, CSV e PDF digital. Não existe OCR. O parser tabular lê apenas a primeira aba, assume primeira linha como cabeçalho e permite mapear valor, descrição e data; não mapeia colunas de categoria/pagamento/pessoa do arquivo. Pagamento e pessoa vêm dos padrões escolhidos ou da edição.

Modo `full` permite detalhes opcionais; `minimal` grava descrição/valor e mês de destino, anulando data, categoria, pessoa e pagamento. O payload mantém metadados e padrões do lote mesmo quando os detalhes das linhas são anulados.

O leitor de valores importados é **diferente** do manual: números de planilha são arredondados com `Math.round(valor*100)`; strings permitem sinais, parênteses e diferentes separadores. Negativos podem existir na prévia, mas não podem ser confirmados selecionados. A frase do editor sobre “mesmas validações” é simplificada: o parser de importação não é o mesmo do manual.

PDF: extrai tokens de cada página, ordena por posição, aproxima linhas por coordenada Y e procura valor monetário no final; data inicial é opcional. Pode reconhecer cabeçalhos/totais como linhas e não reconhece layouts arbitrários ou imagem escaneada. Conferência é indispensável; não existe garantia de extração completa de todas as transações do documento.

Classificação, em ordem: regra aprendida com padrão exato normalizado; histórico semelhante com coeficiente de sobreposição de tokens >=0,9; regras fixas por termos; sem categoria. Histórico e regras consultados têm limite de mil cada. Categorias fixas cobrem transporte, mercado, delivery, farmácia/perfumaria/saúde, educação e contas fixas. Não há IA generativa, serviço externo ou modelo treinado. “Confiança” é valor heurístico, não probabilidade estatística calibrada.

Fingerprint SHA-256 combina família, mês de destino, centavos, descrição normalizada e data. Hash do arquivo também é SHA-256 calculado no navegador. Prévia avisa arquivo previamente importado e duplicidade interna/existente no mesmo mês; linhas suspeitas ficam desmarcadas, podendo ser selecionadas conscientemente. Não há índice único, idempotency key ou rejeição obrigatória de duplicatas na confirmação. O POST recebe as linhas revisadas e pode ser chamado sem prévia; revalida campos/propriedade, mas não comprova que o hash corresponde a arquivo realmente lido.

Confirmação gera lote, despesas, categorias novas e aprendizado em D1 batch, com blocos JSON de até mil linhas. Somente linhas selecionadas entram no lote. A revisão de categoria importada na edição posterior aprende automaticamente padrão quando há categoria/descrição válidas; na prévia o aprendizado depende de `learnCategory`.

Excluir lote remove suas despesas, proveniência e lote; tenta limpar categorias criadas por ele sem uso externo e as regras correspondentes. Não restaura uma versão anterior de regra sobrescrita que aponte para categoria preexistente. É exclusão de dados do lote, não rollback histórico completo de todas as mudanças de aprendizado.

## 6. Autenticação, autorização, segurança e privacidade

### 6.1 Fronteira de identidade

`trusted-identity.ts` exige os cabeçalhos `oai-authenticated-user-email` e `oai-authenticated-user-id`, e-mail válido e userId até 256 caracteres. Fora do modo local, exige hostname igual ao host configurado ou padrão. O aplicativo não valida token OAuth/JWT próprio nem implementa login Google: a infraestrutura externa entrega a identidade. `PRODUCT.md` fala em conta Google; o mecanismo de código é confiança em headers de ChatGPT Sites. A forma de login real precisa ser confirmada na plataforma.

Modo local só ocorre com `NODE_ENV=development`, `LOCAL_ADMIN_ENABLED=true` e localhost/127.0.0.1 simultaneamente. Vite define modo local em serve e o desativa em build. Isso é proteção implementada; não foi inspecionado o valor real de secrets de produção.

`requireHousehold` localiza integrante por userId **ou** e-mail, junta família e vincula userId se necessário. Usuário sem cadastro recebe 403; identidade ausente/inválida recebe 401. Header `x-household-id` deve ser inteiro positivo. Membro comum só pode usar sua carteira; administrador pode selecionar outra existente. Administração é definida pelo e-mail igual a `ADMIN_EMAIL` ou modo local. `role=owner` não concede administração global nem permissões especiais implementadas.

Cada integrante autorizado pode consultar, criar, editar e excluir os dados financeiros da família, inclusive lançamentos atribuídos a outras pessoas. “Quem lançou?” é um campo selecionável por nome, **não autoria auditável**. Não existe permissão de somente leitura ou propriedade por lançamento encontrada.

### 6.2 Controles HTTP e SQL

Escritas chamam `assertSameSite`: bloqueia Sec-Fetch-Site cross-site e Origin diferente da origem exata quando informado. Ausência de ambos não é rejeitada por esse helper; não há token CSRF próprio. Isso deve ser avaliado junto da política de cookies/headers da borda, sem presumir bypass.

`readJsonObject` exige application/json, objeto não-array e limite real de bytes lidos; retorna 400, 413 ou 415 quando aplicável. Normal é 64 KiB; importação 10 MiB. APIs usam Drizzle parametrizado e SQL constante com `.bind`, inclusive JSON em importações. Não foi encontrado uso de conteúdo importado como comando SQL ou HTML bruto na UI.

Worker aplica cache privado/no-store ao `/` e APIs; protege HTML com frame-ancestors none e X-Frame-Options DENY. Esse CSP é especificamente anti-framing, não uma política completa de scripts. O otimizador de imagens rejeita parâmetro `dpl`; não há tela financeira que dependa diretamente de upload de imagem. O comportamento interno do pacote otimizador não foi auditado nesta etapa.

### 6.3 Cotas

Janela fixa de 60 segundos, contadores compartilhados em D1 com UPSERT/RETURNING. Políticas cumulativas: geral 300, API 120, escritas 30, POST importação/prévia 10, imagens 60. Aplicadas por IP e adicionalmente por userId de header quando presente; **a cota por userId é preparada no Worker antes de validar o integrante no banco**, diferente da descrição antiga que a situava após reconhecimento do cadastro.

Identidades são hasheadas antes de persistência; hash de IP não garante anonimização. Sem CF-Connecting-IP usa bucket unknown compartilhado. Assets reconhecidos por caminho/extensão são isentos no código atual; não é correto repetir que todo arquivo estático consome a cota geral. Excesso retorna 429 e Retry-After; falha do armazenamento retorna 503, sem liberar acesso por fallback. Limpeza probabilística de 1%, até mil contadores expirados por execução.

Impactos: NAT compartilha limite, falha D1 pode bloquear até renderização dinâmica, e a janela fixa admite rajadas em sua fronteira. Proteção de login/callback e assets atendidos antes do Worker depende da plataforma.

### 6.4 Dados expostos intencionalmente e minimização

Resposta financeira de membro comum remove e-mail dos integrantes; administrador recebe e-mails e a lista de famílias. O tipo TS `Member` ainda exige email apesar da omissão runtime, uma divergência de contrato. O payload expõe nomes e registros da própria família para uso do produto. Importações guardam nome do arquivo, hash, autor e metadados, mas não há gravação dos binários XLS/PDF ou armazenamento R2 encontrado. A prévia manda linhas para o servidor mesmo antes de confirmar; “arquivo processado localmente” não significa “conteúdo nunca sai do navegador”.

Não foram encontrados: download completo dos dados pessoais, encerramento/exclusão de conta, exclusão integral de família, gestão de consentimento, aviso de privacidade como tela, retenção configurável, trilha de autoria de todas as mudanças, backup/restauração por UI ou sessões gerenciadas pelo app. Não são automaticamente defeitos legais: obrigações e infraestrutura externas não foram avaliadas.

### 6.5 Observabilidade

`observability/` implementa logs JSON em uma linha com allowlist, níveis debug/info/warn/error/fatal, correlação por requisição e medição de operações. Worker gera requestId, injeta no request interno e devolve em resposta. Contexto usa pathname sem query, método, ambiente e cf-ray quando presente; não serializa headers/corpos completos. Detalhes de uma mesma exceção são limitados por WeakSet; falhas do logger/relógio não mudam o resultado da operação.

Redação remove e-mails, credenciais em padrões conhecidos, sequências semelhantes a cartão e detalhes de erro SQL reconhecidos; stack tem limite de quatro mil caracteres. Não há prova de remoção universal de qualquer dado sensível embutido em mensagem não padronizada. Eventos de negócio são agregados, mas a cobertura não é uniforme: atualização/exclusão de receita e edição de categoria/pagamento não têm a mesma granularidade dos eventos de gastos/importações.

Defaults: produção info, desenvolvimento debug, slow request 1.000 ms, slow auth 500 ms, baseline D1 ligado, limiar D1 ausente até configurado. `GET /api/finance` informa Server-Timing total. Não foram encontrados dashboards de métricas, exportação de tracing, Sentry, OpenTelemetry, endpoint de telemetria de navegador ou error boundary de aplicação.

### 6.6 Validação externa pendente

Não classificar como vulnerabilidade confirmada a dependência da borda. Para fechar essa análise, o responsável precisa confirmar que a hospedagem sobrescreve headers de identidade/IP, impede acesso direto não autenticado ao Worker, aplica política de sessão e mantém configuração local desabilitada. Hostname sozinho não assina identidade. Não foi acessado o painel nem feito probe remoto.

## 7. Inventário de funcionalidades

As fichas abaixo registram objetivo, acesso, comportamento, validação/feedback, dependências e limites. “Implementado” é sempre a situação do código local.

### F01 — Acesso e vínculo com família — implementado, infraestrutura externa por validar

- **Objetivo/acesso:** entrar em `/` e ver apenas a carteira autorizada; não há formulário próprio de senha.
- **Operação:** SSR tenta carregar; API valida identidade e cadastro; administrador pode assumir outra carteira via select da sidebar.
- **Regras/validação:** headers válidos, família existente, x-household-id inteiro; membro comum não troca para outra família.
- **Sucesso/erro:** painel carregado; telas 401 “Login necessário” ou 403 “Acesso não autorizado”, mensagem e “Tentar novamente”.
- **Dependências/limites:** Sites, Worker, D1 e `db/tenancy.ts`; sem ação de login/logout conectada no dashboard e sem seletor de carteira mobile.

### F02 — Seleção de período e leitura mensal — implementado

- **Objetivo/acesso:** botão Período no cabeçalho abre diálogo de mês/ano.
- **Operação:** draft separado; selects de mês e anos 2200 a 2000; Hoje altera draft; confirmar aplica e carrega o mês e adjacentes.
- **Validação/feedback:** mês real; skeleton enquanto consulta; erro com retry; Escape/backdrop/cancelamento pelo fechar no diálogo compartilhado.
- **Dependências/limites:** `finance-months`, `finance-client`, `loadFinanceData`; sem URL compartilhável de período ou comparação temporal; fuso não uniforme nos três pontos de default.

### F03 — Resumo mensal e distribuições — implementado, classificação de cartão inconsistente

- **Objetivo/acesso:** tela inicial Resumo.
- **Operação:** com entradas, saldo em destaque, entrada/gasto secundários; sem entradas, cartão principal de total de gastos. Mostra métricas por cartão, soma de cartões quando mais de um, barras por categoria e pagamento.
- **Validação/feedback:** deriva dos registros carregados; vazios explicam ausência e sugerem outro mês/lançamento; status de consulta global.
- **Dependências/limites:** `FinancialSummary`, `Metric`, `Bars`, groupTotals; sem metas, tendências ou orçamento. Critério por prefixo no gráfico difere de isCard nas métricas.

### F04 — Criar gasto manual e parcelas — implementado

- **Objetivo/acesso:** Novo gasto no modo despesas; Lançar > Nova saída no modo com receitas.
- **Campos:** valor, descrição, categoria opcional com criação inline, pagamento com criação inline, número de parcelas condicional, pessoa e data.
- **Operação/regras:** valida no cliente/servidor; divide valor, antecipa itens com IDs negativos, navega a Gastos e substitui pelos registros retornados. Parcelas de outros meses não são inseridas na lista corrente.
- **Sucesso/erro:** “Salvando gasto…”, sucesso simples ou quantidade de parcelas; desabilita salvar; remove otimistas em falha e preserva formulário para tentativa.
- **Dependências/limites:** POST finance, pagamentos/integrantes/categorias da família; sem estado persistente pending nem idempotência para resposta perdida. Itens temporários têm botões visuais que não representam operação efetiva em registro definitivo.

### F05 — Consultar/filtrar gastos — implementado

- **Objetivo/acesso:** Gastos na navegação.
- **Operação:** filtro por categoria e por pagamento combinados, quantidade e total filtrados; 50 linhas por página no cliente, ordem crescente de data/ID; importação acessível no topo.
- **Estados:** vazio por período, skeleton global, erro/retry; botões de edição/exclusão com nome acessível.
- **Dependências/limites:** todo o mês já veio da API; paginação não reduz payload do mês; sem busca textual, filtro de pessoa, ordenação escolhida, opção explícita de “Sem categoria”/“Não informado” para despesas ou intervalo de vários meses.

### F06 — Editar gasto — implementado

- **Objetivo/acesso:** ícone editar na linha/cartão de Gastos.
- **Operação:** modal valor/descrição/categoria/pagamento/pessoa/data; importado tem mês de destino e admite ausências. PATCH substitui linha, reordena e remove da lista se mudou de competência.
- **Regras:** mesmas referências de família; edição de parcela é individual; mudança de valor importado ajusta total do lote por diferença e pode aprender categoria.
- **Feedback/limites:** sucesso “Gasto atualizado em todo o sistema”; erros no aviso global; sem busy/try-catch uniforme, foco contido ou restauração do modal. Atualização do lote não está na mesma unidade de escrita do gasto.

### F07 — Excluir gasto/compra parcelada — implementado

- **Acesso/fluxo:** lixeira > diálogo próprio com descrição/valor e aviso de todas as parcelas > confirmar.
- **Regras:** registro da família; série manual por grupo remove todos os meses; importado remove só item e ajusta contador/total do lote.
- **Estados:** botão Excluindo, cancelamento bloqueado durante envio, erro local role alert e sucesso com quantidade removida.
- **Dependências/limites:** DELETE finance e expenseDeletionFilter; sem desfazer, arquivamento ou soft delete.

### F08 — Criar receita — implementado e condicionado a permissão

- **Acesso:** Lançar > Nova entrada apenas quando allowIncome.
- **Campos/regras:** valor, descrição, categoria de entrada obrigatória (criação inline), integrante e data. Servidor verifica permissão e propriedade.
- **Estados:** ID temporário, aria-busy, botão bloqueado, sucesso/erro e rollback do otimista em rejeição/conexão.
- **Dependências/limites:** POST finance type income; sem recorrência, pagamento associado ou reconhecimento automático de salários.

### F09 — Consultar/editar/excluir receitas — implementado com recuperação parcial

- **Acesso:** Entradas mostra total do mês, barras por categoria, filtro e lista; editar/lixeira nas linhas.
- **Operação:** filtro por categoria, incluindo sem categoria quando existem legados; edição completa em modal; exclusão usa confirm nativo e remove otimisticamente.
- **Estados:** vazio, aviso global, sucesso; em HTTP não OK exclusão restaura item, mas rejeição de rede não é capturada. Editar não tem bloqueio de envio equivalente ao cadastro.
- **Dependências/limites:** receitas não têm paginação; permite consulta apenas com allowIncome. DELETE income não revalida allowIncome como POST/PATCH; isso confirma que a flag não é uma barreira uniforme de todos os métodos.

### F10 — Categorias — implementado

- **Acesso:** Categorias; criação também dentro dos formulários de gasto/entrada.
- **Operação:** criar nome/tipo, filtrar entradas/saídas/todas, editar inline com salvar/cancelar, excluir por diálogo. Famílias somente despesas não veem controle de tipo.
- **Validações:** letras/tamanho, unicidade família+nome no banco, tipo válido, permissão de entrada, não mudar tipo de categoria com lançamentos e não excluir categoria em uso.
- **Estados:** vazios, conflitos 409, exclusão com busy/erro local. Renomear atualiza nomes dos lançamentos carregados sem alterar IDs.
- **Dependências/limites:** sem cor/ícone customizado, subcategorias ou mesclagem; criação e edição não possuem todos os bloqueios de rede do fluxo de exclusão. Proveniência de importação pode impedir exclusão de categoria aparentemente sem lançamentos; ver validações pendentes.

### F11 — Formas de pagamento — parcial na experiência, CRUD implementado na API

- **Acesso:** botão + ao lado de Pagamento no cadastro de gasto.
- **Operação UI:** nome, checkbox Permite parcelamento; ao criar adiciona e seleciona o novo pagamento.
- **Regras:** key estável `pagamento_UUID`, nome por família, isCard boolean; API renomeia/alterar isCard e exclui somente sem despesas vinculadas.
- **Estados:** mensagens de criação/duplicidade no aviso global.
- **Limites:** não há tela/listagem de gestão com editar/excluir encontrada. Marcar cartão habilita parcelas, não implementa fatura, limite, fechamento, vencimento ou saldo de cartão.

### F12 — Relatório e impressão/PDF — implementado via navegador

- **Acesso:** Relatório; mobile com receitas: Mais > Relatório.
- **Operação:** mês, tabela de todas as despesas, totais; receitas e saldo quando habilitados; `window.print()` aciona imprimir/salvar PDF.
- **Regras/estados:** relatório usa dados do mês inteiro, não só página/filtros; componentes em readonly sem botões; vazios nos conjuntos sem registros.
- **Dependências/limites:** CSS A4 portrait 14 mm, remoção de navegação e conversão da tabela mobile de volta para impressão. Sem arquivo PDF gerado no backend, exportação CSV/XLSX, gráfico anual, compartilhamento de relatório ou verificação visual de paginação nesta auditoria.

### F13 — Criar família — implementado, administrador

- **Acesso:** Painel administrativo na sidebar desktop.
- **Campos:** nome, permitir entradas/saídas, lista inicial de nomes/e-mails e adicionar/remover linha de integrante.
- **Operação:** valida e-mails globais antes; cria carteira com slug aleatório, insere integrantes, primeiro como owner; se inserção de integrantes falha, tenta apagar carteira recém-criada; UI seleciona nova carteira e volta ao resumo.
- **Estados:** mensagens de validação, conflito e sucesso; sem bloqueio de envio equivalente ao cadastro financeiro.
- **Dependências/limites:** não há edição de nome ou exclusão de família; criação é compensada em duas etapas, não uma transação única explícita no código.

### F14 — Permitir entradas por família — implementado com integração parcial

- **Acesso:** checkboxes Funcionalidades por família no painel administrativo.
- **Operação:** PATCH de householdId/allowIncome; altera UI local e remove acesso visual de telas de receitas quando desativado.
- **Regras:** somente admin; registros antigos não são apagados. GET filtra receitas/categorias da família desabilitada e POST/PATCH de receita bloqueiam.
- **Estados/limites:** sucesso ou erro global; não recarrega categorias/receitas ao reativar, não bloqueia alterações rápidas concorrentes e não aplica toda a permissão em DELETE income.

### F15 — Gerenciar integrantes — implementado, administrador

- **Acesso:** bloco de integrantes da carteira selecionada no painel administrativo.
- **Operação:** adicionar nome/e-mail, editar em modal e remover com confirmação nativa; mostra e-mail ao admin.
- **Regras:** e-mail global único; máximo 20; não remover o próprio acesso administrativo nem último integrante; não alterar o próprio e-mail administrativo por esse fluxo. Trocar e-mail anula userId vinculado para exigir nova identidade.
- **Estados/limites:** validações, 404/409 e sucesso global; histórico por nome é preservado ao remover/renomear integrante, portanto referências antigas não são atualizadas. Não existe convite enviado por e-mail, expiração de acesso ou seleção granular de papel.

### F16 — Importar e conferir arquivo — implementado com limites de parser

- **Acesso:** Gastos > Importar arquivo.
- **Fluxo:** configurar destino/modo/padrões > arquivo > mapear colunas se tabular > prévia editável > confirmar > concluído.
- **Ações:** selecionar linha/todos valores positivos, alterar categoria/pagamento/pessoa em massa, editar linha/valor/data, criar categoria sugerida, trocar arquivo e fechar.
- **Estados:** lendo arquivo, mapeamento, prévia com avisos, confirmando, concluído; erros no workspace e arquivo ilegível sem persistir lote.
- **Dependências/limites:** hash/parser cliente e APIs; 50 itens de prévia por página; apenas gastos positivos confirmáveis, sem receitas importadas ou OCR. Tabela mostra mais metadados que cards mobile. Fechar/trocar mês/carteira pode descartar revisão sem confirmação.

### F17 — Classificar e aprender categorias — implementado

- **Acesso:** automático na prévia; revisão individual/em massa ou edição posterior de importado.
- **Operação:** regras privadas, similaridade histórica e termos fixos, podendo sugerir criar categoria.
- **Validação/estados:** IDs válidos da família no commit; incerto permanece sem categoria; avisos de duplicidade não substituem validação.
- **Dependências/limites:** classificador determinístico; sem tela para revisar/apagar regras ou explicar confiança ao usuário; aprendizado automático posterior pode alterar a próxima sugestão sem ação específica de “aprender”.

### F18 — Histórico e exclusão de lotes — implementado

- **Acesso:** final do workspace de importação, mesmo na configuração inicial.
- **Operação:** lista arquivos do mês, autor/data, quantidade/total; expande itens, pagina 50 por consulta e exclui lote mediante confirm nativo.
- **Validação:** lote pertencente à família; página positiva até um milhão; remoção em batch com limpeza condicionada de categorias criadas.
- **Estados:** carregando histórico/itens, erro alert, vazio, expandido/oculto; evita aplicar resposta antiga de consulta de itens via requestId.
- **Limites:** lista de lotes não paginada; nomes de pagamento nos itens aparecem como chaves técnicas; excluir não possui captura de rejeição de rede nem busy uniforme; metadados de lote podem divergir após mudanças concorrentes ou de competência de item.

### F19 — Segurança operacional, observabilidade e 404 — implementado, validação operacional pendente

- **Acesso:** automáticos em requisições; 404 em rota não encontrada; logs acessíveis apenas pela operação de infraestrutura.
- **Operação:** cotas, validação, bloqueios de origem, cache privado, anti-framing, requestId e timings descritos nas seções próprias.
- **Estados:** 400/401/403/404/409/413/415/429/500/503 conforme caminho; 404 customizado com Voltar ao painel.
- **Limites:** logs não são trilha completa de auditoria financeira; não há painel administrativo de logs, saúde de dependências ou métricas na UI.

### 7.1 Recursos não encontrados e planos

Não foram encontrados orçamento, metas, recorrências, agenda de contas a pagar/receber, marcação pago/pendente, contas bancárias, transferências, investimentos, conciliação, Open Finance, notificações, lembretes, multimoeda, anexos por transação, exportação CSV/XLSX, dashboard anual, compartilhamento externo ou modo offline/PWA. Parcelamento não deve ser confundido com recorrência; isCard não deve ser confundido com gerenciamento de fatura.

Specs de redesign/importação de setembro ainda dizem “implementação ainda não iniciada”, mas os componentes correspondentes já existem. São documentos históricos com status desatualizado. O plano de observabilidade contém checklist não concluído textual, enquanto os módulos já estão implementados. Sentry, OpenTelemetry e error boundary de frontend aparecem como evolução futura/adiada na spec de observabilidade e não foram encontrados no runtime. Baseline/threshold real de produção e conclusão de rollout não podem ser inferidos dos checkboxes.

## 8. Mapa de telas, componentes e estados

### 8.1 Rotas reais versus telas internas

| URL/camada | Conteúdo |
| --- | --- |
| `/` | Uma página dinâmica com todas as telas internas abaixo |
| `app/loading.tsx` | Carregamento de segmento, marca e mensagem de status |
| `app/not-found.tsx` | 404 customizado, metadados noindex e retorno ao painel |
| `/api/finance` | Dados mensais e CRUD discriminado por type |
| `/api/admin/households` | Famílias, permissão e integrantes |
| `/api/imports` | Lotes/itens, confirmação e exclusão |
| `/api/imports/preview` | Classificação e avisos sem criar lote |
| `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback` | Caminhos de integração referidos em helper; não há páginas próprias implementadas no app |
| `/api/notes` em `examples/d1/` | Exemplo fora da árvore ativa `app/`; não é endpoint publicado demonstrado |

Telas internas são `resumo`, `novo`, `nova-entrada`, `gastos`, `entradas`, `categorias`, `relatorio`, `admin`. “Lançar” e “Mais” são seletores em diálogo, não páginas. Estado começa em resumo após recarga. Não há URL, histórico de browser, deep link ou restauração de aba/filtro. Voltar do navegador não desfaz a última troca interna de tela.

### 8.2 Estrutura visual por tela

| Tela | Hierarquia e componentes | Ações, campos e feedback | Desktop/mobile |
| --- | --- | --- | --- |
| Shell | Marca/sidebar > cabeçalho título/período > aviso > conteúdo | navegação, carteira admin, período, skip link | sidebar 248 px; <=800 vira cabeçalho de marca + nav inferior |
| Resumo | saldo ou gastos principal > métricas de cartão > categorias/pagamentos | leitura de valores e barras; estados vazios | grades simplificam em 1100/800; cartões em faixa horizontal no mobile |
| Novo gasto | título de página > painel Novo lançamento > formulário | campos de F04 e expansão inline | duas colunas no desktop, uma no mobile |
| Nova entrada | título > painel Receita > formulário vertical | campos de F08; criação inline | coluna única, inputs maiores no mobile |
| Gastos | convite/importador > filtros e total > tabela > paginação | importar, filtrar, editar/excluir, anterior/próxima | tabela desktop transformada em cartões rotulados no mobile |
| Entradas | total mensal > barras categoria > filtro/total > histórico | editar/excluir e filtro | artigos compactos; valor/ações reorganizados no mobile |
| Categorias | criar > filtro por natureza > grade/lista | editar inline, excluir por diálogo | duas colunas de cards; uma no mobile, formulário empilha |
| Administração | criar família + permissões > integrantes da selecionada | cadastro, toggles, CRUD integrantes | grade em desktop, uma coluna <=1100; entrada de navegação desaparece <=800 |
| Relatório | documento mensal > gastos/total > receitas/total > saldo | imprimir/salvar PDF | adaptação mobile; print restaura tabela e elimina shell |
| Acesso 401/403 | código > marca > título > explicação > ajuda > retry | recarregar página | cartão central; não há link direto para trocar conta/login |
| 404 | código/marca > título > explicação > voltar | link `/` | cartão central responsivo |
| Loading inicial | marca animada > nome > mensagem | role status e aria-busy | tela inteira |
| Erro de leitura | alerta no conteúdo, mantendo shell | tentar novamente invalida cache | componente global no fluxo, sem dados da consulta exibidos naquele bloco |

### 8.3 Todos os diálogos e expansões encontrados

| Superfície | Conteúdo/ações | Foco, cancelamento e estados |
| --- | --- | --- |
| Selecionar mês | mês, ano, Hoje, confirmar com check, fechar | usa DialogFrame, Escape/backdrop, contenção e restauração de foco |
| O que deseja lançar? | Nova saída / Nova entrada | DialogFrame; também acionado na navegação desktop com receitas |
| Mais opções | Categorias / Relatório | DialogFrame; não contém administração ou troca de carteira |
| Excluir gasto | descrição, valor, aviso sobre parcelas, cancelar/excluir | DialogFrame, busy, erro local, não fecha durante envio |
| Excluir categoria | nome/natureza, aviso de vínculos, cancelar/excluir | DialogFrame, busy e erro local |
| Editar gasto | campos completos e mês importado, cancelar/salvar | modal próprio, autofocus e Escape global; sem trap/retorno de foco explícitos |
| Editar entrada | valor, descrição, categoria, integrante/data | modal próprio com mesma lacuna de foco; sem busy dedicado |
| Editar integrante | nome/e-mail e aviso de substituição de acesso | modal próprio; Escape/backdrop/cancelar; sem trap/retorno explícitos |
| Editar linha da prévia | descrição/valor + detalhes no modo full | DialogFrame; salvar pede nova prévia; erro vai ao workspace atrás do modal |
| Nova categoria de gasto/entrada | nome, adicionar/cancelar | expansão inline dentro do formulário, input sem label acessível próprio encontrado |
| Novo pagamento | nome, permite parcelamento, adicionar/cancelar | expansão inline, mesmo problema do nome sem label; required participa do formulário pai |
| Confirmações de receita/integrante/lote | mensagem de confirm nativo | aparência e foco controlados pelo navegador; sem equivalência com diálogos próprios |

Não há modal de detalhes de lançamento, onboarding, preferências, busca global ou conta do usuário encontrado.

### 8.4 Fluxos completos e custos de interação

**Consultar:** entrar > resumo do mês > abrir seletor > escolher mês/ano > confirmar > abrir gastos/entradas > aplicar filtro > navegar páginas, se necessário. Alterar período não muda URL. Dados disponíveis em cache podem dispensar nova requisição, mas isso não atualiza mudanças feitas por outra pessoa.

**Criar saída:** abrir Novo gasto (1 acionamento no modo despesas) ou Lançar > Nova saída (2) > preencher > Salvar > navega a Gastos > confirmação. Se faltar categoria/pagamento, expansão + cadastro inline evita abandonar formulário. Não há navegação automática para o mês do primeiro lançamento se a data difere do período consultado; sucesso pode ocorrer sem item no mês atual.

**Criar entrada:** Lançar > Nova entrada > preencher > salvar. O formulário permanece na tela com valor/descrição limpos, diferente da saída que navega a Gastos. Essa assimetria é implementada, não inferida.

**Editar:** lista > editar > alterar > salvar > linha substituída e removida do período se necessário. Parcela edita isoladamente; importado pode ser movido por mês de destino sem mudar data original. Modal fecha no sucesso, preserva estado no erro HTTP, mas rede rejeitada não tem captura em todos os handlers.

**Excluir:** gasto/categoria > diálogo próprio > confirmar > busy > retorno ou erro local. Receita/integrante/lote > confirm nativo > request > sucesso/erro; receita remove antes de resposta. Não há desfazer. Excluir categoria vinculada exige primeiro resolver lançamentos, não oferece reassociação em massa.

**Importar tabular:** Gastos > Importar > configurar > escolher arquivo > mapear valor e detalhes opcionais > preparar > revisar página/linha/lote > confirmar > conclusão/histórico. PDF pula mapeamento. Conferência é um estado explícito da UI, mas não uma autorização criptográfica requerida pela API. A prévia pode ser perdida por fechar, mudar período/carteira ou desmontagem do workspace.

**Administração:** abrir painel > selecionar carteira na sidebar para integrantes > adicionar/editar/remover; criar nova família muda seleção e volta a resumo. Em mobile não há caminho de entrada ou seleção de carteira equivalente; abrir antes em desktop e reduzir a viewport pode deixar conteúdo administrativo montado, mas não resolve a navegação normal do celular.

## 9. Contratos de API

### 9.1 Convenções comuns

Identidade vem da borda. Seleção administrativa por `x-household-id`; sem ele usa família do integrante. Escritas JSON com Content-Type application/json; DELETE usa query e dispensa corpo. Respostas de erro seguem `{ error: string }`, sem código de domínio estável nem vínculo de erro com campo. Rate limit adiciona Retry-After. IDs são positivos e seguros. Dados retornados podem ser objetos completos do schema em alguns métodos e projeções em outros; não há OpenAPI ou versionamento encontrado.

### 9.2 Finance

| Método | Entrada | Retorno e condições |
| --- | --- | --- |
| GET | `month`, opcional `months` com principal e vizinhos separados por vírgula | 200 com categories, expenses, incomes, members, payments, households, household, currentMember, isAdmin e prefetchedMonths; 400 período inválido |
| POST expense | type, amount string, description, categoryId opcional, paymentMethod key, installments opcional, person, occurredAt | 201 `{expenses, installments}`; categoria omitida vira null; parcelas retornadas podem incluir outros meses |
| POST income | type, amount, description, categoryId, person, occurredAt | 201 `{income}` com nome de categoria; 403 se receitas desabilitadas |
| POST category | type, name, kind expense/income | 201 `{category}`; 403 tipo de entrada não permitido; 409 duplicidade, mas catch é amplo |
| POST payment | type, name, isCard boolean | 201 `{payment}` incluindo key; 409 capturado genericamente |
| PATCH expense | type, id, amount e campos do formulário; referenceMonth opcional em importado | 200 `{expense}`; manual exige detalhes; importado admite null/ausência em detalhes, ajusta total do lote por delta |
| PATCH income | type, id e todos os campos válidos de receita | 200 `{income}`, 404 inexistente, 403 sem allowIncome |
| PATCH category | type, id, name, kind | 200 `{category}`; 409 se trocar natureza vinculada ou nome conflitar |
| PATCH payment | type, id, name, isCard | 200 `{payment}`; não altera key nem reescreve lançamentos |
| DELETE expense | `type=expense&id` | 200 `{ok:true, deletedIds}`; grupo inteiro se aplicável; 404 inexistente |
| DELETE income | `type=income&id` | 200 `{ok:true}`; 404; não consulta allowIncome |
| DELETE category | `type=category&id` | 200 `{ok:true}`; 409 com lançamentos; limpa regras e tenta apagar categoria |
| DELETE payment | `type=payment&id` | 200 `{ok:true}`; 409 com gastos; 404 inexistente |

`PATCH expense` se comporta mais como atualização completa dos campos de formulário do que patch parcial: campos omitidos opcionais de importado podem ser gravados como null. Consumidores futuros devem respeitar esse contrato. Não há ETag, revision, updatedAt financeiro ou condição de versão.

### 9.3 Administração

| Método | Entrada | Resultado |
| --- | --- | --- |
| GET | identidade admin e seleção opcional | famílias com createdAt e currentHouseholdId |
| POST sem type | name, allowIncome boolean, members [{name,email}] | 201 household e members; precheck e-mails; criação e compensação descritas em F13 |
| POST type member | name, email | 201 member da carteira ativa; 400 limite; 409 e-mail ocupado |
| PATCH sem type | householdId, allowIncome boolean | 200 household atualizado; alvo pode ser diferente da carteira ativa pois admin global |
| PATCH type member | id, name, email | 200 member; 404 fora/inexistente; proteção de próprio e-mail admin |
| DELETE | type=member&id | ok; impede remover próprio administrador/último integrante |

Todos exigem `requireAdmin`. Mensagem genérica do guard menciona criar famílias mesmo em outros métodos; não é erro de autorização, mas cópia pouco específica.

### 9.4 Importações

| Método | Entrada | Resultado |
| --- | --- | --- |
| POST preview | fileName, fileHash 64 hex, sourceType, mode, referenceMonth, padrões opcionais e rows | rows preparadas com categoria/avisos/fingerprint, existingFile e categories; não cria lote, embora autorização possa executar bootstrap |
| POST imports | mesmo envelope, rows revisadas/selecionadas | 201 batch {id,itemCount,totalCents}; valida referências da família no commit; 409 quando cadastros mudaram |
| GET imports | month opcional | batches, ordenados por criação e id decrescentes, sem paginação da lista |
| GET imports | batchId, page opcional | items, page, pageSize=50; verifica propriedade do lote; 404 se não existe/fora do contexto |
| DELETE imports | id | `{deleted:id}`; remove lote e dependentes conforme regras |

Cada linha de prévia inclui clientId, selected, amountCents, description, occurredAt, categoryId, categoryReviewed, newCategoryName, learnCategory, paymentMethod, person, warnings e fingerprint. Servidor valida unicidade de clientId dentro do payload, valor inteiro positivo de selecionados e campos/flags; não trata clientId como ID de despesa persistida.

## 10. Design system efetivamente utilizado

### 10.1 Tokens reais

Fonte executável: [app/globals.css](../app/globals.css), `:root`. `DESIGN.md` é intenção e documentação complementar.

| Token | Valor | Uso |
| --- | --- | --- |
| canvas | #f4f1e9 | fundo geral quente |
| surface / paper / soft | #fafbf9 / #fff / #eef2ef | superfícies, painéis e áreas auxiliares |
| ink / ink2 / muted | #17231f / #34443e / #68766f | texto principal/secundário/auxiliar |
| line / line2 | #dbe3de / #c9d4cd | bordas e campos |
| green / green2 / green-soft | #176a52 / #11523f / #e1f0e8 | ação primária, hover, seleção |
| red / red-soft | #a9453b / #fae9e6 | despesas, erro e perigo |
| shadow | 0 14px 38px #132d2417 | overlays |
| r1 / r2 / r3 | 9 / 14 / 20 px | escala nominal de raios |
| fast / base / ease | 160 / 210 ms; cubic-bezier(.2,.8,.2,1) | transições/entrada |

Outras cores fixas existem em sidebar (#112c25), saldo (#153c31), saldo negativo (#63372f), foco (#60a78d), avisos, bordas e trilhas. Marca usa amarelo claro #e4eeab, não listado nos tokens principais. Não há tema escuro, seletor de tema ou persistência de tema encontrados. Ausência de dark mode é escopo, não um defeito por si.

Há uma referência a `var(--danger)` em `.mobile-expense-action`, mas esse token não é declarado em `:root`; a propriedade color fica inválida e herda cor em vez da cor semântica pretendida. Isso é inconsistência confirmada do CSS.

### 10.2 Tipografia, espaçamentos, forma e profundidade

- Fonte `Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif`; Inter é preferida, mas não há carregamento de fonte local/web encontrado. Renderização pode usar a fonte do sistema.
- Body 15px/1.5; h1 clamp 28–38px, reduz a 25px <=430; títulos de painéis 18px; valores principais 25–34px e 29px mobile; auxiliares recorrentes de 9–12px.
- Numerais tabulares em valores e totais; tracking negativo em títulos/valores e positivo em rótulos uppercase.
- Sem tokens de espaço: padding/gap literais 7/8/9/10/12/14/15/16/17/18/20/21/22/24/25/28/34 px e medidas fluidas. Há padrão visual, mas não escala centralizada estrita.
- Main máximo 1500px, padding desktop 34px e clamp horizontal 28–68px; painéis 24px, 19px no mobile.
- Raios reais também usam 8/10/11/12/13/17/19/22px e 999px além dos três tokens. Isso confirma documentação mais restrita que implementação.
- Botões primários têm sombra própria e navegação mobile sombra mais forte; a regra documental de sombras só discretas/overlays não é inteiramente literal.
- Ícones SVG próprios, 20 nomes tipados em `icons.tsx`, stroke 1.8 e tamanho default 20; decorativos com aria-hidden. Marca SVG compartilhada em sidebar/loading/acesso.

### 10.3 Componentes e reutilização

| Componente | Reuso e limitações |
| --- | --- |
| Panel / EmptyState / Empty | Título/eyebrow/ação, conteúdo e vazios reutilizados |
| Icon / IconButton | Ícones e ações com aria-label/title; IconButton é 38x38 |
| StatusNotice | success/error, roles status/alert; dashboard infere tom por texto |
| DialogFrame | Escape, foco inicial, trap Tab, retorno de foco, backdrop e footer |
| LoadingSkeleton / BrandLoading | Dois níveis de carregamento: consulta e segmento |
| AppSidebar / MobileNavigation / PageHeader | Estrutura principal e períodos |
| FinancialSummary / Metric / Bars | Cards financeiros e gráficos textuais |
| ExpenseTable / IncomeTable | Reuso em consulta e impressão; representações diferentes de entrada/saída |
| FileStep / ColumnMapper / PreviewTable / PreviewCards / ImportHistory | Fluxo de importação modular, mas tabela/cards mantêm JSX paralelo |

Não há Button, Field/Input, Select, FormError, confirmação universal ou formulário financeiro único compartilhado. Gasto/entrada têm criação/edição duplicadas; addMonths existe no cliente e API. `DistributionPanel` foi encontrado exportado, sem uso no dashboard; `paymentOptions` é aceito na tabela mas não utilizado. `.income-layout` e regras de elementos de marca em img não representam necessariamente elementos montados hoje. São sinais de resíduos, não prova de defeito funcional.

### 10.4 Interações e movimento

Hover de linhas/botões/campos, active com escala .98/.985, foco visível global e foco em inputs por borda/box-shadow. Transições usam tokens ou `.16s` literal. Barras animam scaleX por 380ms; diálogo entra por opacity/translateY/scale; skeleton pulsa em 1,4s; marca respira em 1,6s com will-change transform contínuo.

Reduced motion reduz globalmente duração para .01ms e iteração a 1, além de scroll-behavior auto. Contudo `openTab` chama `window.scrollTo({behavior:'smooth'})` explicitamente, sem consultar preferência. A eficácia final do movimento reduzido deve ser validada em navegador. Não há animação de troca de tela nem necessidade demonstrada de acrescentá-la.

## 11. Responsividade e acessibilidade

### 11.1 Breakpoints e adaptação real

| Faixa | Comportamento implementado | Limite/validação |
| --- | --- | --- |
| >1100px | Sidebar fixa/sticky, resumo em três colunas e dois painéis de barras | Muitas colunas da tabela podem pressionar larguras intermediárias; sem captura visual |
| <=1100px | Saldo ocupa linha, grades de conteúdo/admin viram coluna | Mantém sidebar até 800 |
| <=800px | Header de marca, sidebar nav/side-note escondidos, nav inferior fixa de cinco posições, formulários empilhados e inputs 48px/16px | Administração e troca de família sem substituto; fonte pequena nos itens do rodapé |
| <=430px | Margens 14px, h1 25px, mês mínimo 140px, prévia/relatório simplificam | Header com título+mês exige inspeção a 320px e com zoom |
| print | A4 retrato, 14mm; oculta shell/ações e restaura display table | Não foi gerado PDF nem validada quebra/repetição de cabeçalho |

Uso de `100svh`, min-width 320px, safe-area-inset-bottom e padding extra para rodapé existe. Não foi encontrado viewport export com viewport-fit=cover; a cobertura da área segura depende também de metadados gerados pelo framework. `main` usa overflow hidden no mobile, podendo esconder extrapolação em vez de torná-la perceptível; isso exige medição em conteúdo longo. Painéis de cartões deslizam horizontalmente de forma intencional.

Prévia mobile mostra descrição, valor, data/categoria e avisos; **não mostra pessoa/pagamento no card**, embora o editor permita ambos. Desktop mostra esses campos na tabela. É diferença de informação verificável por JSX e aumenta a necessidade de abrir cada editor para conferi-los.

### 11.2 Acessibilidade já implementada

- Documento lang pt-BR; main/nav/aside e títulos com semântica.
- Skip link para conteúdo principal no dashboard.
- Ícones decorativos escondidos e ações nomeadas por aria-label/title.
- Navegação ativa usa aria-current; histórico expandido usa aria-expanded.
- Labels em muitos campos, agrupamentos de modo em fieldset/legend e mensagens de erro com role alert onde explicitadas.
- Status de loading e aria-busy nos cadastros financeiros.
- Foco visível e suporte parcial à preferência de movimento.
- Valores de barras estão escritos em texto; saldos usam sinais/legendas além de cor.

### 11.3 Lacunas confirmadas e hipóteses

1. **Foco em modais de edição:** não usam DialogFrame e não contêm/restauram foco. role dialog/aria-modal não substitui comportamento de teclado.
2. **Campos inline sem nome acessível:** inputs de nova categoria/pagamento usam placeholder e `<b>` visual, sem label/aria-label associado.
3. **Tom e anúncio de erros:** mensagens classificadas como success recebem role status e ícone check, em vez de alert.
4. **Estado de filtro:** botões de tipo de categoria usam classe active sem aria-pressed ou outro estado acessível equivalente.
5. **Alvos de toque:** IconButton 38px e filtro 34px ficam abaixo da meta 44px do próprio design. Isso, isoladamente, não comprova falha WCAG 2.2 AA de alvo mínimo, que tem critérios/exceções diferentes; precisa avaliar espaçamento e tamanho efetivo.
6. **Erros em campos:** feedback geralmente global, sem aria-invalid/aria-describedby e sem foco no campo inválido. Aviso pode estar atrás de modal na edição.
7. **Tabela mobile:** CSS esconde thead e transforma estrutura em block; labels vêm de pseudo-elemento data-label. Leitura por leitor de tela precisa ser testada, não presumida equivalente a uma lista nativa.
8. **DialogFrame:** não marca fundo inert, não bloqueia scroll e recebe callbacks inline em várias montagens. Dependência do efeito em onClose pode executar cleanup/foco novamente em rerenders desses diálogos; impacto deve ser validado com digitação.
9. **Contraste/zoom:** não houve medição de contrastes compostos/opacity, zoom 200–400%, leitor de tela ou teclado real. Tamanho pequeno não prova contraste inadequado, mas merece validação.

Não se declara conformidade WCAG nem pontuação visual certificada. Uma nota agregada de 0–20 sem execução ocultaria lacunas desta inspeção; as evidências específicas acima são a base comparável disponível.

## 12. Testes, qualidade e confiabilidade

### 12.1 Suíte encontrada

24 arquivos `.test.mjs` na pasta tests. `npm test` executa **build antes dos testes**; não foi rodado. Não se reporta quantidade atual de testes aprovados. O documento de segurança de setembro relata 56 testes aprovados naquela ocasião, o que é evidência histórica e não resultado desta revisão.

| Grupo | Arquivos | O que realmente verifica |
| --- | --- | --- |
| Validação | validation, security-validation, http-security | dinheiro, texto, IDs/datas, membros, JSON real/limites/origem |
| Identidade/ambiente | trusted-identity, environment-policy | regras de host/modo local/headers e separação de config |
| UI financeira | finance-ui, finance-months, finance-client | formatação, seleção, competência, cache, invalidação/deduplicação/prefetch |
| Parcelas/D1 | installment-deletion, d1-insert-batching | SQL de exclusão e recuperação legada em SQLite de memória; particionamento de parâmetros |
| Importação | import-validation, import-category-rules, import-tabular-parser | envelopes, hashes, parser CSV/Excel/PDF e heurísticas |
| Estrutura de importação | import-api-structure | presença de proteções/contratos em texto-fonte, não fluxo HTTP real completo |
| Limites/imagens | rate-limit, image-security | contadores com SQLite/fixtures, falha fechada e política de imagem |
| Observabilidade | observability-auth, finance, logger, measure, request, routes | mistura de testes executáveis de logger/contexto/timing e inspeção de instrumentação no código |
| SSR/UI estrutural | server-bootstrap, rendered-html | leitura e assert.match em TSX/CSS/API; o nome rendered-html não significa navegador/renderização real |

Fixtures são arquivos sintéticos de CSV e PDFs em `tests/fixtures/imports`; não foram tratados como dados financeiros reais nem reproduzidos neste relatório.

### 12.2 Scripts auxiliares e comandos

`scripts/audit-secrets.mjs` faz varredura heurística de arquivos, client bundle e opcionalmente histórico Git, imprime apenas localizações e não valores. Não foi executado; não se conclui ausência de segredos.

`scripts/verify-security-http.mjs` restringe hostname a localhost/127.0.0.1, mas faz escritas reais no banco local, cria importação/categoria e consome cotas. Não integra automaticamente `npm test`. Não é apropriado executá-lo contra banco habitual sem isolamento.

`npm run lint` cobre app/tests/db e ignora artefatos, mas não inclui explicitamente worker/build/scripts. Config ESLint também ignora build. TypeScript strict está configurado; tipos Cloudflare não aparecem como dependência de tipos explícita e `drizzle-kit` não está declarado. A auditoria anterior registrou falha de tsc por essas condições. A falha atual não foi reproduzida, portanto não é correto afirmar “tsc falha hoje” nem “checagem de tipos aprovada”.

### 12.3 Lacunas de prova

Não foram encontrados testes Playwright/Cypress, regressão por screenshots, testes de foco no DOM real, axe, cobertura percentual configurada, cenários de duas abas/usuários editando o mesmo registro, teste completo de todas as rotas em pipeline ou CI versionada. Muitos asserts textuais garantem que expressões estão presentes, mas não que o comportamento integrado está correto. Há cobertura executável útil de funções/SQLite; não se deve descartar toda a suíte como meramente textual.

Validações futuras de maior valor, com dados sintéticos e runtime isolado: reativar receitas existentes; interromper rede em exclusão de entrada; navegar administração em 390px; fluxo de importação em desktop/mobile; excluir categoria criada por lote após remover seus gastos; duas edições concorrentes de valor de importado; imprimir relatório com muitas linhas e textos longos; teclado nos três modais próprios.

## 13. Deploy, configurações e documentação

`vite.config.ts` registra Vinext, plugin Sites e Cloudflare. Declara main do Worker, nodejs_compat, binding DB conforme hosting e um identificador placeholder para ambiente local. R2 está desabilitado na configuração de hosting inspecionada. Não há necessidade demonstrada de migrar stack para atingir as melhorias de UX; os achados decorrem majoritariamente de consistência de estado, fluxos e contratos.

`build/sites-vite-plugin.ts` copia hosting.json e pasta drizzle para `dist/.openai` ao final do build. Isso prepara artefato; não é prova de deploy, aplicação de SQL ou estado do destino. Não há workflow GitHub Actions de publicação encontrado. Dados concretos de projeto, contas, banco e secrets não são reproduzidos neste documento.

`assertPrivateEnvironment` recusa prefixos VITE_/NEXT_PUBLIC_ e `envPrefix: []` desativa exposição automática via convenção Vite. Segredos devem continuar no runtime; isso não impede serialização manual indevida. `.gitignore` ignora env/dev.vars, chaves, logs e artefatos. Arquivos públicos de SEO permitem rastrear `/` e bloqueiam `/api/` por robots; robots não é mecanismo de autorização. Metadata usa host fixo do produto; mudança de domínio exige revisar canonical/OG/sitemap, além de SITE_HOST.

### 13.1 Confiabilidade documental

| Documento | Utilidade | Divergência/limite |
| --- | --- | --- |
| README.md | Instalação, stack, comandos, capacidades e segurança | Diz app/page concentra fluxos, hoje estão no dashboard; resultados históricos não são verificação atual |
| PRODUCT.md | Contexto, famílias, princípios e restrições | Conta Google é posicionamento; implementação recebe identidade Sites |
| DESIGN.md | Direção, tokens e responsividade | Afirma diálogos compartilhados e mobile completo mais uniformes que código; raios e cores reais são mais numerosos |
| docs/security-audit-2026-09-25.md | Histórico de controles e pendências de borda | Descrição da cota por usuário e estáticos diverge da implementação atual; 56 testes são de outro momento |
| Specs/planos de setembro | Intenção de redesign/importação | Status “não iniciada” desatualizado frente aos componentes |
| Spec/plano observabilidade outubro | Explica campos, privacidade e adiamentos | Não comprova rollout, baseline ou limiar real de produção |
| examples/d1 | Ilustra D1/notes | Sugere script db:generate inexistente; exemplo sem isolamento não deve ser copiado como API financeira |

## 14. Análise crítica priorizada

### 14.1 Defeitos e inconsistências confirmados por código

| ID | Prioridade / impacto | Evidência e condição | Resultado e orientação para etapa futura |
| --- | --- | --- | --- |
| A01 | P1 / bloqueia tarefa mobile | globals.css <=800 esconde `.side-note`; AppSidebar guarda ali seletor e admin; menu Mais só tem categorias/relatório | Admin em celular não chega ao painel/troca de família. Dar entrada equivalente respeitando permissão, sem mudar backend |
| A02 | P1 / informação financeira temporariamente incorreta | finance-dashboard.tsx:321 apenas atualiza allowIncome; finance-data.ts:46 filtra receitas/categorias ao carregar família desabilitada | Reabilitar família com receitas antigas mostra arrays incompletos até nova leitura. Recarregar dados e representar estado de atualização antes de exibir saldo |
| A03 | P1 / perda visual e dúvida sobre persistência | dashboard:312 removeIncome remove item e não captura rejeição; vários outros handlers só tratam HTTP não OK | Falha de rede pode deixar receita ausente na UI, persistida no banco, sem rollback. Unificar captura e reconciliação; não prometer segurança de retry sem idempotência |
| A04 | P2 / feedback enganoso | dashboard:435 escolhe tom por startsWith Não/includes inválid | “Informe um valor...” e “Falha de conexão...” podem anunciar sucesso. Usar estado de aviso com tom explícito |
| A05 | P1 / teclado e contexto de foco | dashboard:467–469 modais próprios versus ui.tsx:30 DialogFrame | Editar gasto/entrada/integrante não contém/restaura foco como outros diálogos. Consolidar comportamento e testar teclado |
| A06 | P2 / gráfico inconsistente | dashboard:126 prefixo cartao, :127 isCard; POST payment gera pagamento_UUID | Cartões novos não entram no mesmo agrupamento legado Cartões; gráficos e métricas usam critérios diferentes. Definir uma semântica única por cadastro |
| A07 | P2 / referência histórica ambígua | admin PATCH altera displayName; despesas/receitas guardam person string e validação usa nomes atuais | Renomear integrante preserva nome antigo nos registros; editar gasto manual exige escolher integrante atual. Homônimos também não distinguem autoria. Tornar regra de atribuição explícita antes de reformular |
| A08 | P2 / revisão mobile menos informativa | preview-table contém pagamento/pessoa; preview-cards não | Conferência mobile exige abrir editor para verificar esses detalhes. Preservar paridade de informação essencial |
| A09 | P2 / acessibilidade de formulário | inputs inline em dashboard sem label/aria-label | Nome de nova categoria/pagamento depende de placeholder. Associar label persistente e erro ao campo |
| A10 | P2 / estados de envio e duplicação | editar/cadastrar categoria, pagamento, família e integrante sem busy dedicado; gastos/receitas criados têm proteção | Padrões inconsistentes permitem múltiplos envios e não comunicam progresso. Padronizar por operação; colisões por nome não cobrem toda criação repetida |
| A11 | P2 / navegação recuperável | tab/month/filtros apenas useState; `/` é URL única | Refresh volta ao resumo, não há deep link nem Voltar por tela. Avaliar estado navegável sem alterar isolamento e privacidade |
| A12 | P2 / nomenclatura técnica exposta | import-history renderiza item.paymentMethod direto | Histórico mostra pagamento_UUID ou chave legada em vez do nome humano. Resolver nomes pelo mesmo cadastro da tabela financeira |
| A13 | P2 / filtros incompletos | gastos só all ou IDs/chaves; entradas oferecem uncategorized | Não há filtro dedicado para despesas sem categoria/pagamento importado, apesar de modelo permitir ausências. Tornar consulta compatível com todos os estados do dado |
| A14 | P2 / cancelamento destrutivo de trabalho local | workspace onClose sem confirmação; key muda por família/mês; onImported causa consulta e skeleton pai | Prévia/revisão pode ser descartada; sucesso/importador pode desmontar durante refresh. Explicitar descarte e reconciliar ciclo de vida |
| A15 | P3 / drift de tema | `.mobile-expense-action` usa --danger inexistente | Texto herda cor em vez do token de despesa. Corrigir nome do token em futura revisão |
| A16 | P3 / manutenção | addMonths duplicado, três modais próprios, formulários espelhados, CSS compacto com overrides repetidos | Maior chance de corrigir um fluxo e deixar outro divergente. Extrair por comportamento compartilhado, mantendo regras específicas de importados |
| A17 | P2 / capacidade sem acesso de UI | finance PATCH/DELETE payment existem; dashboard só oferece criar | Usuário não corrige pagamento pelo produto. Registrar como implementação parcial de gestão, sem anunciar CRUD completo na UI |
| A18 | P2 / regra de permissão assimétrica | finance DELETE income não verifica allowIncome; POST/PATCH verificam e GET oculta | A flag é aplicada de modo diferente por método. Decidir se desativação deve impedir exclusão direta de receitas conhecidas; sem alegar vazamento entre famílias |
| A19 | P3 / documentação/testabilidade | docs com status antigo, journal vazio e script de geração inexistente | Outro agente pode concluir incorretamente que recursos não existem ou aplicar fluxo de migração inadequado. Atualizar documentação após definir processo real |

Nenhum desses registros demonstra acesso indevido a outra família em produção. A03 descreve comportamento sob rejeição de fetch verificável no fluxo; não afirma que ocorreu perda de dados no banco. A05 é lacuna de implementação de foco, sem certificação WCAG completa.

### 14.2 Hipóteses técnicas com validação necessária

As prioridades abaixo são de **investigação**, sem atribuir severidade de vulnerabilidade ou afirmar reprodução.

| ID | Prioridade de validação | Caminho e cenário concreto | Evidência que falta / validação segura |
| --- | --- | --- | --- |
| V01 | P1 | `PATCH expense` lê valor anterior, atualiza gasto e depois aplica delta em lote fora do mesmo batch | Duas edições podem usar valor anterior comum e duplicar delta; interrupção intermediária pode deixar total divergente. Simular duas conexões com lote sintético e falha injetada entre writes |
| V02 | P1 | DELETE expense lê antes; batch subtrai total do lote mesmo se delete perdeu corrida e não retornou linhas | Dois deletes concorrentes podem subtrair duas vezes ou retornar 404 após alterar contador. Provar em SQLite/D1 isolado e condicionar resumo à remoção efetiva |
| V03 | P2 | Category DELETE limpa categoryRules e categories, mas não import_batch_categories; esta possui FK sem cascade na categoria | Categoria criada por lote, depois sem despesas, pode falhar ao excluir por referência de proveniência. Depende de FK enforcement do runtime; validar com schema integral sintético |
| V04 | P2 | Mudar referenceMonth de despesa importada mantém importBatchId e mês original do lote | Gasto aparece no novo mês, lote no mês original; contador/total continuam agregados do lote inteiro. Validar expectativa de produto e mensagens, não assumir que mover lote é requisito |
| V05 | P1 | Headers de identidade/IP são aceitos conforme host, sem assinatura validada no app | Configuração de proxy/bloqueio direto não está no repo. Responsável deve verificar política da plataforma; não testar falsificação no site real |
| V06 | P2 | POST member faz count e insert separados; DELETE faz lista e delete separados | Cadastros concorrentes podem ultrapassar 20; remoções concorrentes podem violar mínimo. Reproduzir com operadores sintéticos e contexto autorizado |
| V07 | P2 | Mutation resolve depois de mudar mês/carteira; handlers atualizam estado atual sem identificar geração da escrita | Resposta antiga pode ser aplicada ao contexto novo ou modal persistente. Simular latência local e troca de carteira; não há prova de gravação cruzada pois servidor usa header capturado |
| V08 | P2 | DialogFrame effect depende de onClose; vários usos passam arrow inline | Rerender pode refazer foco e prejudicar digitação. Testar edição de linha importada com teclado no navegador isolado |
| V09 | P2 | Requisição de importação é bem-sucedida, mas resposta perdida; sem idempotency key | Retry pode duplicar lote/linhas. Prévia avisa duplicidade, mas não é restrição. Simular timeout pós-commit e definir UX de reconciliação |
| V10 | P2 | PDF/Excel são inteiramente materializados antes de limitar linhas; hash do arquivo é calculado antes do parser verificar tamanho | Arquivo grande/compactado pode consumir memória/CPU do navegador. Medir com fixtures limitadas e budgets; não usar arquivos hostis no computador habitual |
| V11 | P2 | CSS mobile overflow hidden, tabelas display block, header mínimo e fonte pequena | Clipping/ordem acessível/zoom precisam de browser e leitor de tela, não podem ser concluídos só por presença de media query |
| V12 | P2 | tsc/toolchain/migrações dependem de tipos/config externas; journal vazio | Checagem anterior falhou, mas estado atual não foi executado. Validar build/lint/tsc e aplicação de schema apenas em cópia isolada |

### 14.3 Pontos fortes comprovados a preservar

- IDs e referência de família checados no servidor, não apenas escondidos na navegação.
- Compartilhamento das funções de validação entre UI/API, com centavos e datas reais.
- Parcela por grupo independente de texto da descrição, com teste de exclusão multi-família e migração legada dedicada.
- Regras de importação que mantêm dados desconhecidos como ausentes, sem inventar pessoa/data.
- Possível duplicidade como aviso reversível, permitindo compras legítimas iguais.
- Arquivo bruto não persistido no fluxo encontrado; prévia e revisão explícitas antes do commit na UI.
- Batch na confirmação/exclusão de lote e limitação de parâmetros em parcelas.
- Cache por carteira/período em memória, deduplicação e invalidação por geração de leitura.
- Componente de diálogo e padrões de vazio/foco/feedback já existentes, que reduzem necessidade de reconstrução total.
- Impressão separada do layout interativo, sem botões de edição no relatório.
- Logs estruturados com allowlist, redação de dados reconhecidos e falha aberta da observabilidade; limite de acesso falha fechado.

## 15. Riscos de uma reformulação e critérios de preservação

| Risco | Invariante a manter | Evidência/critério de aceite futuro |
| --- | --- | --- |
| Misturar famílias ao trocar layout/estado | Toda leitura/escrita permanece no contexto autorizado; admin explícito | testes de duas famílias em todos os métodos e troca durante request |
| Tratar saldo mensal como acumulado | saldo = receitas do mês - despesas do mês efetivo | mesmas somas em resumo/listas/relatório para fixture conhecida |
| Perder semântica de competência importada | referenceMonth prevalece sobre occurredAt | data divergente permanece visível e soma no destino correto |
| Perder centavos no parcelamento | soma de parcelas igual ao total; limite/data final válidos | fixtures de resto, 60 parcelas e fim de mês |
| Mudar exclusão silenciosamente | remover parcela avisa remoção de todo grupo | texto e efeitos sobre outros meses confirmados antes da ação |
| Exigir dados inexistentes | importado pode ter detalhes null; manual mantém suas exigências | vazio renderizado sem inventar dados e edição compatível |
| Reintroduzir receitas ocultas | allowIncome controla superfície e contratos conforme decisão documentada | duas configurações de família testadas com dados anteriores |
| Confundir pessoa com autor | campo selecionável não vira trilha auditável apenas por novo rótulo | definir atribuição/autoria sem falsificar histórico |
| Quebrar importação/PDF | lazy load, worker PDF, limites e prévia permanecem funcionais | fixtures reais sintéticas em browser e API isolada |
| Vazamento por nova instrumentação | não persistir finanças no browser nem gravar conteúdo em logs/replay | revisão de payloads/cache/logs e configuração de telemetria |
| Reduzir cobertura mobile/teclado | todas as tarefas essenciais têm entrada e foco utilizáveis | teste manual/automatizado em desktop e mobile com teclado |
| Quebrar relatório | todas as linhas do mês, não só página visível | PDF de fixture longa a partir de viewport mobile e desktop |
| Misturar refactor com infraestrutura | UX não exige mudança de banco/deploy nesta etapa | proposta futura separa comportamento, tokens e contratos de migração |

Não há evidência que exija trocar React, Vinext, Drizzle, SQLite ou Cloudflare. Melhorias propostas aqui são direções para etapa posterior, não implementação autorizada ou plano de migração.

## 16. Matriz preparada para comparação com FINORA

FINORA não foi fornecido/inspecionado. Sua coluna deve permanecer em aberto até evidência equivalente. Comparar recurso existente, qualidade e regra, sem pontuar apenas quantidade de telas.

| Eixo | Base atual e evidências | Perguntas/critério de comparação | FINORA |
| --- | --- | --- | --- |
| 1. Funcionalidades financeiras | Gastos, receitas opcionais, parcelas, importação, filtros e relatório; dashboard/API/imports | Mesma tarefa existe? Manual/importado? Completa na UI ou só API? | A analisar |
| 2. Regras de negócio | Centavos, saldo mensal, competência e exclusão por grupo; validation, finance-months, expense-deletion | As semânticas são equivalentes? O que acontece em ausências e limites? | A analisar |
| 3. Estrutura das telas | Oito telas internas em rota única; componentes e tabela da seção 8 | Hierarquia, densidade, estados e conclusão de tarefa, sem comparar só screenshot | A analisar |
| 4. Navegação | Sidebar, rodapé de cinco itens, Lançar/Mais, sem URL interna; app-shell/dashboard | Número de passos, deep link, voltar, período/carteira e acesso admin mobile | A analisar |
| 5. Design system | Tokens CSS e documentação parcial; globals.css/DESIGN.md | Valores executáveis, escala, variações, drift e semântica financeira | A analisar |
| 6. Componentes | UI primitives, shell, transações, resumos, importador; modais/formulários duplicados | APIs dos componentes, estados e reuso real em telas | A analisar |
| 7. Responsividade | 1100/800/430, tabelas em cartões, safe-area, print; CSS | Paridade de tarefas/dados e comportamento com conteúdo longo/zoom | A analisar |
| 8. Acessibilidade | Semântica/foco/labels parciais; ui.tsx/dashboard/transactions | Teclado, leitores de tela, contraste e erros por campo com prova | A analisar |
| 9. Segurança e privacidade | Tenant/headers/origem/cotas/cache/logs; tenancy/server/worker/schema | Modelo de confiança, menor exposição, autoria, retenção e isolamento testado | A analisar |
| 10. Qualidade da experiência | Otimistas, inline creation, skeleton, feedback desigual; handlers/componentes | Recuperação de falha, previsibilidade, prevenção de perda e esforço de revisão | A analisar |
| 11. Arquitetura técnica | Monólito Worker com módulos, D1 e SSR/cache; vite/worker/db/finance-data | Separação de responsabilidades, contratos e custo operacional comprovado | A analisar |
| 12. Testes e confiabilidade | 24 arquivos Node, funções/SQLite e regex, sem E2E encontrado; tests/package.json | Tipo de prova, cenários críticos, concorrência, acessibilidade e execução atual | A analisar |

### 16.1 Checklist de coleta equivalente

- [ ] Registrar revisão/data/ambiente do FINORA e distinguir código de produção.
- [ ] Preencher fichas de cada funcionalidade com acesso, regra, validação, sucesso, erro e limitações.
- [ ] Separar implementado, parcial, planejado e não encontrado em ambos.
- [ ] Executar os mesmos cenários com dados sintéticos, moeda e meses equivalentes.
- [ ] Comparar família com e sem receitas, inclusive reativação com histórico existente.
- [ ] Comparar parcelas com resto, fim de mês, edição individual e exclusão da compra.
- [ ] Comparar imports com valor ausente, duplicado legítimo, data divergente e detalhes vazios.
- [ ] Observar desktop, 390px/320px, zoom e impressão com muitos registros.
- [ ] Medir passos e recuperação de erro, sem usar apenas preferência estética.
- [ ] Inventariar tokens reais e componentes montados, além de documentação de design.
- [ ] Comparar login/permissões/admin e minimização de dados por papel.
- [ ] Classificar provas: inspeção, unitário, integração, navegador e produção observada.
- [ ] Registrar tradeoffs por eixo; não eleger vencedor antes de conhecer objetivo e evidência.
- [ ] Separar ideias visuais reaproveitáveis de regras que exigiriam decisão de produto.
- [ ] Propor melhorias futuras com critérios de aceite e riscos de regressão preservados.

## 17. Índice de evidências para continuidade

| Assunto | Arquivos/símbolos principais |
| --- | --- |
| SSR e mês inicial | `app/page.tsx` Home/saoPauloMonth/initialRequestUrl |
| Estado/navegação/telas | `app/components/finance-dashboard.tsx:24`, :420 e tabTitle :473 |
| CRUD UI | dashboard addExpense :140; addCategory :171; confirmExpenseDeletion :213; editCategory :230; confirmCategoryDeletion :249; addPayment :264; createHousehold :275; addIncome :288; removeIncome :312; setHouseholdIncome :321; updateExpense :334; updateIncome :357; saveMember :372; updateMember :385; removeMember :397 |
| Componentes/foco | `app/components/ui.tsx:30` DialogFrame; `app/components/app-shell.tsx`; `transactions.tsx`; `finance-summary.tsx` |
| Regras/contratos UI | `app/lib/validation.ts`, `finance-ui.ts`, `finance-client.ts`, `finance-months.ts` |
| API financeira | `app/api/finance/route.ts:14` GET, :28 POST, :98 PATCH, :179 DELETE |
| API administrativa | `app/api/admin/households/route.ts:12` GET, :21 POST, :59 PATCH, :87 DELETE, :104 requireAdmin |
| API importação | `app/api/imports/route.ts`, `app/api/imports/preview/route.ts` |
| UI importação | `app/components/imports/import-workspace.tsx:21`, file-step, column-mapper, preview-table, preview-cards e import-history |
| Parsers/classificador | `app/lib/imports/tabular-parser.ts:12`, :38, :68; `pdf-parser.ts:21`; `classifier.ts:21`; category-rules, fingerprint e validation |
| Leitura/competência | `app/lib/server/finance-data.ts:13` loadFinanceData; finance-months bucketFinanceRows |
| Autorização | `db/tenancy.ts:34`, :53, :94, :98, :110; `app/lib/server/trusted-identity.ts` |
| Schema | `db/schema.ts:10` famílias; :18 integrantes; :32 categorias; :39 pagamentos; :51 lotes; :71 regras; :81 proveniência; :86 despesas; :110 receitas |
| Parcelas | `app/lib/server/expense-deletion.ts`, d1-insert-batching, `drizzle/0007_expense_installments.sql` |
| Segurança HTTP/cotas | `app/lib/server/http-security.ts`, rate-limit, image-security, `worker/index.ts` |
| Logs | `app/lib/server/observability/{config,logger,measure,request-context,runtime}.ts` |
| Estilos e mobile | `app/globals.css`: :root, .app-shell, .side-note, .icon-button, .mobile-expense-action e media queries |
| Infra | `vite.config.ts`, `build/environment-policy.ts`, `build/sites-vite-plugin.ts`, `.openai/hosting.json`, `drizzle.config.ts` |
| Qualidade | `package.json`, `eslint.config.mjs`, `tsconfig.json`, 24 testes em tests, scripts de segurança |
| Intenção/documentação | README, PRODUCT, DESIGN, docs/security-audit e docs/superpowers |

## 18. Limitações finais e resultado desta etapa

O documento cobre as superfícies de aplicação identificadas no repositório, seus modelos, contratos, telas, regras e restrições; não certifica comportamento operacional. Não foram auditadas internamente dependências de terceiros, vulnerabilidades atuais de pacotes, histórico completo de Git, controles Cloudflare/Sites ou políticas legais. Não houve comparação efetiva com FINORA.

Testes existentes foram analisados, mas não executados. Não há resultados novos de build, lint, tsc, navegador, PDF ou produção. Os itens V01–V12 são uma fila de validação com cenários concretos, não defeitos reproduzidos. Referências históricas de testes/deploy não substituem essa validação.

Nesta etapa foi produzido somente este registro técnico. Código funcional, banco, configurações sensíveis e produção não foram alterados; não foram executados add, commit, push, migrações ou deploy. O próximo trabalho pode usar esta base para comparar o FINORA de forma equivalente e, depois de decisões de produto, formular mudanças com critérios verificáveis.
