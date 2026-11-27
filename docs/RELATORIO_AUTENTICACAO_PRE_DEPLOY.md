# Verificação final da autenticação — Finanças da Família

**Data:** 14/11/2026 (America/Sao_Paulo). **Conclusão:** a origem confiável da identidade continua **não verificada**; a pendência de autenticação antes da publicação não pode ser encerrada apenas com o código/documentação/metadados disponíveis.

## 1. Escopo e evidência

Revisão estática do código atual: entrada Worker, SSR, quatro módulos de API, carregador financeiro, tenancy, resolvedor de identidade, helper de login, validações HTTP, build e testes existentes como material de leitura. git ls-files confirmou que os arquivos centrais de autenticação, Worker, SSR e configuração de build pertencem ao código versionado. Nenhuma lógica foi modificada.

Foram consultadas fontes oficiais OpenAI/Cloudflare e, por Sites get_site, somente metadados da hospedagem atual. Do retorno foi exibida/persistida apenas uma projeção sem tokens, credenciais ou e-mails/IDs pessoais. Não foram chamadas APIs do aplicativo, lidos dados D1, consultados logs de produção, lidos secrets runtime, executados scripts de HTTP/invasão, testes financeiros/visuais, build, deploy ou Git de escrita.

- [Metadados Sites filtrados](autenticacao-sites-2026-11-14.metadados.json).
- [Escopo, fontes e hashes dos arquivos analisados](autenticacao-sites-2026-11-14.fontes.json).

## 2. Como a identidade chega e é autorizada

1. A infraestrutura de hospedagem entrega um Request ao fetch do Worker ([worker/index.ts](../worker/index.ts):43). O Worker cria contexto/rate limits e despacha ao Vinext. Não verifica uma sessão/token de usuário nesse ponto.
2. requestWithContext copia os cabeçalhos recebidos e redefine somente x-request-id ([request-context.ts](../app/lib/server/observability/request-context.ts):16–20). Não elimina nem comprova a origem dos cabeçalhos oai-authenticated-user-*; isso precisa ocorrer antes, na plataforma.
3. resolveTrustedIdentity lê e-mail e ID dos dois cabeçalhos, remove espaços externos e normaliza o e-mail para minúsculas. Exige ambos não vazios, e-mail válido (até 254 caracteres) e ID até 256 caracteres. Erro resulta em AccessError 401. ID é tratado como identificador opaco; não há verificação de assinatura, JWT, sessão, emissor, expiração ou associação criptográfica entre os dois valores ([trusted-identity.ts](../app/lib/server/trusted-identity.ts):12–23; [validation.ts](../app/lib/validation.ts):33–41).
4. Fora do modo local, o hostname da URL precisa coincidir exatamente com SITE_HOST normalizado ou com o hostname canônico padrão. Outro hostname gera 403. Essa comparação limita roteamento; não autentica quem criou os cabeçalhos.
5. requireHousehold resolve um integrante por userId OU e-mail, pode associar/atualizar userId e só então entrega o contexto autorizado. Sem integrante elegível, retorna 403; o bootstrap usa configuração explícita inicial/local ([tenancy.ts](../db/tenancy.ts):53–95, 98–132).
6. Administrador é local OU e-mail exatamente igual a ADMIN_EMAIL normalizado. A autorização administrativa não vem de um cabeçalho de role nem simplesmente de role=owner da tabela. requireAdmin exige esse contexto; escolha de outra carteira exige canAccessHousehold.

**Distinção:** validar formato/presença e consultar o cadastro é responsabilidade do aplicativo. Autenticar a pessoa e garantir que os valores recebidos pertencem à sessão correta é responsabilidade da plataforma neste modelo.

## 3. Garantias confirmadas

