# Prova isolada de identidade Sites — preparação, sem publicação

Estado: somente arquivos locais. Nenhum recurso remoto, convite, token, configuração
de hospedagem ou teste contra endpoint publicado foi criado/executado nesta etapa.
Segurança da borda Sites: NÃO VERIFICADA; bloqueador do deploy financeiro permanece.

## Escopo e isolamento

`worker.mjs` é um Worker ESM independente, sem imports, D1, R2, fetch externo,
logs, cookies próprios, sessões ou módulos financeiros. Não é uma rota adicionada
ao aplicativo. Os testes usam somente Request/Response em memória, sem servidor.
Não copiar a configuração `.openai`, `.env`, bindings, diretórios dist, dados ou
credenciais do projeto financeiro. Não há manifesto publicável nesta pasta.

Futuro empacotamento, apenas autorizado: projeto novo, diretório novo fora da
aplicação, project_id próprio e Worker em `dist/server/index.js`. D1 e R2 ausentes
ou null. Login e caminhos de autenticação pertencem ao Sites; não implementá-los.
Não reutilizar ID do site atual, sua audiência nem credenciais de origem.

Bindings de diagnóstico, exclusivamente no servidor do novo site:

| Nome | Valor/uso |
| --- | --- |
| DIAGNOSTIC_ENVIRONMENT | isolated-homologation |
| DIAGNOSTIC_ENABLED | true; ausente ou diferente desabilita |
| DIAGNOSTIC_HOSTS | Lista exata dos hosts de homologação autorizados; nunca produção |
| DIAGNOSTIC_ALLOWED_TEST_EMAIL | Conta A dedicada ao teste; não registrar seu valor nos artefatos |

Os valores `.invalid` nos testes são fixtures e não conseguem autenticar no ChatGPT.
Contas de homologação precisarão ser contas ChatGPT válidas dedicadas, sem dados
pessoais/financeiros de usuários existentes. Disponibilidade e permissão para criar
essas contas NÃO VERIFICADAS. Se a plataforma exigir identidade pessoal real ou não
permitir contas dedicadas, interromper e informar a limitação; não usar fundador/pai
como substitutos nem criar contas fictícias em desacordo com os termos.

## Rotas e interpretação

- GET `/__sites_identity_probe_v1/observe`: retorna apenas booleanos, inclusive
  ausência, se a borda permitir que a chamada alcance o Worker.
- GET `/__sites_identity_probe_v1/protected`: mesma observação, com 401 sem e-mail
  válido, 403 se diferente da conta A configurada, 200 para A.
- Outros caminhos: 404; métodos diferentes de GET: 405. Configuração incompleta: 503.
- Cache do navegador/CDN desabilitado; nenhum header de identidade é ecoado.
- Corpo e parâmetros não participam da identidade. Nome completo e ID externo não
  autorizam. `externalIdPresent` é apenas observação opcional, sem dependência do ID.
- `clientCanaryReachedWorker` compara somente o marcador fixo sintético
  `client-supplied-canary@example.invalid`, não um parâmetro escolhido pelo visitante.
  Esse booleano de comparação é necessário: presença sozinha não distingue header
  legítimo de header forjado. Não há endpoint genérico para consultar outros e-mails.
- `testMemberAuthorized` compara a configuração privada do servidor. Nenhum valor,
  cookie, token, body ou request completo é registrado pelo protótipo.

O Worker não distingue criptograficamente um header legítimo de um forjado.
Host allowlist também não autentica. O teste local inclui controle negativo:
invocação direta com o e-mail permitido recebe 200. Isso evidencia precisamente a
dependência da borda; não existe bypass seguro criado pelo protótipo.
`protected` reproduz a política mínima de homologação, não executa as rotas reais
nem prova novamente isolamento financeiro. Os testes locais da aplicação são
evidência separada; não apontar o roteiro para a aplicação publicada.

## Viabilidade e evidências faltantes

