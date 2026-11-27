# Rastreabilidade do Analytics 2.0

## Módulos e DP-22

| # | Módulo | Contrato DP-22 | Estado | Evidência ou dependência |
| --- | --- | --- | --- | --- |
| 1 | Previsão de Recebimentos | Elegibilidade no fechamento, obrigações e risco próprios. | Implementado parcialmente | Agenda, caixa, comparação mensal e captura prospectiva preparada para homologação. Curvas e vínculo da previsão com as quitações individuais pendentes. |
| 2 | Funil de Cobrança | Universo de obrigações e situação financeira. | Implementado parcialmente | Obrigações, contratos e USD por etapa com filtro de vencimento e exibição. Recorte por cobertura depende de atribuição comprovada. |
| 3 | Inadimplência por Faixa de Atraso | Universo de obrigações vencidas, situação contratual somente como segmento válido. | Implementado parcialmente | Faixas por obrigação, contrato e USD e saldo recuperável independente. Histórico e cobertura pendentes. |
| 4 | Evolução da Inadimplência | Base efetiva na data, preservar denominador contratual da taxa. | Bloqueado por dependência identificada | Derivação por posição testada. Série exige estados efetivos de obrigações e contratos em cada data. |
| 5 | Repasses Excelsior | Componente e elegibilidade protegidos. | Implementado | Gráfico protegido e período externo no Financeiro. Guardas de igualdade com o baseline. |
| 6 | Composição do Prêmio | Ativas no contratado atual, perspectivas emitida e recebida têm elegibilidade própria. | Implementado parcialmente | Contratado por cobertura e situação. Perspectivas de emissão e recebimento por cobertura pendentes. |
| 7 | LTV | Histórico completo do cliente elegível. | Implementado parcialmente | Domínio realizado com e sem corte testado. Apresentação exige identidade estável e cobertura produtiva. |
| 8 | CAC | Aquisição no período e clientes distintos. | Bloqueado por dependência identificada | Requer fonte de custo atribuível e identidade do cliente. |
| 9 | Evolução da Carteira Ativa | Base e transições efetivas em cada fechamento. | Bloqueado por dependência identificada | Fonte atual carece de posições ou eventos efetivos auditados. Datas de ingestão e estado atual não sustentam a série. |
| 10 | Situação das Apólices | Três situações no padrão da posição atual, qualquer combinação disponível. | Implementado | Distribuição e filtro com restauração das três situações e recorte por cobertura. |
| 11 | Retenção, Cancelamentos e Churn | Preservar populações, causas definitivas e eventos históricos. | Implementado parcialmente | Transições verificadas em fixtures. Identidade estável e trilha efetiva pendentes. |
| 12 | Distribuição Etária | Ativas no perfil atual. | Implementado parcialmente | Histograma e filtros com unidade de apólice. Identidade entre contratos pendente. |
| 13 | Distribuição de Profissões | Ativas no perfil atual, deduplicar após elegibilidade. | Implementado parcialmente | Ranking com CBO, busca, cobertura, mês de início de vigência e categoria sem classificação. Unidade de segurado dependente de identidade. |
| 14 | Inteligência Geográfica | Ativas na exposição atual, privacidade em todos os níveis e combinações. | Implementado parcialmente | Brasil, Estado e Cidade com malhas IBGE e supressão. Heatmap intramunicipal e perspectivas dependentes de fonte segura permanecem pendentes. |
| 15 | Relações de Beneficiários | Ativas na carteira atual, denominador próprio por perspectiva. | Implementado parcialmente | Dois rankings e capital comprovado na proposta, separado por cobertura de morte. Endossos efetivos pendentes. [Sprint 3](sprint-03.md) |
| 16 | Cohorts | Aquisição e permanência efetiva no histórico. | Implementado parcialmente | Regras de preservação de coorte em fixtures. Dados reais dependem de identidade e histórico de relacionamento. |
| 17 | Volume de Emissões | Eventos elegíveis no período. | Implementado parcialmente | Volume e tipos de emissão atuais. Demais detalhamentos do contrato em aberto. |
| 18 | Reincidência de Erros | Governança e universo de ocorrências. | Implementado parcialmente | Visão operacional existente do mês. Expansão por filtros e detalhamento em aberto. |
| 19 | Taxa de Inconsistências | Denominador de unidades efetivamente auditadas. | Não iniciado | Fechamento do denominador e integração com as perspectivas operacionais restantes. |
| 20 | Correções por Apólice | Histórico, situação como segmento apenas com referência confiável. | Implementado parcialmente | Histograma de correções por período. Segmentações históricas dependem de estado efetivo. |

## Decisões de produto

| ID | Decisão vinculante | Evidência ou etapa |
| --- | --- | --- |
| DP-01 | LTV em três perspectivas | Sprint 5, fontes e atribuição |
| DP-02 | CAC contratual e efetivo | Sprint 5, fontes e atribuição |
| DP-03 | Churn efetivo por cancelamento ou por suspensão após inadimplência. Risco de cliente ativo distingue atraso e pré-suspensão. | [Sprint 5](sprint-05.md), regras RN-05, RN-10, RN-11 e RN-12 |
| DP-04 | Recuperação e coorte original | Sprint 5, testes históricos |
| DP-05 | Obrigações elegíveis no fechamento, recuperação elegível, valor anual no mês de renovação e expectativa inicial imutável. | [Sprint 2](sprint-02.md), RN-01 a RN-11 e RN-13 |
| DP-06 | Sete perspectivas geográficas, capital como padrão | [Sprint 4](sprint-04.md), cobertura e privacidade |
| DP-07 | USD | Auditoria de moeda e contratos por módulo |
| DP-08 | Três perspectivas de beneficiários | [Sprint 3](sprint-03.md), identidade, participação e capital por cobertura |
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
| DP-22 | Escopo por módulo. Ativas por padrão, exceto Situação das Apólices. | Filtros locais, comparação, Carteira e mapa por combinação segura. Histórico, identidade entre contratos, insights, drill-down e relatórios abrangentes pendentes. |

## Regras complementares

As [13 regras operacionais](regras-operacionais.md) mantêm 22 decisões, 20 módulos e as Sprints 0 a 9. RN-03 distingue cadeias comprovadas. RN-08 preserva valor e competência original quando o pagamento é comprovado, mesmo com nova baixa na sucessora. Os testes cobrem cadeias independentes, transferência comprovada, competência ausente, identidade ambígua, efeitos na previsão e LTV. Os cálculos de domínio usam fixtures e o relatório multidocumento usa agregados somente leitura.
