# Contratos de situação da carteira

| Métrica | Universo, unidade e referência |
| --- | --- |
| Situação das apólices | Uma apólice por situação contratual efetiva na posição atual. Inicia e restaura com as três situações. Total é a soma das selecionadas. |
| Distribuição etária inicial | Uma observação por apólice elegível com idade civil válida do segurado. Denominador de completude é o número de apólices elegíveis, inclusive sem idade válida. Uma visão futura por pessoas requer identidade estável e deduplica após o filtro. |
| Prêmio contratado por cobertura | Apólices da posição atual, filtradas antes de combinar coberturas. O período existente limita o mês de emissão e não reconstrói posições passadas. Somente valores comprovadamente USD podem compor a nova análise. |
| Funil de cobrança (parcela documental) | Emissões ativas deduplicadas por documento. Valor do eixo é a contagem de parcelas documentais. Quitada exige quitação total efetiva até a data de referência em Fortaleza. Aberta é classificada pelo vencimento e pela meta de inadimplência vigente. Período filtra o vencimento. |
| Inadimplência por faixa (parcela documental) | Subconjunto das parcelas abertas vencidas do Funil no mesmo período. Faixas exclusivas em dias após o vencimento. Soma igual a atrasadas mais inadimplentes. A situação contratual atual da apólice fica fora do conjunto de seleção. |
| Profissões | Aplicar situação às apólices e depois deduplicar segurados com chave estável. Completude por apólice e distribuição por segurado são contratos distintos. |
| Beneficiários | Aplicar situação antes da deduplicação. Contagem de beneficiários, apólices por parentesco e capital atribuído têm denominadores próprios. Capital exige limite USD e participação válida. |
| Geografia, capital e exposição | Usar situação contratual na data de referência. Agregar apenas apólices elegíveis com território validado. Usar dados seguros no nível Cidade e aplicar supressão inclusive nas combinações de situação e nas exportações. |
| Completude demográfica | Numerador por campo é a contagem de apólices elegíveis com preenchimento no caminho auditado. Denominador é a contagem total de apólices no escopo. Informar a regra de validade separadamente. Denominador zero resulta em ausência de base. |
| Realizado e LTV realizado | Uma quitação efetiva por cadeia. Compatibilidade de estados e valor nas sucessoras comprovadas sustenta transferência. A série mensal usa competência original comprovada. O acumulado sem corte pode incluir quitações comprovadas sem alocação mensal. LTV exige identidade de cliente. Cancelamento e suspensão preservam caixa histórico. |
| Previsão e saldo recuperável | Fotografia efetiva do fechamento. Pagamento e renovação elegíveis, regular ou em risco. Pré-suspensão, suspensão e cancelamento excluem a previsão. A renovação anual integral só entra no mês previsto. [Metodologia](metodologia-previsao.md) |
| Retenção, churn, cohorts e CAC | Cliente distinto. A perda definitiva da última apólice é churn. Atraso e pré-suspensão são riscos distintos. Nova apólice após saída preserva coorte e histórico e conta como recuperação. [Metodologia](metodologia-retencao.md) |
| Agenda esperada | Um próximo período por apólice elegível. Descrição de faturamento e limites de cobertura validados delimitam a continuidade. Emissão e vencimento estimados usam evidência da própria apólice. Valor exige confirmação do prêmio por ciclo em USD. O indicador independe da conciliação de pagamentos antigos. |

O filtro é independente por painel. As últimas seleções do dashboard e da comparação em elaboração ficam separadas por usuário. Comparações nomeadas preservam layout, período, zoom e situação por painel no salvamento existente. Comparações antigas sem uma seleção usam o padrão do painel. A API atual fornece as partições por situação para os painéis implementados. Selecionar combinações usa somente partições disjuntas da mesma posição. Repasses continua no pipeline original.

Para história, usar eventos com data efetiva ou snapshots auditados. Aplicar o filtro de data a sinais de endosso e estado de cobrança antes da derivação. A função atual de classificação recebe sinais sem data e, sozinha, não é suficiente para reconstruir história. KPIs, insights, detalhamento, exportação e apresentação só podem consumir resultados que compartilhem o mesmo escopo, unidade e referência.

Nos painéis documentais, registrar separadamente a quantidade de parcelas abertas sem possibilidade de pagamento pela situação atual da apólice. As demais permanecem sujeitas à confirmação documental e econômica. O período de vencimento recorta a posição atual e não reconstrói risco histórico. A regra financeira não muda o universo da DP-22.

Nos cálculos reconciliados, a unidade sai da cadeia confirmada. A sucessora válida da cadeia fornece o vencimento e o saldo comprovados. Pagamento indeterminado permanece em revisão e fica fora do saldo aberto e das séries de caixa. Cada saída informa sua própria cobertura.

O painel Financeiro usa o filtro de quitação somente na série confirmada. A janela mostra o mês da posição, os dois seguintes e o mês de uma renovação posterior estimada com evidência suficiente. Recuperações anteriores aparecem apenas no mês da posição dessa janela. O recorte e os avisos de cobertura integram a área exportável.
