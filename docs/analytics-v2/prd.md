# Analytics 2.0 do Cockpit Olé

O Analytics serve à leitura executiva e à investigação financeira, operacional e contratual. A Visão Geral reúne os KPIs autorizados. Financeiro, Carteira e Operacional exibem seus módulos, com filtros contextuais e comparações na mesma interface do Cockpit.

O catálogo reúne **20 módulos ativos**, sendo oito financeiros, oito de carteira e quatro operacionais. O [Tempo médio para pagamento](tempo-medio-pagamento.md) fica junto ao Funil de Cobrança e oferece as perspectivas Geral, Aquisição e Recorrência. Repasses Excelsior integra o Financeiro e permanece protegido. A DP-02 foi revogada e CAC saiu do escopo. A DP-01 define LTV como prêmio bruto acumulado efetivamente pago em USD pelo segurado, considerando suas apólices e as transferências já reconciliadas.

No módulo de retenção por cobertura paga, a unidade é a contratação. A primeira cobertura quitada da apólice determina a entrada na coorte. Para os indicadores por segurado, a aquisição é o primeiro pagamento efetivo comprovado do segurado. A data de emissão original é um evento documental independente. O CPF normalizado e válido identifica o segurado no backend, após a elegibilidade das apólices. A interface, as exportações e os logs analíticos recebem apenas os agregados autorizados. CPF ausente ou inválido gera lacuna de cobertura.

O mapa inclui heatmap agregado por município, além dos recortes Brasil, Estado e Município. A perspectiva intramunicipal depende de uma fonte agregada segura. Os limites de supressão e o sigilo de endereço de segurado se aplicam também a filtros e comparações.

## DP-22 — Situação contratual

Composição, perfil, exposição e completude da carteira atual usam apólices ativas por padrão. **Situação das Apólices** começa com Ativas, Suspensas e Canceladas, pois descreve a carteira atual inteira. Cada módulo aplicável aceita qualquer combinação. A última seleção pertence ao usuário e ao módulo. A restauração usa o padrão do catálogo. A seleção explicitamente vazia continua vazia ao reabrir.

Os filtros contextuais mostram as dimensões aplicáveis ao módulo. As janelas de eventos aceitam período próprio ou herdam o período geral, conforme a competência indicada. Em telas pequenas, o conteúdo abre em painel inferior com margem, fechamento acessível e foco restaurado. Em desktop, abre junto ao controle.

A situação é contratual. Inadimplência financeira por si só mantém a apólice ativa. A elegibilidade é aplicada às apólices antes de consolidar segurados, beneficiários ou clientes distintos. Os mesmos critérios precisam acompanhar gráficos, KPIs, numeradores e denominadores, mapas, insights, drill-down, comparações, exportações, relatórios e apresentação.

Em uma análise histórica, a situação é a que vigorava na data de referência. A posição atual da apólice só pode ser usada com o rótulo de posição atual. Se eventos ou snapshots confiáveis faltarem, a perspectiva histórica fica indisponível. Retenção, churn, cohorts, cancelamentos, LTV, emissões, auditorias, recebimentos e obrigações seguem seus próprios contratos.

## Aceite

- Testar as oito combinações, incluindo nenhuma, com a situação padrão e a restauração. Conferir persistência por usuário, independência entre módulos e comparações nomeadas existentes.
- Reconciliar escopo, detalhamento, numerador e denominador. Distinguir ausência de base, zero de preenchimento e seleção vazia. Testar apólice ativa inadimplente, pessoa com várias apólices e cancelamento posterior à posição histórica.
- Conferir escopo e data visíveis em desktop e mobile, inclusive por teclado. Exportações, relatórios e apresentação devem levar o escopo efetivo.
- Preservar Repasses Excelsior em fontes, elegibilidade, regras, apresentação e resultados. O filtro DP-22 fica fora desse gráfico.
- Validar os 30 cenários de caracterização e as regressões de RN-03 e RN-08. Separar cadeias distintas mesmo com dados documentais coincidentes. Preservar o valor e a competência original comprovada na transferência, sinalizar elos e competência indeterminados e reconciliar agregados e detalhes com cobertura explícita.
- Validar a data de fechamento, preservar a expectativa inicial e separar perda de elegibilidade, saldo recuperável, histórico e realizado.
- Diferenciar início de cobertura, emissão estimada, vencimento estimado, vencimento registrado e quitação. Exercitar mês curto, vigência proporcional, virada de ano, ano bissexto e renovação anual integral.
- Conferir as duas perspectivas observáveis de beneficiários. A primeira deduplica a identidade dentro de cada apólice, e a segunda separa quantidade e participação sobre a carteira elegível. A perspectiva monetária exige Condições Gerais e Nota Técnica.
- Nos indicadores por CPF, encerrar o vínculo somente após a última apólice ativa. Separar as causas definitivas de churn e preservar coorte e histórico quando o cliente contratar outra apólice.

## Decisões revisadas

- **DP-03.** Churn efetivo reúne perdas definitivas por cancelamento e por inadimplência após suspensão. Clientes ativos em atraso ou pré-suspensão compõem risco por cliente distinto. O relacionamento subsiste enquanto o cliente mantiver apólice ativa. [Retenção e coortes](metodologia-retencao.md)
- **DP-05.** Previsão por obrigação reconciliada e elegibilidade comprovada no fechamento. Adimplentes elegíveis entram como regulares e atrasadas elegíveis entram como risco. Inadimplentes, suspensas e canceladas ficam fora. Pagamentos anuais entram integralmente na próxima renovação elegível. A expectativa inicial fica congelada. [Previsão](metodologia-previsao.md)

[Rastreabilidade](rastreabilidade.md) · [Contratos de aplicação](contratos.md) · [Regras operacionais](regras-operacionais.md) · [Auditoria da Sprint 0](sprint-00.md) · [Fundação da Sprint 1](sprint-01.md)

A captura prospectiva de carteira e a extensão da captura de previsão permanecem restritas a homologação e seguem o [protocolo de homologação](homologacao.md). O detalhamento de agregados usa os mesmos recortes dos painéis. A aceitação em ambiente hospedado exige verificar as três sessões existentes, o destino efetivo e as guardas de isolamento.
