# Retenção, churn e coortes — DP-03 e DP-04

A unidade é o cliente com identidade estável e histórico efetivo de suas apólices. O cliente permanece no relacionamento enquanto ao menos uma apólice ativa o mantém. O fechamento diário aplica as transições efetivas do dia antes de contar entrada ou saída do relacionamento.

- **Churn por cancelamento.** Perda definitiva causada pelo encerramento da última apólice por outros motivos.
- **Churn por inadimplência.** Perda definitiva causada pela suspensão da última apólice. O estado contratual conserva o nome Suspensa.
- **Clientes em risco.** Clientes que continuam com relacionamento ativo. Separar atraso ainda recuperável de pré-suspensão, em que já não se pode pagar ou renovar.
- **Recuperação.** Nova apólice aceita após perda do vínculo. Preservar a coorte da primeira contratação e os eventos anteriores de churn. CAC exclui o retorno da população de aquisição inédita.

Somar as duas causas de perda definitiva no churn efetivo, com um único evento de saída por cliente e data. Se a última saída reunir causas simultâneas comprovadas, manter uma única saída e registrar as duas evidências na categoria de atribuição mista. Se a fonte trouxer causas contraditórias para a mesma apólice e data, sinalizar a atribuição indeterminada. Esse agrupamento metodológico não muda os estados do Cockpit.

Uma apólice suspensa fica terminal naquela identidade. Evolução da Carteira Ativa conta a saída efetiva do contrato e distingue nova apólice de recuperação de relacionamento. Para LTV realizado, pagamentos confirmados antes do encerramento continuam no histórico. A atribuição de receitas para LTV econômico e custos para CAC segue condicionada às fontes adequadas.

A máquina de transições foi verificada em fixtures de datas efetivas e identidades. As séries reais precisam de identidade entre contratos, histórico completo e uma data de referência confiável. [Identidades](identidade-obrigacoes.md)
