# Idempotência de importações e lançamentos manuais

Situação: **backend commitado** (`03af0af`, migration `0012` e chave opcional). A **integração no front-end está implementada e aguardando revisão** (sem commit): despesas, parcelas, receitas e importações enviam a chave. A migration `0012` foi aplicada em D1 descartáveis e, em 25/11/2026, no D1 local da revisão (porta 5174), com autorização, depois de backup validado e ensaio numa cópia. Todas as tabelas anteriores ficaram idênticas. Ela **não** foi aplicada em produção.

## Problema

Repetir uma operação (timeout, resposta perdida, clique duplicado, dois dispositivos) gravava tudo de novo:

| Operação | Sem chave (formulários atuais) | Com chave (Etapa 1) |
|---|---|---|
| Confirmar importação (`POST /api/imports`) | Segundo lote inteiro | Lote original devolvido, nada gravado |
| Criar despesa (`POST /api/finance`, `type: "expense"`) | Segundo gasto | Mesmo gasto devolvido |
| Criar compra parcelada | Todas as parcelas de novo (3 viram 6) | Mesmas parcelas devolvidas |
| Criar receita (`POST /api/finance`, `type: "income"`) | Segunda receita | Mesma receita devolvida |

O caminho sem chave continua coberto pelos três testes `todo` de `tests/idempotency-gap-reproduction.test.mjs`. Eles falham de propósito até a interface enviar a chave.

## Migration 0012 (`drizzle/0012_request_idempotency.sql`)

Uma tabela nova, `request_idempotency`, aditiva:
- nenhuma tabela existente é alterada;
- nenhum registro é criado para operações históricas.

| Coluna | Uso |
|---|---|
| `household_id` | Família (FK). A chave é única **por família**: `UNIQUE(household_id, idempotency_key)`. |
| `idempotency_key` | Escolhida pelo cliente por intenção, formato `[0-9A-Za-z_-]{16,64}`, o mesmo das baixas e estornos. |
| `operation` | `import.commit`, `expense.create` ou `income.create`. |
| `request_hash` | SHA-256 do conteúdo **normalizado** (detecta reuso da chave com outros dados). |
| `import_batch_id` / `expense_id` / `income_id` | Resultado original, com `ON DELETE SET NULL`. |
| `installment_group_id` | Resultado de uma compra parcelada (todas as parcelas). |

Um `CHECK` restringe quais referências cada operação pode ter.

**Por que esta modelagem:**
- É uma tabela só para as três operações, com o mesmo contrato, sem `ALTER` em `expenses`, `incomes` ou `import_batches`.
- O índice único decide as corridas dentro da transação, como já acontece em 0010 e 0011.
- `ON DELETE SET NULL` mantém a chave quando o lançamento ou o lote é excluído depois. Um reenvio tardio responde "já processado" e não recria nada.
- O hash do arquivo **não** é chave: importar o mesmo arquivo de novo, com outra chave ou sem chave, continua permitido.

## Contrato da API (retrocompatível)

- **Sem `idempotencyKey`:** comportamento idêntico ao anterior, sem campos novos na resposta. A tabela nova **não é consultada**, então funciona no schema 11.
- **Chave em formato inválido:** `400`, nada gravado.
- **Primeira vez com a chave:** `201`, com a mesma resposta de antes e mais `replayed: false`.
- **Mesma chave e mesmo conteúdo:** `200` com `replayed: true` e as referências originais (`expenses`, `income` ou `batch`), sem gravar nada.
  - Se o lançamento foi excluído depois: `expenses: []`, `income: null` ou `batch: null`, e nada é recriado.
- **Mesma chave com outro conteúdo ou outra operação:** `409` com `code: "idempotency_conflict"`, nada gravado. Outros 409 da importação (por exemplo, categoria alterada) não têm esse código.
- **Chave enviada a um banco sem a 0012:** `503` com `code: "idempotency_unavailable"`, nada gravado. A rota falha fechada: nunca grava sem a proteção pedida.

O hash usa só o conteúdo normalizado, calculado antes das validações que dependem do banco:
- **despesa:** valor em centavos, descrição, categoria, pagamento, integrante, data e parcelas pedidas;
- **receita:** valor em centavos, descrição, categoria, integrante e data;
- **importação:** o arquivo (`fileHash`) e o mês de destino. A revisão (linhas, seleção, categorias) não entra: depois da gravação original, uma nova prévia do mesmo arquivo muda (linhas marcadas como possível duplicidade e desmarcadas, categorias aprendidas), e a revisão nunca reconheceria uma repetição depois de recarregar. Por isso a chave é consultada **antes** da validação das linhas: uma verificação com a mesma chave, o mesmo arquivo e nenhuma linha recebe o resultado original e nunca grava, porque uma chave desconhecida cai na validação e é recusada com 400. Uma confirmação com a mesma chave e outra revisão do mesmo arquivo devolve o lote original, sem aplicar a nova revisão.

