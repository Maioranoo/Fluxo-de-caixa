# Ambiente local de testes da migração FINORA

Exclusivo da branch `feature/finora-mobile-ui`, criada de `7361990f20fd69183bbcd2ff991b05897dfb135d`. Não altera a interface, autenticação financeira, APIs publicadas, migrações ou configuração de produção.

## Executar

Na raiz desta worktree:

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npm run finora:prepare
npm run finora:dev
```

Dependências e banco já foram preparados nesta entrega. No uso normal, execute somente `npm run finora:dev` e abra `http://127.0.0.1:5174`. Pare com Ctrl+C. No desktop, use o seletor de carteira; no mobile, Mais → Selecionar carteira.

O administrador de desenvolvimento existente é `admin-local@localhost`; não há login/conta de produção. A verificação de acesso local depende do hostname de loopback: não exponha o servidor na rede e não use túnel.

`finora:prepare` só funciona com destino inexistente. Uma segunda execução recusa antes de abrir D1, sem recriar ou apagar dados. Se uma preparação falhar, preserve os artefatos e investigue; não existe comando automático de reset. `finora:dev` exige o marcador de preparação e confere a integridade do banco antes de iniciar, mas permite alterações nos exemplos durante os testes.

**Não use `npm run dev` para este ambiente:** o comando original conserva a configuração anterior e seu diretório padrão. Não rode `wrangler deploy`, comandos remotos ou publicações Sites.

## Estado exclusivo

Estado: `outputs/finora-local/state`, resolvido como caminho absoluto desta worktree. O Vite e o Miniflare 5 usam a mesma raiz persistente `state/v3`. Não se usa `.wrangler/state` de nenhum checkout.

Banco local: `finora-mobile-ui-synthetic-only`, binding `DB`, identificador fictício `cf684210-5b7a-49d1-a8f4-3eb2124f7601`. Esse identificador não foi obtido de produção. O marcador `outputs/finora-local/synthetic-database.json` registra worktree, ID, mês-base e origem sintética. `outputs/` já é ignorado pelo Git.

Cache Vite, logs e registro Miniflare ficam em `outputs/finora-local/`. O plugin pode criar arquivos temporários de ferramenta em `.wrangler/tmp`; isso não é o estado D1 nem `.wrangler/state`.

## Dados fictícios

| Família | Entradas | Integrantes | Categorias | Pagamentos | Despesas | Receitas |
|---|---|---|---|---|---|---|
| TESTE — Família Aurora | Sim | Administrador, Ana Exemplo, Bruno Exemplo | 5 de despesas e 2 de receitas | Pix, cartão e boleto fictícios | 15 | 6 |
| TESTE — Família Ipê | Não | Carla Exemplo, Diego Exemplo | 5 de despesas | Pix, cartão e boleto fictícios | 12 | 0 |

Os dados incluem o mês de preparação e os dois anteriores, além de uma série de três parcelas que chega ao mês seguinte. No mês inicial (novembro/2026), Aurora tem 5 despesas e 2 receitas; Ipê tem 4 despesas. Há Moradia, Alimentação, Transporte, Saúde e Lazer; Saúde fica sem lançamentos para testar uma categoria vazia. E-mails de exemplo usam `.example.test`, além do administrador local.

Nenhum backup, dump ou registro real foi importado. Nenhuma consulta ao D1 de produção foi necessária. As tabelas de importação existem, mas começam vazias; testar importações exige fornecer arquivos fictícios.

## Proteções e limites

- Runner recusa outra branch ou diretório; somente `prepare`, `verify` e `dev` são aceitos.
- Configuração separada em `tooling/finora-local/wrangler.json`, sem importação de `.openai/hosting.json`, account ID, serviços, R2 ou banco remoto.
- `remoteBindings: false`, `remote: false`, `tunnel: false`, servidor `127.0.0.1:5174`, porta estrita e inspector desligado.
- Processo filho recebe uma lista restrita de variáveis de sistema, sem tokens Cloudflare, `NODE_OPTIONS`, seleção de ambiente Cloudflare ou variáveis financeiras herdadas.
- Vite usa diretório de ambiente exclusivo, vazio de `.env*`/`.dev.vars*`; o guard recusa esses arquivos nesse diretório.
- A configuração exclusiva recusa build e preview e não carrega o plugin de empacotamento Sites. O script não oferece deploy.
- Preparação/verificação usam Miniflare sem adaptador remoto e negam saída externa do Worker.
- O servidor Vite não é um firewall de rede do sistema: as garantias aqui são bindings locais, configuração/ambiente controlados e código atual sem integrações remotas financeiras. Não adicionar serviços externos a essa configuração.
- Instalar dependências usa a rede de pacotes npm; isso não é acesso ao D1 ou a recursos de produção.

## Verificações

```powershell
node --test tests/finora-local-environment.test.mjs
npm run finora:verify
# Com o servidor local iniciado:
node tooling/finora-local/verify-http.mjs
```

`finora:verify` confere os fixtures iniciais, e-mails sintéticos, `PRAGMA quick_check`, referências e tabelas. Depois de modificar os exemplos pela UI, essa conferência de baseline pode falhar legitimamente; o início do servidor usa apenas a checagem de preparação/integridade.

`verify-http.mjs` aceita somente a URL fixa de loopback, testa HTML HTTP 200, alternância das famílias, receitas presentes/ausentes, categorias, integrantes e pagamentos. Relatórios ficam em `outputs/finora-local/verification.json` e `http-verification.json`. Eles registram os testes realizados; não são captura global de tráfego.

Em ambiente com sandbox que bloqueia loopback, os processos Miniflare/Vite precisam de permissão local de execução/rede. Isso não requer credenciais Cloudflare.

Documentação oficial de persistência: https://developers.cloudflare.com/workers/vite-plugin/reference/api/ e https://developers.cloudflare.com/workers/local-development/local-data/.
