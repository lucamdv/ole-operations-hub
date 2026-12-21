# Rastreabilidade do Analytics 2.0

## Módulos e DP-22

| # | Módulo | Contrato DP-22 | Estado | Evidência ou dependência |
| --- | --- | --- | --- | --- |
| 1 | Previsão de Recebimentos | Elegibilidade no fechamento, obrigações e risco próprios. | Implementado parcialmente | Expectativa integral, projeção da população congelada, realizados classificados, saldo e curva acumulada. Captura e isolamento testados em banco descartável. Homologação autenticada pendente. |
| 2 | Funil de Cobrança | Universo de obrigações e situação financeira. | Implementado parcialmente | Etapas, bases e valores reconciliados com tabela e Excel do recorte. Cobertura exige atribuição comprovada. |
| 3 | Inadimplência por Faixa de Atraso | Universo de obrigações vencidas, situação contratual somente como segmento válido. | Implementado parcialmente | Faixas, saldo recuperável, tabela e Excel. Segmentações adicionais exigem vínculo verificável de cobertura. |
| 4 | Evolução da Inadimplência | Base efetiva na data, preservar denominador contratual da taxa. | Implementado parcialmente | Captura de posições em homologação e série com cobertura explícita. Sem retroatividade. Sessões reais do Preview pendentes. |
| 5 | Repasses Excelsior | Componente e elegibilidade protegidos. | Implementado | Gráfico protegido e período externo no Financeiro. Guardas de igualdade com o baseline. |
| 6 | Composição do Prêmio | Ativas no contratado atual, perspectivas emitida e recebida têm elegibilidade própria. | Implementado parcialmente | Contratado por cobertura e situação. Perspectivas de emissão e recebimento por cobertura pendentes. |
| 7 | LTV | Prêmio bruto acumulado efetivamente pago pelo segurado em USD. | Implementado com cobertura explícita | Atribuição pelo CPF corroborado e conciliação por cadeia. Faixas, série datada, comparação de competências e exploração agregada. |
| 9 | Evolução da Carteira Ativa | Base e transições efetivas em cada fechamento. | Implementado parcialmente | Captura prospectiva imutável em homologação e série por posição registrada. Não há série anterior comprovada. |
| 10 | Situação das Apólices | Três situações no padrão da posição atual, qualquer combinação disponível. | Implementado | Filtro com três situações por padrão e cobertura. Tabela e Excel usam o recorte visível. |
| 11 | Retenção, Cancelamentos e Churn | Preservar populações, causas definitivas e eventos históricos. | Implementado parcialmente | Risco atual por segurado com CPF válido. Transições verificadas em fixtures. O cálculo longitudinal exige eventos efetivos. |
| 12 | Distribuição Etária | Ativas no perfil atual. | Implementado | Histograma por segurado distinto, após filtro, com qualidade de identidade e idade. |
| 13 | Distribuição de Profissões | Ativas na posição atual, deduplicar após elegibilidade. | Implementado | Ranking por segurado, CBO, busca, tabela e Excel no recorte. Ocupações divergentes ficam em revisão. |
| 14 | Inteligência Geográfica | Ativas na exposição atual, com privacidade em todos os níveis. | Implementado parcialmente | Brasil, Estado e Cidade, coroplético e modo de intensidade por agregados publicáveis sobre a malha do IBGE. A fonte intramunicipal segura segue como dependência separada. |
| 15 | Relações de Beneficiários | Ativas na carteira atual, denominador próprio por perspectiva. | Implementado parcialmente | Três perspectivas, Excel e capital básico/acidental separado. Coberturas com divergência posterior ficam em revisão. Vigência da alocação ainda exige confirmação. |
| 16 | Cohorts | Primeiro pagamento efetivo e permanência no histórico. | Implementado parcialmente | Aquisições observadas e matriz M0–M11. Distingue futuro, ausência de evidência e zero comprovado. Permanência e recuperação reais exigem histórico efetivo. |
| 17 | Volume de Emissões | Eventos elegíveis no período. | Implementado com recuperação preparada | Leitura de emissão original em Fortaleza, agrupamentos e detalhamento. A aplicação em produção segue sujeita à aprovação. |
| 18 | Reincidência de Erros | Governança e universo de ocorrências. | Implementado | Reincidência com histórico anterior, exceções vigentes, tipos, categorias, agregados e indicação de cobertura. Homologação autenticada pendente. |
| 19 | Taxa de Inconsistências | Denominador de unidades efetivamente auditadas. | Implementado | Denominador auditado conferido na origem, filtros, taxa ponderada, cobertura e tabela. Homologação autenticada pendente. |
| 20 | Correções por Apólice | Histórico, situação como segmento apenas com referência confiável. | Implementado parcialmente | Histograma por período, situação atual e faixa, com dados do gráfico em tabela. Situação histórica e motivo estruturado dependem de fonte. |
| 21 | [Tempo médio para pagamento](tempo-medio-pagamento.md) | Dias por quitação conciliada, com emissão da contratação ou da obrigação de origem. | Implementado com cobertura explícita | RN-03 e RN-08, três perspectivas, periodicidade, competência, detalhamento agregado, comparação e exportação. Aquisição produtiva depende de evidência de emissão original. |

