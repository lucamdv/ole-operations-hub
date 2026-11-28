# Retenção, churn e coortes — DP-03 e DP-04

A unidade é o segurado identificado por CPF normalizado e válido no backend. O relacionamento subsiste enquanto houver ao menos uma apólice ativa. A aquisição é o primeiro pagamento efetivo comprovado. O fechamento aplica transições efetivas do dia para medir a saída do vínculo.

- **Churn por cancelamento.** Perda definitiva causada pelo encerramento da última apólice por outros motivos.
- **Churn por inadimplência.** Perda definitiva causada pela suspensão da última apólice. O estado contratual conserva o nome Suspensa.
- **Clientes em risco.** Clientes que continuam com relacionamento ativo. Separar atraso ainda recuperável de pré-suspensão, em que já não se pode pagar ou renovar.
- **Recuperação.** Nova apólice aceita após perda do vínculo. Preservar a coorte do primeiro pagamento e os eventos anteriores de churn.

Somar as duas causas de perda definitiva no churn efetivo, com um único evento de saída por cliente e data. Se a última saída reunir causas simultâneas comprovadas, manter uma única saída e registrar as duas evidências na categoria de atribuição mista. Se a fonte trouxer causas contraditórias para a mesma apólice e data, sinalizar a atribuição indeterminada. Esse agrupamento metodológico não muda os estados do Cockpit.

Uma apólice suspensa fica terminal naquela identidade. A evolução conta a saída efetiva do contrato e distingue nova apólice de recuperação de relacionamento. LTV é exclusivamente o prêmio bruto acumulado efetivamente pago em USD, inclusive quitações confirmadas antes do encerramento.

A máquina de transições foi verificada com datas efetivas e identidades sintéticas. O painel atual mostra risco do vínculo e as primeiras quitações no histórico disponível. Taxas históricas e permanência ainda exigem trilha completa e datas de referência confiáveis. [Identidades](identidade-obrigacoes.md)