| Garantia | Evidência e alcance |
| --- | --- |
| Ausência de identidade não é convertida em usuário anônimo com acesso financeiro | O resolvedor exige os dois campos. A exceção é somente o modo local explicitamente condicionado. |
| Todas as operações financeiras inventariadas passam pela autorização familiar | GET finance usa loadFinanceData → requireHousehold; POST/PATCH/DELETE finance, GET/POST/DELETE imports e POST preview chamam requireHousehold. O carregador SSR também usa esse caminho. |
| Administração é autorizada no servidor | GET/POST/PATCH/DELETE de admin/households chamam requireAdmin, que rejeita !context.isAdmin. Ver [route.ts](../app/api/admin/households/route.ts):15,25,63,91,104–107. |
| Cabeçalho x-household-id não concede acesso sozinho | ID é validado; uma carteira diferente só é permitida a administrador, e a família precisa existir. |
| Fallback local é restrito no código | Exige simultaneamente NODE_ENV=development, LOCAL_ADMIN_ENABLED="true" e hostname exatamente localhost ou 127.0.0.1. O esquema de URL escolhido por prefixo no SSR não substitui essa comparação exata. |
| Build normal configura fallback desligado | vite.config.ts:58 define produção/false no build e development/true em serve. Não comprova os valores efetivos de uma publicação gerenciada. |
| Avisos/privacidade adicionais não liberam autenticação | Rate limits e cabeçalhos private/no-store/frame-ancestors existem. assertSameSite reduz requisições de navegador de origem diferente, mas aceita ausência de Origin; não autentica clientes HTTP. |
| Audiência atual do Site tem política custom | Consulta read-only confirmou Site ativo, access_mode=custom, política de acesso presente e auth_client_id presente. O hostname vivo coincide com o padrão canônico do código. Isso não prova sanitização de cabeçalhos ou que a versão local seja a versão publicada. |

## 4. Caminhos alternativos e acesso direto ao Worker

- Não foi identificado, no inventário de rotas financeiras/administrativas, um handler ativo que dispense requireHousehold/requireAdmin. Não há uma flag de query/body ou Authorization comum que substitua os dois cabeçalhos no resolvedor.
- O Worker **não é um gate universal de autenticação**: aplica rate limits e depois despacha. A autorização acontece no carregador/handlers. Assets e otimização de imagens são caminhos distintos de conteúdo estático, não permissões para dados financeiros.
- GET / pode retornar o shell sem dados quando a autorização inicial falha: Home captura o erro e deixa initialFinance=null. Isso não é, por si só, acesso financeiro sem autenticação. Não se deve prometer que toda visita anônima receba um 401 HTTP na página HTML.
- app/chatgpt-auth.ts contém outro helper que lê presença de cabeçalhos e constrói links de login/logout. A busca de usos não encontrou consumidores desse helper nas rotas atuais. Ele não é uma rota por existir em app/. Não foi encontrado bypass ativo por esse módulo; seu uso futuro como substituto do resolvedor seria uma proteção mais fraca e exigiria revisão.
- Para APIs, a comparação de hostname utiliza Request.url. Para o SSR, Home reconstrói essa URL a partir do cabeçalho Host, com fallback para o domínio canônico ([page.tsx](../app/page.tsx):12,36–39). Portanto, essa defesa depende também da normalização de Host na infraestrutura. A origem original do Worker não é comprovada pelo helper SSR.
- Não há nos arquivos examinados prova de que workers.dev, URLs de versão/preview, domínios adicionais ou bindings de serviço estejam desativados ou passem pelo mesmo gate. Acesso direto com hostname diferente é recusado pelo resolvedor normal, mas isso não prova que todo caminho de entrada preserve a URL/Host esperados.

## 5. SITE_HOST, ADMIN_EMAIL e modo local

