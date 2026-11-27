# Mobile navigation and history

**Goal:** Histórico interno mobile com retorno/avanço e preservação do contexto, sem alterar desktop, dados, permissões ou contratos.
**Architecture:** Store de navegação em memória com identificadores opacos no History API. Snapshots contêm apenas rota, período, IDs, filtros e posição/foco; dados financeiros continuam no fluxo autorizado existente. A família é uma barreira: snapshots de outro escopo nunca são restaurados. A privacidade permanece no provider existente, fora do histórico.
**Spec:** Fase 1.7 solicitada nesta conversa. Execução inline com as skills writing-plans, TDD e verification-before-completion; sem commit nesta entrega.

## Arquivos e responsabilidades
- `app/lib/mobile-history.ts`: máquina testável, sem React nem chamadas de API.
- `app/components/mobile-history.tsx`: provider, bridge, estado de consulta e bloqueios mobile.
- Dashboard: captura/restaura somente estado de apresentação e conecta os atalhos existentes.
- Extrato: snapshot de filtros, página e seleção; retorno com rolagem e foco.
- Formulários/diálogos: informar alterações não salvas e operação pendente ao guard de navegação.

## Etapas
- [x] Testes de histórico, deduplicação, avanço/retorno, snapshots, guard e barreira de família; observar falha inicial.
- [x] Implementar store e bridge mobile; desktop não inicia nem modifica o histórico.
- [x] Integrar navegação, Extrato, detalhes, edição, retorno e guard dos formulários.
- [x] Validar Aurora/Ipê com GET local e mutações simuladas: quatro abas, relatório filtrado, mês/busca/filtros/rolagem, edição/exclusão/cancelamento, dirty forms, Back/Forward, privacidade e família.
- [x] Conferir desktop, build, testes, lint e ausência de mudanças em APIs/schema/regras. Não publicar ou commitar.

## Cuidados de revisão
Popstate não pode gerar push recursivo. Cancelar a saída não pode duplicar entradas. IDs são resolvidos somente nos dados da família e mês carregados. Seleção excluída não pode reaparecer ao avançar. Restauração de rolagem aguarda o carregamento. Dados de formulários e valores não são persistidos em URL, storage ou history.state.

## Resultado da validação
Build e 209 testes aprovados; lint sem avisos. Oito erros preexistentes de TypeScript preservados. Aurora/Ipê: quatro abas, Back/Forward, filtros/período/rolagem/foco, detalhes/edição/exclusão simuladas, guard de rascunho, seletores, limite inicial de diálogo e barreira de família. Sete telas desktop sem diferença de pixels em relação ao HEAD; handlers financeiros idênticos. Dados financeiros locais não foram gravados; integridade e chaves estrangeiras conferidas. Histórico de consulta somente em memória, sem persistência após recarregar a página. Nenhum commit ou publicação.
