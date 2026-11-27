# Integração da reconciliação de lotes com D1 local

**Data:** 14/11/2026 (America/Sao_Paulo). **Resultado: APROVADO no D1 local.**

## Ambiente e isolamento

- Miniflare 5.20260921.0-alpha, workerd 1.20260921.1 e drizzle-orm/d1 0.45.2 já instalados; nenhuma dependência foi instalada.
- Binding TEST_DB criado pelo Miniflare, com identificador aleatório exclusivamente local. Sem account ID, database ID de produção, token, remote binding ou configuração Wrangler/Sites.
- Runner inicia Node com ambiente explicitamente permitido (diretórios Windows/toolchain, TEMP/TMP descartáveis, NODE_ENV=test e caminhos do teste); não repassa credenciais ou variáveis de produção.
- Runtime vinculado a 127.0.0.1, cf desabilitado e outboundService configurado para negar conexões externas. Nenhum túnel, deploy ou serviço remoto foi utilizado.
- Banco e diretório temporário exclusivos de cada execução, removidos ao terminar. mf.dispose() encerrou o runtime. Limpeza confirmada no manifesto.
- Fixture SQL sintética das tabelas pertinentes, com FKs e registros de duas famílias. Não foram executadas migrações do projeto ou importados dados existentes.

## O que foi integrado de fato

O teste utiliza o binding D1 do workerd com drizzle(binding, { schema }), importando o schema atual e o helper real importBatchTotalsValues. Os updates/deletes e a reconciliação são enviados por db.batch, como nas rotas atuais. Foram validados a execução pelo adaptador D1, o RETURNING/mapeamento dos resultados e a leitura independente dos agregados. Não é um mock de D1 nem uma substituição por node:sqlite.

getDb() não foi chamado para evitar qualquer binding do aplicativo; o binding local foi injetado explicitamente no mesmo driver Drizzle. Autenticação, HTTP completo das rotas e a borda Sites permanecem fora desta validação restrita ao fluxo D1.

## Casos e evidências

| Caso | Resultado observado |
| --- | --- |
| Edição repetida do mesmo valor | Três itens, total 750 centavos; não acumulou delta na repetição. |
| Exclusão repetida e lote vazio | Primeiro DELETE retornou um ID; repetição retornou lista vazia. Ao apagar o restante: itemCount=0 e totalCents=0. Família B permaneceu em 1/900. |
| Duas edições do mesmo item com leitura antiga igual | Ambos leram 100 antes das escritas; duas chamadas ficaram simultaneamente pendentes no cliente. Na execução registrada venceu 350 e o lote terminou em 3/850, igual à soma real. A ordem vencedora não é uma garantia do teste. |
| Edições concorrentes de itens diferentes | itemCount=3, totalCents=700, sem atualização perdida no agregado. |
| Duas exclusões concorrentes do mesmo item | Retornos com 1 e 0 linhas, respectivamente; itemCount=2, totalCents=500. |
| Exclusões concorrentes de itens diferentes | itemCount=1, totalCents=300. |
| Edição e exclusão concorrentes do mesmo item | Item ausente ao final; itemCount=2, totalCents=500, sem ressurreição. |
| Separação entre famílias | IDs de item/lote da B combinados com contexto A não mudaram nenhuma linha. Edição válida da B alterou somente seu lote para 1/1000; A ficou em 3/600. |
| Falha da reconciliação após editar | Trigger sintético na segunda instrução lançou fixture injected reconciliation failure. Snapshot completo de itens e lotes permaneceu idêntico ao anterior. |
| Falha da reconciliação após excluir | Mesma falha injetada na segunda instrução; item não desapareceu e nenhum metadado parcial permaneceu. |
| Falha depois de alterar item e reconciliar lote | Terceira instrução violou uma chave primária/UNIQUE. Item e metadados foram integralmente restaurados. |

Os itens sequenciais/repetidos/lote vazio compõem um teste; a suíte focada contém **10 testes, 10 aprovados, 0 falhas**, exit code 0. O lint direcionado dos dois arquivos de teste/runner também passou. A comparação de snapshots nos três testes de falha abrange as duas famílias.

Concorrência significa chamadas db.batch iniciadas antes de qualquer delas terminar (peakClientInFlight=2, eventos start/start/end/end no manifesto). As instruções dentro de cada batch são sequenciais e atômicas, conforme o modelo D1; não se afirma execução paralela de statements dentro da transação.

## Reprodução e arquivos

```powershell
node scripts/test-d1-local.mjs
```

O sandbox Windows pode exigir permissão para a comunicação loopback Node↔workerd. Isso não provisiona recursos Cloudflare. O runner tem limite de 120 segundos e usa armazenamento descartável próprio.

- [Teste de integração](../tests/integration/d1-batch.integration.mjs).
- [Runner com ambiente restrito e limpeza](../scripts/test-d1-local.mjs).
- [Manifesto técnico: versões, resultados, retornos, falhas e hashes](estabilizacao-pre-deploy/d1-local-integration.json).
- [Saída TAP da execução aprovada](estabilizacao-pre-deploy/d1-local-integration.tap.txt).

## Conclusão e limites

A pendência de integração da reconciliação com o adaptador D1 foi resolvida no ambiente D1 local permitido pelo pedido. itemCount/totalCents, repetições, concorrência e rollback completo de db.batch passaram. Nenhuma alteração no código funcional foi necessária nesta etapa.

Isso não é uma validação de disponibilidade, replicação ou configuração do serviço D1 remoto, nem garante idempotência de criação de lançamentos/importações: os testes são de edição/exclusão/reconciliação. A validação externa dos cabeçalhos de identidade continua pendente e não foi abordada. Não há aprovação automática de deploy.

Como contexto técnico, a [documentação de D1 local](https://developers.cloudflare.com/d1/best-practices/local-development/) descreve Miniflare/workerd para ambiente local, e a [API batch](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch) documenta rollback da sequência quando uma instrução falha. O resultado acima deriva da execução local registrada, não apenas da documentação.
