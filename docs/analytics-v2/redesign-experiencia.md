# Experiência do Analytics 2.0

## Estrutura e leitura

A experiência trabalha com dois níveis de leitura. A Visão Geral dá a posição da operação, o caixa do mês, a previsão inicial, os repasses, a inadimplência e a última mudança registrada na carteira. Alertas determinísticos encaminham o usuário para Financeiro. Nas outras abas, a pergunta de negócio e os principais números antecedem a análise detalhada.

| Área | Hierarquia padrão |
| --- | --- |
| Financeiro | Previsão e Repasses em largura integral. Funil e evolução da inadimplência compartilham uma linha assimétrica. Faixas de atraso e composição do prêmio seguem juntas. LTV tem espaço integral para faixas, série e comparação. |
| Carteira | Evolução e situação formam o primeiro par. Risco do vínculo acompanha a geografia em proporção menor. O mapa recebe dois terços da largura ampla. A matriz de coortes tem toda a largura. Idade, profissão e beneficiários ficam no trecho demográfico. |
| Operacional | Taxa de inconsistências e reincidência antecedem o par emissão e correções. O texto dos indicadores distingue mês de auditoria, período geral e critérios próprios. |

As larguras são atributos da apresentação. A ordem salva e os painéis ocultos pertencem ao usuário. Restaurar o padrão aplica a nova sequência. Filtros, comparações nomeadas, exportação, expansão, tela cheia e apresentação continuam acessíveis pelo mesmo fluxo.

## Materiais e interação

A base visual usa a tipografia Inter Tight e os tokens do Cockpit, incluindo azul Excelsior, branco, gelo, tinta e cores semânticas de risco. Números principais usam algarismos tabulares. Bordas finas, alinhamento e escala tipográfica separam indicadores e análises sem recorrer a cartões repetitivos.

A navegação, os controles de filtro, os menus e a barra de apresentação usam material translúcido com iluminação discreta na borda. As superfícies de leitura são opacas. O estilo considera navegadores sem desfoque, redução de movimento, redução de transparência e contraste forçado. O filtro apresenta o escopo no próprio botão e abre como folha no mobile. Desktop usa popover com altura limitada à área útil.

O CSS fica no Analytics. O gráfico de Repasses mantém seu componente, tema, estilos internos, paleta, regras e tooltip. O painel apresenta somente uma leitura resumida do resultado existente na Visão Geral.

## Linguagem e precisão

Pagamentos em análise, mês de referência, previsão inicial, mês de entrada e **Ver detalhes** fazem parte do vocabulário visível. Detalhes metodológicos ficam em divulgações expansíveis. Lacunas e avisos que afetam a interpretação continuam no fluxo principal. As unidades, bases, critérios de conciliação e o significado das séries seguem os contratos em vigor.

## Avaliação

O catálogo continua com 19 módulos. Na revisão, conferir identidade e saturação, navegação por teclado, distinção entre filtros compartilhados e locais, dados sem mês confirmado, séries vazias, as quatro larguras de referência e a integridade dos fluxos de personalização e exportação. A aprovação visual pertence ao Product Owner.

A direção usa a separação entre controles e camada de conteúdo da Apple e adapta ao Cockpit a densidade de leitura de plataformas financeiras. O trabalho aplicou Frontend Design, Apple Design, UI/UX Pro Max e Superpowers. [Materiais no Apple Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/materials)