**Segurança semântica (decisão revisada):** com a identidade por arquivo e mês, uma seleção diferente pode receber a resposta de uma operação anterior. Para que nunca pareça aplicada:
- **Repetição reconhecida (`200`, `replayed: true`):** a tela nunca usa o sucesso comum ("Importação concluída"). Mostra que o servidor reconheceu a importação **original** deste arquivo, com o resumo devolvido pelo próprio servidor (quantidade de gastos e total do lote gravado). Na confirmação, acrescenta que **a seleção atual não foi aplicada**. A conferência é descartada e o histórico é atualizado.
- **Criada (`201`) depois de uma tentativa incerta com a mesma chave:** a confirmação diz que **esta conferência** foi registrada, com o resumo do servidor, e que a tentativa anterior não foi nem poderá mais ser registrada. Isso é comprovado, porque a chave agora pertence a este lote.
- **Original ainda em trânsito:** as duas usam a mesma chave, então só uma é gravada. Quem perde recebe `200` com o resumo do lote vencedor, nunca o próprio conteúdo. O aviso "ainda não há confirmação" antecipa isso antes da confirmação.
- **Por que não comparar a seleção atual com a original:** isso exigiria guardar linhas ou valores no navegador, o que é proibido por privacidade. O resumo do servidor é a fonte confiável do que foi gravado.
- **Nova intenção:** uma chave nova só é gerada depois de um resultado comprovado (`201`, `replayed` ou `409` com código). Enquanto houver incerteza, qualquer confirmação usa a chave pendente, e nada pode ser gravado duas vezes.

## Atomicidade e concorrência

1. Com a chave, o servidor procura a chave na família. Se ela existir, responde `200` (mesmo hash) ou `409` (hash diferente) sem validar nem gravar. Por isso, um timeout seguido de reenvio é reconhecido mesmo se algo mudou depois da primeira gravação.
2. Se a chave não existir, a linha de `request_idempotency` entra **no mesmo `db.batch`** dos lançamentos:
   - **importação:** logo depois do `import_batches`, antes de categorias, despesas e regras;
   - **despesa simples e receita:** depois do lançamento, com `last_insert_rowid()`;
   - **parcelas:** depois de todos os lotes de inserção, com o `installment_group_id`.
3. O `batch` do D1 é uma transação. Em duas requisições simultâneas com a mesma chave, o índice único faz uma falhar **inteira**: nenhuma parcela, categoria ou regra aprendida fica para trás.
4. Depois de uma falha, a rota **consulta a chave**, sem interpretar a mensagem do banco:
   - se encontrar a chave, responde `200` ou `409`;
   - se não encontrar, a falha foi outra, a rota responde `500` e o reenvio com a mesma chave é seguro.

Como verificado em D1 real (Miniflare), detalhes em `tests/integration/request-idempotency.integration.mjs`:
- **rajadas:** 10 requisições simultâneas por operação gravam exatamente uma vez (um `201` e nove `200`): despesa, receita, 12 parcelas e uma importação que cria uma categoria nova;
- **falhas no meio do lote:** uma importação com categoria nova e regra aprendida, e uma compra em 24 parcelas (3 lotes de inserção), não deixam nada gravado, nem a chave, e o reenvio conclui uma vez;
- **mesma chave com conteúdo diferente, em paralelo com a original:** um `201` e um `409`.

## Backup e restauração

- O exportador detecta o schema do banco:
  - com `request_idempotency`, gera **backup 12**, incluindo a tabela;
  - sem ela, gera **backup 11** completo, como antes. Por isso o backup continua funcionando no D1 da revisão, que segue no schema 11.
- A validação aceita backups 7 a 12. A versão 12 confere formato da chave e do hash, forma por operação, chave única por família e vínculos com família, lote, despesa e receita, mesmo se os hashes do arquivo forem recalculados.
- A restauração aceita um backup **igual ou mais antigo** que o destino; as tabelas novas ficam vazias. Um backup 12 num destino 11 é recusado sem gravar.
- **Atenção:** o código antigo (`main`, schema 11) recusa um banco com a tabela nova, que trata como tabela desconhecida. Depois da 0012 aplicada, só o código novo faz backup pelo app (ver `PREPARACAO_PUBLICACAO.md`).

## Clientes antigos

Nada muda para quem não envia a chave: mesmas validações, mesmas respostas, sem campos novos e sem consulta à tabela nova. A garantia de não duplicar **exige** a chave. Hoje, nenhum formulário a envia.

## Integração no front-end (aguardando revisão)

Implementada em `app/lib/entry-idempotency.ts`, usada por `addExpense` (despesas simples e parceladas), por `addIncome` (`finance-dashboard.tsx`) e por `confirmImport` (`imports/import-workspace.tsx`). Visual e navegação continuam os mesmos.

- **Uma chave por intenção:** `despesa-…`, `receita-…` ou `importacao-…`, gerada no primeiro envio e reutilizada em cliques duplos, timeouts, respostas perdidas, erros 5xx, 503 e recusas de validação.
- **Renovação:** a chave só muda depois de uma resposta que prova o resultado:
  - `201` (criado);
  - `200` com `replayed: true` (repetição reconhecida);
  - `409` com `code: "idempotency_conflict"`.
  Um 409 sem esse código (por exemplo, "categoria mudou durante a conferência") mantém a chave. Um envio anterior ainda em trânsito pode ser gravado, e só a mesma chave impede a duplicidade.
