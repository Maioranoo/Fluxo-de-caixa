# Backup próprio e recuperação — implementação local

## Estado e separação do release

Composição isolada baseada exclusivamente na versão 52, commit
`243b7642c54afe1e707d8e0e87fdaeab7ffe17f0`. Os arquivos novos de backup foram
copiados do desenvolvimento posterior ao release mobile, mas o commit mobile
`b5760c3958764f0b05ad61ffc5b91cf2b8d20102` NÃO foi aplicado aqui.
A autenticação, os estilos e as telas existentes da versão 52 foram preservados. Nenhum commit/push/deploy, consulta financeira real,
migração remota, binding, segredo, audiência ou configuração remota foi executado.
Não há endpoint de restauração. Não houve alteração do mecanismo de autenticação.

## Escopo completo de aplicação

O registro explícito `BACKUP_TABLES` deriva as colunas de `db/schema.ts` e inclui:

1. households
2. household_members
3. categories
4. payment_methods
5. import_batches
6. category_rules
7. import_batch_categories
8. expenses
9. incomes
10. request_rate_limits

Inclui todas as famílias, todos os períodos e receitas/categorias de entrada mesmo
com allowIncome=false. Preserva user_id legado, timestamps, installment_group_id,
hashes/fingerprints de importação, IDs e referências. request_rate_limits contém
estado transitório da proteção de requisições, mas foi incluído explicitamente para
preservar todas as dez tabelas de aplicação; não equivale a cookies ou credenciais.

Inclui os high-water marks de sqlite_sequence das tabelas conhecidas, preservando
o próximo ID mesmo após exclusões. Não lê linhas de d1_migrations,
__drizzle_migrations, __appgarden_migrations, sqlite_* ou _cf_* (exceto sqlite_sequence, com finalidade
explicitada). Tabelas de aplicação desconhecidas provocam recusa, sem omissão
silenciosa. Nome, estrutura e SQL de schema são metadados; não são executados a
partir do arquivo. A restauração usa somente migrações locais versionadas confiáveis.

O backup cobre integralmente as dez tabelas da aplicação, não necessariamente o
estado interno da hospedagem ou seu histórico de migrações. A exceção literal
`__appgarden_migrations` é uma decisão de escopo: não há dependência no código da
aplicação, mas sua finalidade interna não foi confirmada documentalmente pela plataforma.
Seu conteúdo não é lido nem restaurado. Outras tabelas desconhecidas continuam bloqueadas.

## Exportação e consistência

POST /api/admin/backup chama requireHousehold e exige isAdmin no servidor, antes
de abrir o snapshot. O administrador global atual tem acesso a todas as famílias;
o seletor de família não limita esse backup. Não há opção fornecida pelo cliente
para autorizar outra pessoa ou contornar a verificação. Origem cruzada é rejeitada
pelo controle existente. O rate limiting existente também cobre essa rota.

Uma única instrução SQLite lê contagens, todas as linhas, metadados do schema e
sequências. Não são páginas/consultas independentes reunidas depois. Isso fornece
o estado consistente da execução dessa instrução, não um bloqueio prolongado de
escritas, bookmark, histórico contínuo nem garantia de incluir escritas posteriores.
Os testes concorrentes com batches atômicos no workerd/D1 local não produziram
combinações parciais entre despesas e total do lote.

Limites: 20.000 registros totais, 1 MiB de JSON em claro e envelope criptografado
inferior a 2 MiB. Uma estimativa conservadora de bytes/escapes é verificada em SQL
antes de agregar JSON; pode recusar bancos menores que o teto nominal. Há também
verificação do tamanho final. Não há truncamento, paginação parcial nem commits
de restauração por partes. Falha/limite retorna erro, sem arquivo parcial.

O teto reduz memória frente ao limite de linha/resultado D1 e à memória do Worker;
não elimina custo de varreduras, sort ou limites de CPU/duração/query do plano
hospedado. Não foram medidos desempenho ou tamanho do banco de produção. Acima
dos limites é necessário outro desenho de snapshot, não simplesmente aumentar o teto.

## Formato v1

Arquivo externo `.ffbackup`, JSON com:

