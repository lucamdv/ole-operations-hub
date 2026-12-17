# Exceções e limitações financeiras

| Caso | Regra para indicadores | Regra para projeção |
| --- | --- | --- |
| G31 | Dois cancelamentos e duas substituições em cadeias distintas. O vencimento coincidente é um erro operacional conhecido. Preservar registros e obrigações. | Sem efeito como padrão geral da carteira. A confirmação específica do Product Owner fica fora do Git. |
| Vencimento anterior por erro operacional | Preservar os dados observados e a quitação que satisfizer a regra do indicador. | Excluir o registro anômalo da inferência do vencimento. |
| Vencimento anterior com investigação postergada | Manter obrigação e pagamento nas métricas válidas. A investigação segue postergada pela decisão operacional. | Excluir da inferência. |
| Vencimento anterior em ciclo proporcional | Preservar a data registrada e o período de cobertura. A antecedência é compatível com o ciclo proporcional. | Usar a continuidade observada sem generalizar esse deslocamento para outros ciclos. |

As três exceções de vencimento têm baixa após o início do respectivo período conforme confirmação do Product Owner. As comparações de emissão usam o campo `endosso_A.data_emissao`. Os identificadores e datas individuais ficam na evidência privada. A investigação sobre Repasses permanece separada. [Registro de Repasses](observacao-repasses.md)
