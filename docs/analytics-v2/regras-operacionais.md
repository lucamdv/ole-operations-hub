# Regras operacionais Olé–Excelsior

Estas 13 regras aprovadas complementam as 22 decisões de produto. DP-03 e DP-05 passam a seguir as definições abaixo e seus contratos de métrica.

| Regra | Definição vinculante | Controle |
| --- | --- | --- |
| RN-01 | Duas quitações compatíveis na mesma cadeia comprovada representam uma entrada de caixa. Aberta seguida de aberta conserva uma obrigação vigente. Aberta seguida de quitada registra pagamento na sucessora. Quitada seguida de aberta exige revisão. | Confirmar elo e valor. A cadeia com estados compatíveis basta para reconhecer transferência. |
| RN-02 | A numeração reinicia em 1 a cada documento. Competências distintas podem usar a mesma parcela. | Identidade documental inclui o documento. |
| RN-03 | A cadeia documental comprovada determina a identidade econômica. Obrigações distintas podem compartilhar apólice, número de parcela, vencimento e valor. | Interpretar a descrição do A, o alvo, o motivo e o tipo de cancelamento do C. Sequência e vigência são evidências auxiliares. G31 conserva as duas cadeias. |
| RN-04 | Cancelamento contratual encerra a renovação e preserva o caixa histórico. A operação não faz reembolso parcial e não registrou caso aplicável de reembolso total. Transferência não gera fluxo adicional. | Investigar qualquer evidência explícita de estorno ou reversão. |
| RN-05 | A suspensão é definitiva naquela apólice. Cessa a projeção de renovações e mensalidades. | Recusar reativação do mesmo contrato. |
| RN-06 | O valor integral da renovação anual entra somente no mês elegível da próxima renovação. | Projetar o próximo período pela continuidade da cobertura faturada, com ajustes proporcionais e datas civis. A vigência global por si só não determina essa agenda. |
| RN-07 | A correção de uma parcela quitada preserva o valor pago. | Divergência na própria parcela quitada bloqueia a consolidação da cadeia. |
| RN-08 | A transferência pode registrar uma nova data de quitação na sucessora. Com cadeia e pagamento comprovados, contabilizar uma vez pelo valor original e preservar a competência original comprovada. | Registrar a sucessora como documento vigente. Pagamento com valor comprovado e competência desconhecida pode integrar o acumulado integral. Usar `endosso_A.data_emissao` nas comparações de emissão e o fuso de Fortaleza. |
| RN-09 | Uma correção de parcela em aberto pode mudar valor, vencimento e sua referência local. O elo comprovado determina a sucessora válida. | Atualizar o saldo, atraso e previsão atualizada. Manter a expectativa inicial congelada. |
| RN-10 | Parcelas em aberto de apólices suspensas permanecem no histórico e já não podem ser pagas. | Preservar a fonte e excluir de previsão, recuperação e saldo recuperável. |
| RN-11 | **Adimplente** é regular. **Atrasada** ainda tem prazo para pagar. **Inadimplente** está em pré-suspensão, sem pagamento ou renovação. **Suspensa** terminou por inadimplência. **Cancelada** terminou por outro motivo. | Reutilizar as situações, critérios e limites do Cockpit. Uma apólice formalmente ativa pode estar sem possibilidade de pagamento. |
| RN-12 | Nova apólice após perda do vínculo é recuperação, sujeita à aceitação de risco. Preserva coorte e churn e fica fora das novas aquisições. | Preservar a identidade da apólice anterior e do cliente. O prazo mínimo ainda está indefinido. |
| RN-13 | Na posição de fechamento, adimplentes elegíveis entram como regulares e atrasadas elegíveis como risco. Inadimplentes, suspensas e canceladas saem. | Separar agenda de emissão e vencimento, pagamento realizado, recuperações e histórico não recuperável. Manter a expectativa inicial congelada. |

Repasses Excelsior tem fontes, critérios, competência, cálculo, interface e comportamento protegidos. A auditoria de possíveis colisões no escopo do Repasse é mantida separadamente.
### Situação contratual, financeira e documental

O classificador da apólice consolida os endossos e as cobranças em uma posição comum à carteira, ao detalhe, à Operação e ao Analytics. A anulação do tipo C com motivo contratual explícito de resilição pode encerrar a apólice mesmo quando o alvo é uma fatura e outras faturas históricas permanecem quitadas. Substituições e anulações sem motivo contratual têm escopo documental. A reativação exige um evento explícito posterior válido. O card da cobrança preserva o estado financeiro e a situação da emissão individual. Séries históricas de vínculo exigem a posição válida da data de referência.
