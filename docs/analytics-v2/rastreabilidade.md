# Rastreabilidade do Analytics 2.0

## Módulos e DP-22

| # | Módulo | Contrato DP-22 | Estado nesta revisão |
| --- | --- | --- | --- |
| 1 | Previsão de Recebimentos | Elegibilidade no fechamento, obrigações e risco próprios. | Chave documental validada no recorte. Entidade econômica entre endossos pendente. |
| 2 | Funil de Cobrança | Universo de obrigações e situação financeira. | Parcial, posição atual por parcela documental. Contratos, USD, situação de cobrança e cobertura pendentes. |
| 3 | Inadimplência por Faixa de Atraso | Universo de obrigações vencidas, situação contratual somente como segmento válido. | Parcial, faixas de parcelas documentais na posição atual. Outras unidades, referência histórica e cobertura pendentes. |
| 4 | Evolução da Inadimplência | Base efetiva na data, preservar denominador contratual da taxa. | Não iniciado |
| 5 | Repasses Excelsior | Componente e elegibilidade protegidos. | Período externo no Financeiro. |
| 6 | Composição do Prêmio | Ativas no contratado atual, perspectivas emitida e recebida têm elegibilidade própria. | Parcial, posição atual com filtro |
| 7 | LTV | Histórico completo do cliente elegível. | Em investigação |
| 8 | CAC | Aquisição no período e clientes distintos. | Em investigação |
| 9 | Evolução da Carteira Ativa | Base e transições efetivas em cada fechamento. | Em investigação |
| 10 | Situação das Apólices | Três situações no padrão da posição atual, qualquer combinação disponível. | Filtro e restauração na Carteira. |
| 11 | Retenção, Cancelamentos e Churn | Preservar populações e eventos históricos. | Em investigação |
| 12 | Distribuição Etária | Ativas no perfil atual. | Parcial, visão por apólice. Identidade entre contratos em validação. |
| 13 | Distribuição de Profissões | Ativas no perfil atual, deduplicar após elegibilidade. | Parcial, cobertura auditada |
| 14 | Inteligência Geográfica | Ativas na exposição atual, privacidade em todos os níveis e combinações. | Parcial, cobertura territorial auditada |
| 15 | Relações de Beneficiários | Ativas na carteira atual, denominador próprio por perspectiva. | Fontes e participações auditadas. Identidade entre apólices, tipos de limite e implantação pendentes. |
| 16 | Cohorts | Aquisição e permanência efetiva no histórico. | Em investigação |
| 17 | Volume de Emissões | Eventos elegíveis no período. | Legado |
| 18 | Reincidência de Erros | Governança e universo de ocorrências. | Legado |
| 19 | Taxa de Inconsistências | Denominador de unidades efetivamente auditadas. | Em investigação |
| 20 | Correções por Apólice | Histórico, situação como segmento apenas com referência confiável. | Legado |

## Decisões de produto

| ID | Decisão vinculante | Evidência ou etapa |
| --- | --- | --- |
| DP-01 | LTV em três perspectivas | Sprint 5, fontes e atribuição |
| DP-02 | CAC contratual e efetivo | Sprint 5, fontes e atribuição |
| DP-03 | Churn efetivo, potencial e risco | Sprint 5, linha do tempo |
| DP-04 | Recuperação e coorte original | Sprint 5, testes históricos |
| DP-05 | Previsão de ativos elegíveis, regular e em risco | Sprint 2, snapshot e obrigações |
| DP-06 | Sete perspectivas geográficas, capital como padrão | Sprint 4, cobertura e privacidade |
| DP-07 | USD | Auditoria de moeda e contratos por módulo |
| DP-08 | Três perspectivas de beneficiários | Sprint 3, identidade e participação |
| DP-09 | Sem conversão e seletor de moeda | Contratos USD |
| DP-10 | Personalização e restauração | Sprint 7 |
| DP-11 | Comparação temporal, por segmento e lado a lado | Comparação legada preservada, extensão Sprint 7 |
| DP-12 | Drill-down e exportação autorizados | Sprint 7, reconciliação |
| DP-13 | Expansão e apresentação individual | Sprint 7 |
| DP-14 | PNG, SVG, Excel e PDF | PDF legado, extensão Sprint 7 |
| DP-15 | Insights determinísticos | Sprint 8 |
| DP-16 | Preservar metas existentes | Princípio transversal |
| DP-17 | Últimos filtros, sem novos perfis nomeados | Preferências de situação e período por usuário. Comparações nomeadas preservadas. |
| DP-18 | Apresentação com seleção | Sprint 7 |
| DP-19 | Qualidade e última atualização | Sprint 8, baseline de completude DP-22 |
| DP-20 | Revalidação em acesso, sincronização e sob solicitação | Sprint 8 |
| DP-21 | Permissões granulares | [Matriz atual](permissoes.md). Alteração depende de prova em Preview e aprovação. |
| DP-22 | Escopo por módulo. Ativas por padrão, exceto Situação das Apólices. | Filtros locais e comparação existente. Histórico, identidade entre contratos, mapas, insights, drill-down, exportações e relatórios abrangentes pendentes. |