- **Envios concorrentes:** os bloqueios que já existiam (`runMutation`, botão ocupado e `committing` na importação) impedem dois envios simultâneos; mesmo que aconteçam, usam a mesma chave.
- **Respostas na tela:**
  - **Repetição reconhecida:** mostra uma única confirmação ("O envio repetido foi reconhecido e nada foi duplicado"), sem inserir o lançamento duas vezes na tela.
  - **Repetição de algo excluído depois:** informa que já tinha sido registrado e excluído, e nunca o mostra como ativo.
  - **Conflito:** explica que o envio anterior já foi registrado com outros dados e mantém o formulário preenchido.
  - **503:** "A proteção contra lançamentos duplicados ainda não está disponível neste ambiente. Nada foi gravado."
  - **Resultado incerto:** mantém os dados e orienta salvar de novo; a mesma chave garante que nada será duplicado.
- **Sem consulta de "não encontrado":** reenviar com a mesma chave é a própria verificação (o servidor devolve o original ou grava uma única vez). A ausência de uma resposta nunca é tratada como prova de que nada foi gravado.
- **Isolamento e privacidade:** a chave pendente fica em memória e no `sessionStorage` da aba, por família e pessoa (`viewerKey` opaco), em `ff-entry-pending:<família>:<pessoa>:<operação>`. Só ficam guardados a chave, a operação, a data de criação e a marca de incerteza; valor, descrição, pessoa, data do lançamento e linhas importadas nunca são armazenados. Sem `viewerKey` válido, a chave fica só em memória. Outra pessoa na mesma aba nunca reutiliza a chave.
- **Recarregamento:** o conteúdo não é guardado, por privacidade, então a requisição não pode ser repetida automaticamente. Depois de recarregar, aparece o aviso "Um lançamento enviado antes ficou sem confirmação…" e o próximo envio da mesma operação reutiliza a chave pendente:
  - **mesmo conteúdo:** é reconhecido como repetição;
  - **conteúdo diferente, com o original gravado:** recebe 409, com a explicação, e o próximo envio registra como novo;
  - **original nunca gravado:** grava uma vez.
- **Importação pendente:** ao abrir Importações, a pessoa vê um aviso discreto (`role="status"`) de que uma importação anterior ficou sem confirmação e de que deve selecionar de novo o arquivo original, com o mesmo mês. Nada é reenviado sozinho. Ao selecionar um arquivo, o cliente faz uma verificação **sem linhas** com a chave pendente (nunca importa):
  - **mesmo arquivo, já registrado:** "o servidor reconheceu a importação original", com quantidade e total do lote gravado; nada importado de novo, pendência resolvida (se o lote foi excluído depois, avisa que foi excluído);
  - **outro arquivo ou mês, com o original registrado:** conflito explicado; a pendência está resolvida e este arquivo pode seguir como nova importação, que recebe outra chave só na confirmação;
  - **ainda sem confirmação:** a chave e a incerteza continuam, e a confirmação seguinte usa a mesma chave (grava uma única vez).
  O arquivo, suas linhas, valores e dados pessoais nunca são guardados no navegador; só a chave pendente, como nas demais operações.

**Limitações conhecidas:**
- Não há limpeza automática das chaves no servidor.
- O aviso de recuperação aparece uma vez por família e pessoa a cada carregamento.
- Clientes antigos sem chave (por exemplo, uma aba aberta antes do deploy) continuam sem proteção até recarregar.

**Testes:**
- **Unitários:**
  - `tests/entry-idempotency.test.mjs`;
  - `tests/idempotency-gap-reproduction.test.mjs`, em que os três antigos `todo` agora são testes efetivos do fluxo da interface: resposta perdida, clique duplo e recarregamento, para importação, despesa e parcelas.
- **Navegador,** em prévia descartável com a 0012: `outputs/finora-idempotency/validate-idempotency.mjs`, `validate-import-recovery.mjs` (recuperação de importação) e `validate-import-semantics.mjs` (seleção diferente com a mesma chave: 10 → 5 linhas, original em trânsito, nunca recebida, prévia com duplicadas, nova importação intencional), em celular e desktop, que ficam fora do git.
- **Schema 11:** em prévia descartável sem a 0012, o formulário mostra a mensagem de proteção indisponível e não grava nada.

## Ordem segura de implantação

1. Aprovar esta etapa.
2. Ensaiar a 0012 numa cópia do backup (local e de produção), comparando todas as linhas e verificando `integrity_check` e `foreign_key_check`.
3. Aplicar a 0012 **junto com ou depois de** 0008 a 0011, e **antes** de publicar a interface que envia a chave.
   - O servidor desta etapa funciona com ou sem a 0012 enquanto os clientes não enviam a chave.
4. Publicar o servidor desta etapa.
5. Publicar a interface que envia a chave (próxima etapa).
6. Opcional, mais tarde: tornar a chave obrigatória.

**Rollback do código:**
- seguro para os lançamentos;
- o código antigo ignora a tabela, mas não consegue fazer backup com ela presente;
- a tabela não precisa ser removida.
