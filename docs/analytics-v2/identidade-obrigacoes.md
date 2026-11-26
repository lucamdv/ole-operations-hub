# Identidade das obrigações e dos segurados

## Cobrança

O leitor atual consolida duplicatas no mesmo documento pela apólice normalizada, o sequencial de endosso e o número ou ID da parcela. A auditoria de produção, somente leitura, encontrou cobertura integral e ausência de colisões na chave **apólice + sequencial + número da parcela**. O ID de parcela da seguradora estava ausente.

Apólice, número de parcela e vencimento coincidem entre alguns documentos. Nesses grupos há mais de um documento com emissão não cancelada, mais de um documento com data de quitação ou valores divergentes. O sequencial faz parte da identidade documental. A equivalência da obrigação econômica após reemissão ou substituição exige vínculo comprovado entre documentos e reconciliação das quitações e reversões. O timestamp mais recente resolve certas duplicatas documentais, mas não comprova equivalência entre endossos.

A Sprint 2 pode usar a chave observada para métricas de **parcelas por documento**, com unidade declarada. A previsão que consolida obrigações através de documentos depende da reconciliação adicional. Excluir um caso ambíguo exige contabilizar a cobertura perdida. Os totais produtivos permanecem no relatório privado. A auditoria preservou todas as regras de conciliação e Repasses.

## Segurados

O `id_pessoa_origem` está preenchido nas apólices observadas e concorda com os endossos da mesma apólice, sem divergência de nascimento entre os pares comparáveis. O recorte não tem reutilização desse identificador entre apólices. A evidência sustenta estabilidade **dentro da apólice**. Para confirmar estabilidade entre contratos, falta o contrato do fornecedor ou evidência da mesma pessoa em mais de uma apólice.

A apresentação continua rotulada como **Apólices por faixa etária**. A implementação definitiva deve aplicar a elegibilidade às apólices antes de deduplicar pela identidade estável validada e tratar explicitamente ausência ou conflito. O UUID temporário do tradutor fica fora do cálculo.