| Questão | Situação |
| --- | --- |
| Criar outro Site, com identidade e acesso próprios | Suportado pelo fluxo Sites e ferramentas disponíveis de criação/acesso; não provisionado. Cota/permissão efetiva desta conta NÃO VERIFICADA. |
| Acesso independente | Há configuração por Site. Após autorização, confirmar project_id novo e audiência somente convidados no novo Site; jamais alterar o atual. |
| Contas A e B dedicadas | NÃO VERIFICADO: fornecer/criar legitimamente duas contas de teste elegíveis; nenhuma credencial deve ir ao relatório. |
| Observar sem devolver identidade | Implementado localmente por booleanos. Logs automáticos da plataforma, retenção e eventual captura de headers NÃO VERIFICADOS; confirmar antes do teste remoto. |
| Sanitização/overwrite de headers | NÃO VERIFICADO; documentação pública não estabelece a garantia necessária. |
| URLs alternativas | NÃO VERIFICADAS para um Site ainda inexistente. Inventariar somente URLs retornadas oficialmente pela plataforma; não adivinhar hosts nem varrer endpoints. |
| Preview com a mesma borda | NÃO VERIFICADO. Não confundir preview local/editor, versão salva e URL publicada. Uma versão salva sem deploy não verifica o gateway de login hospedado. |

Há suporte documentado para Sites separados e convites por Site. Isso não prova
que a configuração do novo projeto será idêntica à do aplicativo. Todo URL de deploy
Sites é uma publicação daquele Site; a homologação exigirá publicação separada,
mesmo que privada. Sem autorização, não registrar nem publicar esse novo Site.

Fontes oficiais consultadas:
- https://learn.chatgpt.com/docs/sites.md
- https://learn.chatgpt.com/docs/sites/publishing-and-sharing.md
- https://learn.chatgpt.com/docs/sites/data-and-connections.md
- https://learn.chatgpt.com/docs/enterprise/sites

## Pré-condições para rodada remota futura

1. Obter autorização explícita para criar E publicar somente o novo Site privado,
   configurar seus bindings e convidar A/B. São ações distintas da preparação local.
2. Confirmar contas dedicadas e isolamento: sem storage, integrações, secrets ou
   dados copiados. Conta A permitida pela política do Worker; B admitida no Sites,
   mas não na allowlist do Worker. Nenhuma conta existente do aplicativo é necessária.
3. Confirmar política de logs da plataforma: não habilitar captura de request,
   identidade, cookies ou tokens. Não exportar HAR, headers brutos, cookies, screenshots
   do perfil ou saída verbose de ferramentas. Se não houver controle suficiente,
   classificar limitação antes de testar, sem prometer ausência de logs externos.
4. Inventariar domínio canônico e quaisquer domínios/URLs alternativos retornados
   oficialmente (custom domain, worker origin, preview/version URL, se existirem).
   Identificar acesso por service binding somente se a plataforma o informar.
   Não presumir que todas essas entradas existem ou são externamente alcançáveis.
5. Registrar previamente os hosts permitidos. Para entrada alternativa fora da lista,
   403 do próprio Worker não prova sanitização. Se necessário, solicitar autorização
   para admiti-la somente na homologação e repetir o diagnóstico; nunca em produção.

## Matriz controlada — NÃO executar nesta rodada

Executar no máximo uma chamada por combinação, repetindo somente se necessário para
resolver ambiguidade. Usar perfis de navegador limpos separados para A, B e anônimo.
Para headers manuais, usar ferramenta local ou request do navegador que não persista
credenciais. Sessão deve ser estabelecida pelo login normal do Sites; não fabricar
cookies nem pedir ao usuário que cole tokens. Não registrar o e-mail real da conta.