- format: financas-familia-encrypted-backup; version: 1
- cipher: AES-256-GCM; kdf: PBKDF2-SHA256; iterations: 310000
- salt: 16 bytes aleatórios em base64; iv: 12 bytes aleatórios em base64
- ciphertext: conteúdo criptografado e tag GCM em base64

O conteúdo interno possui format=financas-familia-backup, version=1,
schemaVersion=7 (família de schema das migrações 0000–0007), createdAt em UTC,
counts, tableHashes SHA-256, schemaHash e integrity SHA-256 do corpo sem integrity.
snapshot contém rows por tabela, columnOrder (ordem explícita de cada array), info
de colunas, definitions de tabelas/índices/triggers, sequences e unknown vazio.

Cada célula é string ou null. Inteiros SQLite são strings decimais assinadas de
64 bits, sem conversão por Number. Isso preserva centavos, IDs acima de 2^53 e
flags 0/1. Na restauração, valores são parametrizados e inteiros usam CAST AS INTEGER.
Não inferir colunas pela ordem física do schema: usar columnOrder. Nenhum SQL vindo
do arquivo é executado. Versão/schema incompatível é recusada, sem conversão automática.

## Confidencialidade e entrega

Na Administração, o operador escolhe/confirma senha de 8–50 caracteres. A senha
permanece no navegador, nunca vai ao endpoint. O JSON em claro é entregue somente
à sessão administrativa por HTTPS, com private/no-store e bloqueio de cache CDN.
O navegador criptografa e faz uma conferência de descriptografia antes de iniciar
o download. Somente o arquivo criptografado é disponibilizado para download; não
se cria cópia em R2, banco, storage do browser ou repositório. Confirmar o salvamento
no dispositivo: o código não consegue provar que o usuário concluiu o download.

Erros de driver não têm SQL, mensagem ou stack registrados pela nova rota. Não há
logs de linhas, corpo, senha, cookies ou tokens. Logs automáticos/proxies da plataforma
continuam fora da verificação local. O endpoint fornece JSON em claro ao administrador;
não é criptografia ponta a ponta contra o servidor, extensões, XSS ou memória do browser.
JavaScript não garante apagar todas as cópias de strings em memória. Não usar dispositivos
compartilhados, não enviar o arquivo/senha ao chat, não abrir DevTools para exportar HAR.

Guardar senha forte em gerenciador e cópia criptografada fora do dispositivo principal,
com acesso restrito e senha armazenada separadamente. Sem a senha não existe recuperação.
AES-GCM detecta adulteração do envelope; os hashes verificam conteúdo/estrutura. Não há
assinatura de proveniência: alguém que conhece a senha pode fabricar outro backup.
A origem autenticada continua dependendo da borda Sites já documentada como não verificada.

## Verificar recuperabilidade sem banco remoto

Somente quando houver autorização para usar um arquivo real, em máquina controlada:

```powershell
node scripts/verify-backup-local.mjs 'C:\caminho-protegido\arquivo.ffbackup'
```

A senha é solicitada com entrada oculta, sem argumento/histórico/arquivo. O processo
filho recebe somente o ambiente mínimo da ferramenta e um pipe em memória. Não recebe
credenciais Cloudflare nem configuração de bindings do aplicativo. O Miniflare cria
um banco aleatório exclusivamente local, sem persistência, com saída externa negada.
TEMP/TMP usam diretório descartável dentro de outputs/ e são limpos ao terminar.

O processo inicializa o schema com as migrações locais confiáveis, valida formato,
versão, hashes, tipos, IDs e referências/famílias, exige destino vazio e fingerprint
de schema idêntico, e insere tudo em um único db.batch. Violações de unicidade/FKs
fazem rollback do lote inteiro. Se falhar, o destino descartável nunca é promovido.
O fingerprint é estrito, inclusive o texto das definições SQL: diferenças textuais
ou índices/triggers adicionais podem recusar schemas semanticamente equivalentes.
Nesse caso, não ignorar a verificação nem executar DDL do arquivo; requer análise
e compatibilização específica, autorizada separadamente.
O destino é exclusivo do processo; a função não é segura para disputar um banco
compartilhado entre o teste de vazio e a escrita. Não apontá-la para produção.