| Configuração | Tratamento no código | Situação da hospedagem | Confirmação mínima |
| --- | --- | --- | --- |
| SITE_HOST | trim/lowercase, comparação exata com hostname; ausente/vazio usa padrão canônico. Aceita um único hostname, não uma URL completa. Configuração incorreta tende a negar acesso legítimo. | Valor runtime **não verificado**. O hostname vivo foi confirmado e coincide com o fallback. | Responsável confirmar o hostname esperado, sem esquema/caminho/porta; documentar como domínios adicionais e Host chegam ao SSR. |
| ADMIN_EMAIL | trim/lowercase, comparado ao e-mail recebido após resolução do integrante. Não há validação de configuração na inicialização; ausente/inválido não cria admin em produção, mas pode bloquear o administrador legítimo. | Valor e titular pretendido **não verificados**; secrets não foram consultados. | Proprietário confirmar privadamente o endereço correto e o cadastro elegível; registrar apenas um resultado aprovado/reprovado, sem colar o valor em relatório/chat. |
| NODE_ENV | Modo local exige exatamente development. Production ou valor ausente não satisfaz o fallback. | Valor runtime **não verificado**. | Confirmar NODE_ENV=production na versão candidata. |
| LOCAL_ADMIN_ENABLED | Modo local exige string exatamente true e hostname loopback. O modo local concede isAdmin e pode iniciar bootstrap. | Valor runtime **não verificado**. | Confirmar false/ausente e que servidor dev não é exposto por proxy/túnel a dados reais. |
| INITIAL_HOUSEHOLD_MEMBERS e vínculo de identidade | Bootstrap explicitamente autorizado pode cadastrar integrantes iniciais e associar registros legados; resolução também pode gravar userId. | Conteúdo runtime e registros reais **não verificados**, sem consulta D1. | Proprietário validar configuração existente de forma privada; não usar GET / ou /api/finance em produção para um teste aparentemente só de cabeçalhos. |

A classificação development/production usada no contexto de logs é inferida do hostname e serve à observabilidade; não é a variável que autoriza o administrador local.

## 6. Documentação oficial: o que ela estabelece e o que não comprova

