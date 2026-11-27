# Importações mobile — Fase 1.2

Escopo aprovado: apresentação mobile; manter parsers, centavos, payloads, APIs e desktop. Sem commit ou publicação.

1. Cobrir a resolução visual por ID/tipo e os estados da conferência com testes renderizados. Executar antes da implementação.
2. Adaptar FileStep, ColumnMapper e ImportWorkspace com seletores financeiros responsivos; no desktop manter os controles nativos. Acrescentar progresso informativo e contexto da família apenas no mobile.
3. Reutilizar CategoryIcon nos cartões de prévia e na prévia da edição, sem associação por nome. Manter as ações e validações existentes.
4. Criar CSS restrito a screen/max-width:800px para configuração, mapeamento, conferência, editor e histórico. Tratar textos longos, teclado e safe areas sem alterar telas externas.
5. Verificar arquivos sintéticos, duplicidades, edição, confirmação e exclusão do lote local em Aurora e Ipê. Remover apenas os lotes criados na validação e comparar os registros originais.
6. Executar build, suíte, lint e TypeScript; revisar alterações, responsividade e desktop. Entregar para revisão visual, sem commit.

## Verificação executada

- Build e lint concluídos; 176 testes passaram. TypeScript mantém os oito erros preexistentes fora dos arquivos alterados.
- Aurora e Ipê: CSV com 54 linhas, duplicidades/crédito/valor inválido desmarcados, paginação, edição, classificação, pagamento e pessoa. Cada lote confirmado teve 50 itens e 63.033 centavos após a edição.
- Excel em modo mínimo: 1.829 centavos, sem inventar data, categoria, pagamento ou pessoa. PDF digital reconhecido e PDF sem linhas com erro recuperável.
- Histórico: consulta dos itens, exclusão e bloqueio de acesso pela outra família. Lotes e categorias criados na validação removidos pelo fluxo existente.
- Conferência local final: 27 despesas, 6 entradas, 12 categorias, nenhum lote/regra residual; registros originais preservados, integridade e chaves estrangeiras válidas.
- Mobile de 320 a 800 px sem rolagem horizontal; teclado Enter/End/Escape, restauração de foco, fundo inerte, confirmação de descarte e editor com viewport de 480 px verificados.
- Categoria personalizada confirmada na prévia pelo ID (home/red), sem confirmar esse arquivo. Desktop comparado com e sem as novas regras mobile: composição mantida, seletores nativos preservados.
- Artefatos de navegador, arquivos sintéticos e relatórios ficam em outputs ignorado pelo Git. Nenhuma API, regra financeira ou migração alterada; nenhum commit ou publicação.

Limite da validação: navegador Chromium com viewports simulados; teclado físico iOS/Android requer revisão no aparelho. O indicador de mapeamento descreve o fluxo de planilhas; PDFs seguem diretamente para conferência, conforme o parser existente.