Em seguida, reexporta e compara todo o snapshot (linhas, schema, sequências), executa
quick_check e foreign_key_check e imprime só contagens e resultado. O banco é descartado.
Sucesso prova restauração local desse arquivo com esse schema, não recuperação da
infraestrutura de produção. Não substitui guardar o arquivo nem recuperar a senha.

## Falha grave e recuperação futura

1. Interromper escritas por procedimento operacional autorizado antes de restaurar.
2. Identificar o arquivo, senha e versão compatível; recuperar a fonte/migrações desse
   schema. Validar em banco local descartável pelo procedimento acima.
3. Preservar o banco afetado antes de qualquer substituição. Registrar o ponto do backup:
   escritas posteriores não estão nele e precisam de reconciliação separada.
4. A restauração da produção NÃO foi implementada/exposta nesta etapa. Exige autorização
   futura e caminho administrativo controlado para um destino vazio compatível, validação
   e religação ao aplicativo. Não reaproveitar importador CSV/PDF nem restaurar sobre dados.
5. Rollback do Worker não restaura dados; voltar ao código de schema diferente pode ser
   incompatível com o banco restaurado. O backup não contém secrets/bindings/audiência,
   arquivos de infraestrutura ou controle interno de migrações do Sites.

Esta funcionalidade ainda precisa ser publicada para gerar backups do banco hospedado.
Ela NÃO protege a primeira publicação que a introduzir, nem resolve retroativamente
o risco operacional já existente na versão 52. Publicação e restauração remota requerem
decisões/autorização separadas. Nenhuma restauração de produção fica implicitamente aprovada.

## Validação desta implementação

Suíte focada: `node scripts/test-backup-local.mjs`. Ambiente limpo, Miniflare/workerd,
bindings D1 aleatórios descartáveis, saída externa negada; duas famílias sintéticas.
Os testes cobrem completude, receitas ocultas, schema/migrações reais locais, inteiros
exatos, timestamps, criptografia/senha errada/adulteração, hashes/versões, autorização,
famílias, rollback, sequências, limites de linhas/bytes, concorrência e comando local
de recuperação. Lint/build são verificações separadas; não houve auditoria geral.

Resultado da execução final: **12 testes passaram, 0 falhas** no D1 local real do
workerd, incluindo restauração pelo processo filho da ferramenta. `npm run lint`,
lint direcionado dos scripts e `npm run build` passaram. A checagem TypeScript
direcionada não encontrou diagnósticos nos cinco arquivos TypeScript novos. Não se
declara corrigida a checagem global preexistente do projeto. Nenhum teste acessou
serviço remoto, banco existente ou dados reais. Não houve nova auditoria visual;
Safari e inspeção visual da nova área administrativa permanecem pendentes.

Antes de publicar: revisar a mudança separada do release mobile; executar o build do
conteúdo aprovado; confirmar limites reais do plano sem ler dados desnecessários;
conferir a nova área em Safari/desktop e acesso administrativo na hospedagem autorizada;
definir quem guarda senha/arquivos e quem executará uma recuperação real. A restauração
local validada não deve ser anunciada como restauração de produção já disponível.


## Personalização de categorias — schema 8

A migração 0008 adiciona somente `categories.icon` e `categories.color`, opcionais. Não regrava categorias, IDs ou lançamentos. O exportador inclui ambas as colunas e emite `schemaVersion: 8`; o envelope criptografado `.ffbackup`, AES-GCM e PBKDF2 permanecem inalterados.

Backups de schema 7 continuam aceitos com as verificações de hashes, contagens, relacionamentos e schema completas. O verificador local valida o manifesto primeiro e aplica apenas as migrações versionadas até o schema declarado (7 ou 8) em um destino novo e vazio. Não executa DDL obtido do backup e não restaura em produção. Para atualizar uma cópia restaurada de schema 7, aplique depois a migração aditiva 0008 no ambiente local, preservando a validação anterior.

Rollback de código não remove as novas colunas. Versões anteriores ao suporte ao schema 8 podem recusar novas exportações de backup por incompatibilidade de colunas; não remova as colunas para contornar essa proteção.
