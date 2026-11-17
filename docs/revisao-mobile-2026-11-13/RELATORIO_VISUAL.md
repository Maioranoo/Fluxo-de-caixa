# Revisão visual mobile — observações sem correções

**Viewport:** 390 × 844 px. **Capturas:** 170 PNGs de viewport, sendo 79 no modo somente despesas e 91 no modo receitas e despesas. **Perfis:** membro e administrador fictícios. **Ambiente:** Chrome headless, servidor 127.0.0.1 temporário e componentes/estilos reais do frontend.

As telas longas foram registradas no topo, meio e final. Na importação, as posições se referem à área da etapa ou ao histórico; nos diálogos roláveis, à rolagem interna do próprio diálogo. Não foram usadas capturas full-page. Dados, nomes, arquivos, e-mails @example.invalid e respostas são inteiramente sintéticos.

## Como consultar

- [Índice de todas as capturas](INDICE.md): modo, perfil, tela, posição e link para cada PNG.
- [Galeria visual](galeria.html): miniaturas das capturas reais; funciona localmente, sem hospedagem.
- [Manifesto técnico](manifesto.json): dimensões, estado de rolagem, limitações, confirmações nativas e checagem de arquivos funcionais.

## Cobertura

Resumo; Gastos e filtro sem resultado; Novo gasto, parcelamento e cadastros inline; Entradas/Nova entrada no modo habilitado; Categorias e edição/exclusão; Relatório em tela; Mais com/sem administração; período; edição de gasto manual, importado e entrada; exclusão de compra parcelada e erro contextual; administração, integrantes e troca de carteira; configuração completa/mínima, mapeamento CSV, prévia, avisos, edição de linha, edição em massa, envio e histórico de importações; vazio, carregamento, erro de leitura, 401 e 403.

Entradas/Nova entrada não foram forçadas no modo false. O código real decide o que mostrar conforme as permissões recebidas da fixture.

## Inconsistências observadas

| Prioridade | Observação | Evidência real | Impacto/certeza |
| --- | --- | --- | --- |
| P1 | Erro de validação com aparência de sucesso | [Valor zero, somente despesas](somente-despesas/14-validacao-gasto.png), [mesmo estado com receitas](receitas-e-despesas/14-validacao-gasto.png) | Mensagem “Informe um valor...” aparece em fundo verde com check. Confirmado visualmente; contradiz a intenção de erro e pode confundir a recuperação. |
| P2 | Controles de seleção da importação desproporcionais e pouco consistentes | [Radios da configuração](somente-despesas/30-importacao-configuracao-topo.png), [checkbox e seleção da prévia](somente-despesas/33-importacao-previa-meio.png) | Radios/checkboxes aparecem grandes e com distribuição distinta dos controles administrativos. Observação de composição confirmada nas imagens; não equivale a provar falha de área de toque. |
| P2 | Histórico mostra identificador técnico do pagamento | [Itens do lote](somente-despesas/31-historico-lotes-meio.png) | “cartao_exemplo” é exibido no lugar de “Cartão Exemplo”, embora a prévia resolva o nome humano. Confirmado na renderização dos dados sintéticos. |
| P2 | Conclusão da importação não permanece visível após refresh do dashboard | [Enviando](somente-despesas/36-importacao-confirmando.png), [estado após resposta](somente-despesas/37-importacao-apos-resposta-topo.png) | Com resposta 201 simulada, o recarregamento do pai remonta o workspace na configuração. Não foi fabricada uma tela “Importação concluída”. É observação do ciclo de UI controlado; não atesta resultado de persistência no backend. |
| P3 | Hierarquia redundante nos formulários | [Novo gasto](somente-despesas/10-novo-gasto-topo.png), [Nova entrada](receitas-e-despesas/18-nova-entrada-topo.png) | Cabeçalho da página e título do painel repetem a mesma intenção, com eyebrow adicional. Consome área antes dos campos; apreciação visual, não defeito impeditivo. |
| P3 | Padrão de fechamento varia entre diálogos | [Editor manual](somente-despesas/06-editar-gasto-topo.png), [editor da prévia](somente-despesas/34-importacao-editar-linha-topo.png), [período](somente-despesas/03-periodo-topo.png) | Editor manual depende de Cancelar/Escape, enquanto outros apresentam X. As confirmações de entrada/integrante/lote ainda são nativas. Inconsistência observada; nenhuma correção aplicada. |

## O que não foi tratado como defeito

- Rodapé fixo aparecendo no limite inferior do viewport: comportamento esperado. Um elemento parcialmente sob ele durante a rolagem não demonstra inacessibilidade permanente. A investigação anterior validou a exposição integral das seções ao rolar; aqui as capturas preservam a posição real.
- Títulos parcialmente fora da tela em capturas “meio/final”: consequência intencional da posição de rolagem, não clipping do layout.
- Ausência de telas de receita no modo somente despesas: regra de permissão, não recurso faltando.
- Menção a habilitar receitas no painel administrativo de uma família sem receitas: controle administrativo existente, disponível apenas ao perfil autorizado.
- Dados vazios e erros controlados: são estados provocados na fixture para inspeção visual, não falhas observadas em produção.

## Limitações e estados não inventados

1. As APIs foram substituídas apenas na fixture por respostas em memória. As imagens mostram componentes reais reagindo a esses estados; não comprovam autenticação, autorização efetiva, persistência, transações, classificação no servidor ou sincronização de produção.
2. Cinco confirmações nativas de exclusão/remoção foram detectadas e descartadas. O Chrome headless não fornece uma captura confiável dessas janelas no screenshot da página. Mensagens e tipos estão no manifesto; nenhum modal visual foi desenhado para substituí-las.
3. A mensagem de conclusão da importação não permaneceu montada no fluxo do dashboard. O estado pós-resposta foi capturado e indexado; não há imagem fabricada de conclusão.
4. Foi percorrido CSV com o leitor real e respostas sintéticas da prévia. Não foi percorrido o fluxo visual específico de PDF/XLSX/XLS, nem impresso PDF. Não se declara cobertura desses formatos por este ensaio.
5. Não foram capturados seletor nativo de arquivos/data, teclado virtual, Safari/iPhone físico, safe areas físicas, fluxo de login externo nem criação/edição com banco real.
6. Não foram exauridas todas as combinações de validação, paginação com mais de 50 registros ou estados vazios de cada cadastro. A coleção prioriza as telas e etapas solicitadas, sem afirmar teste E2E completo.

## Verificação e integridade

- 170 arquivos PNG com dimensão 390 × 844, referenciados pelo índice; nenhuma captura full-page.
- Percurso final sem falhas de automação ou exceções de JavaScript na fixture.
- Hashes de todos os arquivos em app/, db/, drizzle/, worker/ e build/ permaneceram iguais entre início e fim do ensaio.
- Servidor temporário e navegador foram encerrados ao terminar. Chamadas externas foram bloqueadas; nenhuma conexão com Worker/D1/produção foi utilizada.
- Somente artefatos de documentação e o script de captura em outputs/ foram criados nesta etapa. Não houve implementação corretiva, alteração de API/banco/desktop, deploy ou comandos Git de escrita.