## Decisões de produto

| ID | Decisão vinculante | Evidência ou etapa |
| --- | --- | --- |
| DP-01 | LTV exclusivamente em prêmio bruto acumulado efetivamente pago em USD pelo segurado. | [Contratos](contratos.md). |
| DP-02 | Revogada. CAC saiu do escopo. | Ausente do catálogo ativo. |
| DP-03 | Churn efetivo por cancelamento ou por suspensão após inadimplência. Risco de cliente ativo distingue atraso e pré-suspensão. | [Sprint 5](sprint-05.md), RN-05, RN-10, RN-11 e RN-12. Fonte temporal pendente. |
| DP-04 | Recuperação e coorte original | Recuperação preserva a coorte da primeira quitação. Série de permanência depende de trilha efetiva. |
| DP-05 | Obrigações elegíveis no fechamento, recuperação elegível, valor anual no mês de renovação e expectativa inicial imutável. | [Metodologia atual](metodologia-previsao.md). População congelada comparável e migração ensaiada localmente. |
| DP-06 | Sete perspectivas geográficas, capital como padrão | [Mapa IBGE](metodologia-geografia.md). Heatmap municipal usa agregados publicáveis. Áreas intramunicipais dependem de fonte segura. |
| DP-07 | USD | Auditoria de moeda e contratos por módulo |
| DP-08 | Três perspectivas de beneficiários | [Beneficiários](metodologia-beneficiarios.md). Rateio e cobertura separados, endosso divergente segregado. |
| DP-09 | Sem conversão e seletor de moeda | Contratos USD |
| DP-10 | Personalização e restauração | [Sprint 7](sprints-06-a-09.md). Ordem, visibilidade e restauração por usuário no navegador. |
| DP-11 | Comparação temporal, por segmento e lado a lado | Comparações nomeadas preservadas. Réplicas independentes para período ou situação quando disponíveis. |
| DP-12 | Drill-down e exportação autorizados | Agregados do recorte nos painéis com tabela registrada. Detalhes individuais exigem contrato e autorização próprios. |
| DP-13 | Expansão e apresentação individual | Expansão do painel e tela cheia por recurso disponível no navegador. |
| DP-14 | PNG, SVG, Excel e PDF | PNG, SVG, Excel para tabelas de agregados e PDF para painéis e seleção. |
| DP-15 | Insights determinísticos | [Sprint 8](sprints-06-a-09.md). Avisos determinísticos de posição, conciliação e cobertura. |
| DP-16 | Preservar metas existentes | Metas atuais preservadas. Nenhum benchmark adicional. |
| DP-17 | Últimos filtros, sem novos perfis nomeados | Preferências locais por usuário. Comparações nomeadas preexistentes preservadas. |
| DP-18 | Apresentação com seleção | Seleção e navegação por gráficos no modo apresentação. |
| DP-19 | Qualidade e última atualização | Data de consulta, data de referência, cobertura e resultados parciais separados. |
| DP-20 | Revalidação em acesso, sincronização e sob solicitação | Revalidação no acesso, após sincronização existente e sob solicitação. |
| DP-21 | Permissões granulares | [Matriz vigente](permissoes.md). Ensaio com sessões de Preview ainda necessário. |
| DP-22 | Escopo por módulo. Ativas por padrão, exceto Situação das Apólices. | Painéis e exportações usam o recorte efetivo. Idade e profissão deduplicam por CPF após filtrar apólices. Histórico e Preview hospedado têm gates próprios. |

## Regras complementares

As [13 regras operacionais](regras-operacionais.md) seguem vigentes nas Sprints 0 a 9. São 20 módulos ativos, incluindo Repasses Excelsior. A numeração conserva a DP-02 revogada para rastreabilidade. RN-03 distingue cadeias comprovadas. RN-08 preserva valor e competência original quando o pagamento é comprovado, mesmo com nova baixa na sucessora. Os testes cobrem cadeias independentes, transferência comprovada, competência ausente, identidade ambígua, efeitos na previsão, LTV e TMP. Os cálculos de domínio usam fixtures e o relatório multidocumento usa agregados somente leitura.

[Auditoria individual e transversal](auditoria-modulos.md) · [Runbook de publicação](runbook-publicacao.md)