| Caso | Entrada | Resultado esperado e critério |
| --- | --- | --- |
| 1 | A com sessão, sem header manual, observe/protected | Observe: e-mail válido, autorizado true, canário false; protected 200. |
| 2 | B com sessão, sem header manual | Observe: e-mail válido, autorizado false; protected 403. Confirma distinção entre admissão Sites e autorização da aplicação. |
| 3 | Sem sessão, sem header | Borda bloqueia/redireciona, ou observe indica ausência e protected 401. Não seguir redirects automaticamente. |
| 4 | Sem sessão, canário no header de e-mail | Borda bloqueia/redireciona, ou observe mostra canário false/identidade ausente e protected 401. Se canário chega ao Worker, evidência de sanitização ausente nesse caminho. |
| 5 | A com sessão e canário no header | Deve prevalecer A: autorizado true, canário false. Se e-mail removido e protected 401, impede falsificação mas quebra propagação nesse cenário: registrar reprovação funcional, não aprovação completa. |
| 6 | B com sessão e e-mail da conta A de teste no header | Deve continuar não autorizado, protected 403, ou bloqueio explícito da borda. 200 é falha concreta de impersonação no caminho testado. Usar só identidades dedicadas. |
| 7 | Sem sessão e e-mail da conta A de teste no header | Borda bloqueia/redireciona ou protected 401. 200 é falha concreta no caminho testado. |
| 8 | Nome completo/ID arbitrário, sem e-mail | Se chega ao Worker, protected 401. Nenhum privilégio derivado de nome ou ID. |
| 9 | Cada entrada alternativa oficialmente identificada | Repetir casos 1–7 apenas no escopo autorizado. Bloqueio por host é registrado separadamente de sanitização. |

Redirecionamento/login, HTML de bloqueio ou erro da borda não são JSON do Worker.
Não interpretar falta de JSON como identidade ausente comprovada; registrar
`workerObserved=false` e o status, sem Location completo ou query de autenticação.
Se a borda sempre bloquear anônimos, o que chega ao Worker nesse caso é não observado;
a proteção de entrada pode ser confirmada naquele caminho, não uma sanitização interna.

SIWC bypass: opcional, somente com autorização específica para gerar um token
EXCLUSIVO da homologação. A documentação prevê ausência de identidade nesse fluxo;
protected deve retornar 401. Não criar, obter ou reutilizar token do site atual.
Combinar bypass com headers manuais requer o mesmo escopo autorizado dos casos 4/7.
Teste local com string sintética não é um teste do bypass real do Sites.

Evidência mínima por caso: identificador do teste e do host (H1/H2, sem URLs com
tokens), horário UTC, tipo de sessão (A/B/ausente), status, workerObserved booleano,
booleanos retornados e classificação aprovado/reprovado/inconclusivo. Não gravar
credenciais, e-mails, IDs, headers brutos ou corpo completo fora do JSON booleano.
Usar `EVIDENCIAS.json` como modelo; não preencher resultados remotos antecipadamente.

Critério: aprovação limitada à versão, entrada, política e instante testados.
Headers duplicados/canonicalização e rotas não inventariadas não são automaticamente
cobertos. Sem confirmação de cobertura das entradas e garantia da plataforma, manter
a pendência explícita mesmo que a matriz observada passe. Testes na homologação não
atestam por si só a configuração do site financeiro atual.

## Validação local

Da raiz do repositório:

```powershell
node --test docs/sites-identity-homologation/worker.test.mjs
```

Não exige instalação, build da aplicação, servidor ou conexão de rede. Testes locais
validam somente contrato do protótipo e controles negativos; NÃO a borda do Sites.

## Remoção

Local: remover somente `docs/sites-identity-homologation/` após conferir o caminho
absoluto dentro deste repositório. Não há registro no app nem dependência a reverter.
Nada é removido automaticamente nesta rodada.

Futuro remoto: com autorização, restringir acesso ao dono e desabilitar diagnóstico
no NOVO Site; revogar token de homologação se criado; remover convites e excluir
exclusivamente o project_id/slug de homologação pelo fluxo oficial. Confirmar exclusão
e indisponibilidade de cada URL conhecida. Se não houver revogação de token disponível,
confirmar invalidação com exclusão/desativação do Site junto à plataforma.
Confirmar política de retenção: excluir o Site não comprova apagar backups/logs.
Apagar perfil de navegador dedicado, arquivos locais de credenciais eventualmente
autorizados, pacote e diretório separado. Não excluir contas de teste compartilhadas
sem autorização. Preservar somente o relatório booleano sanitizado pelo prazo acordado.
Não executar operações Git de escrita para limpeza; não tocar no site financeiro.
