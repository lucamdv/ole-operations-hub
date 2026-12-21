# Retenção, churn e coortes — DP-03 e DP-04

A unidade é o segurado identificado por CPF normalizado e válido no backend. O relacionamento subsiste enquanto houver ao menos uma apólice ativa. A aquisição é o primeiro pagamento efetivo comprovado. O fechamento aplica transições efetivas do dia para medir a saída do vínculo.

- **Churn por cancelamento.** Perda definitiva causada pelo encerramento da última apólice por outros motivos.
- **Churn por inadimplência.** Perda definitiva causada pela suspensão da última apólice. O estado contratual conserva o nome Suspensa.
- **Clientes em risco.** Clientes que continuam com relacionamento ativo. Separar atraso ainda recuperável de pré-suspensão, em que já não se pode pagar ou renovar.
- **Recuperação.** Nova apólice aceita após perda do vínculo. Preservar a coorte do primeiro pagamento e os eventos anteriores de churn.

Somar as duas causas de perda definitiva no churn efetivo, com um único evento de saída por cliente e data. Se a última saída reunir causas simultâneas comprovadas, manter uma única saída e registrar as duas evidências na categoria de atribuição mista. Se a fonte trouxer causas contraditórias para a mesma apólice e data, sinalizar a atribuição indeterminada. Esse agrupamento metodológico não muda os estados do Cockpit.

Uma apólice suspensa fica terminal naquela identidade. A evolução conta a saída efetiva do contrato e distingue nova apólice de recuperação de relacionamento. LTV é exclusivamente o prêmio bruto acumulado efetivamente pago em USD, inclusive quitações confirmadas antes do encerramento.

A máquina de transições foi verificada com datas efetivas e identidades sintéticas. O painel de risco indica a data e o total de vínculos ativos no recorte atual. A matriz de coortes agrupa o primeiro pagamento conciliado por segurado. M0 registra a entrada. M1–M11 exibem a quantidade e a proporção de segurados da coorte com quitação observada em cada competência. Pagamentos de várias apólices do mesmo segurado contam uma vez por mês. O filtro de datas restringe os dias de entrada e aplica o mesmo denominador às células exibidas e exportadas. O mês atual é parcial, meses futuros ficam em branco e zero representa ausência de quitação observada na fonte conciliada. Permanência contratual, churn e recuperações exigem histórico efetivo do vínculo. [Identidades](identidade-obrigacoes.md)

O LTV acumulado agrega os pagamentos com atribuição verificada por segurado. Faixas agrupam esses totais sem expor identidades. A evolução mensal acumula exclusivamente os valores cuja competência está comprovada. Assim, a soma da série datada pode ser menor que o total efetivamente pago quando há baixa sem competência. O painel explicita essa lacuna e a planilha mantém as duas unidades separadas.
