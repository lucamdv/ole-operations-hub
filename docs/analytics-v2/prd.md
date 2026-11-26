# Analytics 2.0 do Cockpit Olé

O Analytics serve à leitura executiva e à investigação financeira, operacional e contratual. A Visão Geral reúne os KPIs autorizados. Financeiro, Carteira e Operacional exibem seus módulos, com filtros contextuais e comparações na mesma interface do Cockpit.

## DP-22 — Situação contratual

Composição, perfil, exposição e completude da carteira atual usam apólices ativas por padrão. Cada módulo aplicável aceita qualquer combinação de Ativas, Suspensas e Canceladas. A última seleção pertence ao usuário e ao módulo. A restauração volta a Ativas. A seleção explicitamente vazia apresenta um estado vazio e continua vazia ao reabrir.

A situação é contratual. Inadimplência financeira por si só mantém a apólice ativa. A elegibilidade é aplicada às apólices antes de consolidar segurados, beneficiários ou clientes distintos. Os mesmos critérios precisam acompanhar gráficos, KPIs, numeradores e denominadores, mapas, insights, drill-down, comparações, exportações, relatórios e apresentação.

Em uma análise histórica, a situação é a que vigorava na data de referência. A posição atual da apólice só pode ser usada com o rótulo de posição atual. Se eventos ou snapshots confiáveis faltarem, a perspectiva histórica fica indisponível. Retenção, churn, cohorts, cancelamentos, LTV, CAC, emissões, auditorias, recebimentos e obrigações seguem seus próprios contratos.

## Aceite

- Testar as oito combinações, incluindo nenhuma, com a situação padrão e a restauração. Conferir persistência por usuário, independência entre módulos e comparações nomeadas existentes.
- Reconciliar escopo, detalhamento, numerador e denominador. Distinguir ausência de base, zero de preenchimento e seleção vazia. Testar apólice ativa inadimplente, pessoa com várias apólices e cancelamento posterior à posição histórica.
- Conferir escopo e data visíveis em desktop e mobile, inclusive por teclado. Exportações, relatórios e apresentação devem levar o escopo efetivo.
- Preservar Repasses Excelsior em fontes, elegibilidade, regras, apresentação e resultados. O filtro DP-22 fica fora desse gráfico.

[Rastreabilidade](rastreabilidade.md) · [Contratos de aplicação](contratos.md) · [Auditoria da Sprint 0](sprint-00.md)
