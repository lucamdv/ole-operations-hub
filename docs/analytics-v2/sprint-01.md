# Sprint 1 — Fundação do Analytics

## Implementação

- Quatro abas com navegação por teclado. A Visão Geral apresenta a posição atual da carteira ativa a partir dos agregados existentes. O catálogo monta os oito painéis nas áreas Financeiro, Carteira e Operacional.
- Catálogo único para disponibilidade de situação, padrão, natureza do período e largura. Situação das Apólices restaura todas as situações. Perfil e composição mantêm Ativas. A seleção persistida pela pessoa prevalece até a restauração.
- Filtros contextuais compartilham popover com margem em desktop e painel inferior acessível em mobile. Situação e período de emissão do prêmio contratado ficam na mesma superfície. Repasses recebe somente um período externo de quitação. As comparações nomeadas conservam o fluxo atual e os controles de data usam a mesma superfície responsiva.
- Preferências por usuário para período geral, janelas próprias e mês de auditoria. Usar período próprio mantém a janela que estava em vigor, inclusive se o período geral mudar depois. Todo o período em um painel pode ser escolhido explicitamente. Usar período geral restaura a herança. Posição atual e competência de auditoria têm controles próprios.
- Histogramas de idade e correções têm altura compacta em conjuntos pequenos, barras limitadas e escala inteira a partir de zero. Barras de prêmio se ajustam à quantidade de coberturas.

## Arquivos e revisão

Rota Analytics, catálogo e preferências em `src/lib/analytics`, componentes de dashboard e filtros em `src/components/analytics`, hooks por usuário e testes de escopo e arquitetura. Os contratos, papéis, ambientes e critérios de aceite foram atualizados em `docs/analytics-v2`.

Aplicados Superpowers para TDD e verificação, Apple Design para hierarquia e contextualização, Frontend Design e UI/UX Pro Max para contraste, foco, margens e toque, e as skills de BI para escala e denominadores. A interface usa o sistema visual e os componentes acessíveis do Cockpit. Os totais produtivos ficam em evidência privada.

A revisão independente verificou a proteção do Repasse e encontrou uma divergência entre a categoria da comparação e a nova aba Carteira. O seletor de comparação passou a ler o mesmo catálogo do dashboard. A revisão também levou à ação explícita de fixar a janela própria antes de mudar o período geral.

## Evidências

- A suíte automatizada com PostgreSQL 17.5 descartável passou em 343 verificações, sem falhas ou cenários omitidos. Typecheck e build de cliente, SSR, Nitro e PWA aprovados. O lint registrou 24 avisos preexistentes e zero erros. Os cinco smoke tests passaram no build servido em loopback.
- Playwright usou os componentes reais e dados sintéticos, em 1280 × 850 e 390 × 844. Cobriu navegação por teclado, categoria Carteira na comparação, fixação e restauração de período, oito combinações contratuais, isolamento entre painéis e persistência após recarga. Conferiu margem do painel móvel, ausência de rolagem horizontal, foco e movimento reduzido.
- As capturas locais mostram Visão Geral e Financeiro no desktop e o filtro da Carteira no celular, nos temas claro e escuro. Foram produzidas fora do Git, sem sessão ou dados de produção.
- O código de cálculo, o componente e o tooltip de Repasses Excelsior foram comparados com o baseline `652bae8`. O período de quitação é aplicado pelo controle externo.

## Bloqueios e rastreabilidade

- Chave financeira documental comprovada no recorte. A equivalência entre endossos ainda requer validação antes da previsão econômica. [Identidades](identidade-obrigacoes.md)
- Idade permanece por apólice até comprovar que a chave da pessoa é reaproveitada entre contratos. Os resultados de completude da Sprint 0 são evidência de preenchimento.
- Matriz atual de autorização e destinos foram registrados. URL efetiva do servidor e sessões por papel em Preview seguem pendentes. [Permissões](permissoes.md) · [Ambientes](ambientes.md)
- DP-22 segue parcial para módulos e superfícies das sprints seguintes. [Rastreabilidade dos 20 módulos e 22 decisões](rastreabilidade.md)
