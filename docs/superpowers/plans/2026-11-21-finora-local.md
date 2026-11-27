# Ambiente local exclusivo para FINORA

Escopo autorizado: infraestrutura de desenvolvimento nesta worktree; nenhuma alteração visual, em produção ou nas demais worktrees.

1. Criar testes para recusar execução fora da branch/worktree e configuração remota, limpar o ambiente herdado e manter estado separado de `.wrangler/state`.
2. Criar configuração Vite/Cloudflare exclusiva para desenvolvimento, somente loopback, sem bindings remotos ou plugin de publicação. Usar `outputs/finora-local/state` e um identificador D1 fictício exclusivo.
3. Preparar o schema pelas migrações versionadas somente nesse D1 local. Semear somente banco vazio com duas famílias, integrantes, categorias, pagamentos, receitas e despesas sintéticas em três meses.
4. Verificar integridade e dados do D1, recusa de nova semeadura, acesso HTTP às duas famílias e preservação dos arquivos de interface e configuração publicada.
5. Documentar comandos, caminhos e limites de isolamento. Não fazer commit, push ou deploy.
