# Rastreabilidade do Analytics 2.0

## Módulos e DP-22

| # | Módulo | Contrato DP-22 | Estado nesta revisão |
| --- | --- | --- | --- |
| 1 | Previsão de Recebimentos | Elegibilidade no fechamento, obrigações e risco próprios. | Painel integrado à origem existente, com agenda estimada, caixa e cobertura. Persistência central da expectativa inicial pendente. |
| 2 | Funil de Cobrança | Universo de obrigações e situação financeira. | Posição atual documental sinaliza parcelas sem possibilidade de pagamento. Contratos, USD, filtros de situação de cobrança e cobertura pendentes. |
| 3 | Inadimplência por Faixa de Atraso | Universo de obrigações vencidas, situação contratual somente como segmento válido. | Faixas documentais, bloqueio de pagamento e saldo vencido conciliado da posição atual. |
| 4 | Evolução da Inadimplência | Base efetiva na data, preservar denominador contratual da taxa. | Cálculo por posição reconciliada testado. Série depende de posições efetivas históricas. |
| 5 | Repasses Excelsior | Componente e elegibilidade protegidos. | Período externo no Financeiro. |
| 6 | Composição do Prêmio | Ativas no contratado atual, perspectivas emitida e recebida têm elegibilidade própria. | Parcial, posição atual com filtro |
| 7 | LTV | Histórico completo do cliente elegível. | Realizado por cliente e corte testado. Competência, fonte monetária e vínculo de cliente precisam de cobertura produtiva. |
| 8 | CAC | Aquisição no período e clientes distintos. | Em investigação |
| 9 | Evolução da Carteira Ativa | Base e transições efetivas em cada fechamento. | Em investigação |
| 10 | Situação das Apólices | Três situações no padrão da posição atual, qualquer combinação disponível. | Filtro e restauração na Carteira. |
| 11 | Retenção, Cancelamentos e Churn | Preservar populações, causas definitivas e eventos históricos. | Transições verificadas em fixtures. Identidade estável e trilha efetiva pendentes. |
| 12 | Distribuição Etária | Ativas no perfil atual. | Parcial, visão por apólice. Identidade entre contratos em validação. |
| 13 | Distribuição de Profissões | Ativas no perfil atual, deduplicar após elegibilidade. | Parcial, cobertura auditada |
| 14 | Inteligência Geográfica | Ativas na exposição atual, privacidade em todos os níveis e combinações. | Parcial, cobertura territorial auditada |
| 15 | Relações de Beneficiários | Ativas na carteira atual, denominador próprio por perspectiva. | Beneficiários e apólices por parentesco integrados. Capital por parentesco aguarda metodologia. [Sprint 3](sprint-03.md) |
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
| DP-03 | Churn efetivo por cancelamento ou por suspensão após inadimplência. Risco de cliente ativo distingue atraso e pré-suspensão. | [Sprint 5](sprint-05.md), regras RN-05, RN-10, RN-11 e RN-12 |
| DP-04 | Recuperação e coorte original | Sprint 5, testes históricos |
| DP-05 | Obrigações elegíveis no fechamento, recuperação elegível, valor anual no mês de renovação e expectativa inicial imutável. | [Sprint 2](sprint-02.md), RN-01 a RN-11 e RN-13 |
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

## Regras complementares

As [13 regras operacionais](regras-operacionais.md) mantêm 22 decisões, 20 módulos e as Sprints 0 a 9. RN-03 distingue cadeias comprovadas. RN-08 preserva valor e competência original quando o pagamento é comprovado, mesmo com nova baixa na sucessora. Os testes cobrem cadeias independentes, transferência comprovada, competência ausente, identidade ambígua, efeitos na previsão e LTV. Os cálculos de domínio usam fixtures e o relatório multidocumento usa agregados somente leitura.