A documentação OpenAI de [dados e conexões de Sites](https://learn.chatgpt.com/docs/sites/data-and-connections.md) descreve o encaminhamento de e-mail autenticado, nome completo opcional e autorização no servidor. A seção consultada não especifica o cabeçalho oai-authenticated-user-id nem um mecanismo de assinatura/stripping. A ausência de especificação não demonstra que o ID não seja fornecido: seu contrato permanece **não verificado**.

A mesma página descreve bypass SIWC sem identidade de visitante e sem os cabeçalhos autenticados. No código atual, um token desse tipo não substitui e-mail/ID. Isso é comportamento documentado e lógica local, não observação do Site publicado. Nenhum token foi gerado, usado ou exibido.

A documentação de [gestão de Sites](https://learn.chatgpt.com/docs/sites/managing-a-site) situa variáveis/secrets nas configurações de hospedagem, separadas do manifesto local. Não foi feita consulta aos secrets runtime.

A documentação de [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#disabling-workersdev) informa que desabilitar essa rota não desabilita automaticamente URLs de versão/preview/deployment. Isso orienta o inventário de entradas; não demonstra que tais URLs existam neste Site gerenciado.

## 7. Garantias não verificadas, riscos e bloqueadores

| Item | Risco concreto/condição | Classificação e bloqueio |
| --- | --- | --- |
| Origem dos dois cabeçalhos | O app confia em strings recebidas, sem prova criptográfica própria. Se uma entrada preservar valores fornecidos pelo visitante, dados de outro integrante e o endereço administrativo poderiam ser apresentados ao resolvedor como identidade confiável. | **Não verificada; bloqueador de publicação.** Condição de infraestrutura, não vulnerabilidade de produção comprovada. |
| Contrato do ID e do par ID/e-mail | A consulta por ID OU e-mail e a reassociação de ID confiam que ambos pertençam ao mesmo principal. Valores inconsistentes podem selecionar/vincular o integrante errado ou causar conflito de unicidade. | **Não verificado; bloqueador até confirmar contrato ou definir ajuste específico.** Não houve tentativa contra contas reais. |
| Uniformidade de todos os caminhos | Uma rota de origem, domínio secundário ou proxy que contorne o gate invalidaria o modelo de confiança. O código não prova exclusividade de entrada via Sites. | **Não verificada; bloqueador de publicação.** |
| Host no SSR | URL reconstruída pelo Host e fallback canônico reduzem o valor da checagem de hostname como defesa independente. | Fragilidade local confirmada por leitura; exploração e impacto na hospedagem **não verificados**. Não equivale a bypass autônomo de identidade. Requer confirmar Host/roteamento ou endurecer separadamente se não garantidos. |
| Valores efetivos de runtime | Build correto não demonstra que a hospedagem aplicou as mesmas flags ou o administrador pretendido. | **Não verificados; condição operacional de liberação.** |
| Helper de autenticação mais fraco, sem uso atual | Um uso futuro de getChatGPTUser como autorização financeira ignoraria controles atuais. | Sem bypass ativo encontrado. Observação de manutenção, não bloqueador isolado. |

Não foi identificada uma vulnerabilidade explorável de produção com a evidência disponível. Também não é possível afirmar que tudo está autenticado corretamente apenas porque existe sign-in ou client_id cadastrado.

## 8. Procedimentos mínimos para encerrar a pendência

1. **Confirmação da plataforma:** obter do responsável técnico por Sites uma confirmação vinculada a este Site/versão de que TODOS os valores de oai-authenticated-user-email/id enviados pelo visitante são removidos/substituídos (não concatenados), e que os dois campos entregues ao Worker pertencem à mesma sessão autenticada. Para visitante sem sessão, inclusive chamadas de serviço/bypass, confirmar ausência de identidade de usuário.
2. **Contrato de ID:** confirmar explicitamente que oai-authenticated-user-id é fornecido neste tipo de Site, é estável e único no escopo dos seus visitantes (incluindo convidados) e tem semântica compatível com o vínculo salvo pela aplicação. Não remover a exigência do ID nem deduzir um ID a partir do e-mail sem investigação/autorização separada.
3. **Rotas/Host:** obter inventário sanitizado de entradas do Worker: domínio canônico, custom domains, URLs diretas, versões/previews e service bindings. Confirmar que cada entrada é inacessível ao visitante ou aplica o mesmo gate e normalização confiável de URL/Host antes do app, inclusive SSR. Não basta confirmar workers.dev=false.
4. **Runtime:** proprietário/responsável conferir privadamente SITE_HOST, ADMIN_EMAIL, NODE_ENV e LOCAL_ADMIN_ENABLED nas configurações da versão candidata; registrar apenas valores não sensíveis/booleans de conformidade. Confirmar manutenção da audiência pretendida e tratamento dos convidados. A consulta atual já confirmou custom, mas não certifica a publicação seguinte.
5. **Se a plataforma não fornecer evidência suficiente:** manter a publicação bloqueada. Uma confirmação comportamental pode ser planejada em homologação separada e expressamente autorizada, com endpoint diagnóstico sem D1 que retorne apenas marcadores/booleans redigidos para sessão normal e anônima. Não usar os endpoints financeiros atuais, não coletar valores de cabeçalhos reais e não fazer probes de produção.
6. Se qualquer garantia de proxy confiável não puder ser obtida, propor separadamente uma autenticação verificável no servidor ou isolamento adicional da origem. Esta auditoria não implementa uma nova autenticação e não assume que JWT próprio seja obrigatório quando a plataforma comprovar uma borda confiável.

### Pergunta objetiva a enviar à plataforma

> Neste Site e na versão candidata, todos os caminhos até o Worker passam por uma borda que sobrescreve os dois cabeçalhos de identidade com um par ID/e-mail consistente da sessão autenticada, elimina identidade enviada pelo cliente ou em chamadas sem visitante autenticado e impede acesso alternativo ao Worker fora dessa garantia? Qual é o contrato suportado de oai-authenticated-user-id e como Host/URL são normalizados no SSR?

Esse texto é apenas um roteiro: nenhuma mensagem foi enviada a terceiros. A confirmação deve ser acompanhada da conformidade das variáveis runtime, sem expor seus valores privados.

## 9. Resultado e alterações desta etapa

**Autorização familiar/administrativa:** barreiras confirmadas por inspeção. **Autenticidade dos cabeçalhos na hospedagem:** não verificada. **Recomendação:** manter o gate de publicação pendente até cumprir itens 1–4, ou aprovar solução alternativa se a plataforma não sustentar esse contrato. A aprovação do D1 local e do redesign permanece válida e não substitui essa verificação.

Arquivos produzidos: este relatório e dois manifestos de evidência estática/metadados filtrados. Nenhuma alteração de código, design, configuração remota ou secrets. Não houve teste de invasão, acesso a dados financeiros, deploy ou comando Git de escrita. Os testes de identidade existentes foram lidos, não reexecutados nem apresentados como comprovação da infraestrutura.
