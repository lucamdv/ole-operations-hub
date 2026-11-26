# Identidade das obrigações e dos segurados

## Cobrança

O leitor atual consolida duplicatas no mesmo documento pela apólice normalizada, o sequencial de endosso e o número ou ID da parcela. A auditoria de produção, somente leitura, encontrou cobertura integral e ausência de colisões na chave **apólice + sequencial + número da parcela**. O ID de parcela da seguradora estava ausente.

1. **Documento.** Uma linha física identificada por apólice, documento e sequência local de parcela. Faturas de competências diferentes podem reiniciar em parcela 1.
2. **Obrigação financeira.** Cadeia de parcelas cujos elos de correção tenham sido comprovados. A sucessora válida fornece valor e vencimento em aberto. Um endosso C com alvo explícito confirma o cancelamento daquele documento. A identidade da sucessora precisa de evidência própria. Duas cadeias comprovadas permanecem distintas mesmo se parcela, vencimento e valor coincidirem na apólice.
3. **Pagamento.** Uma quitação efetiva associada à obrigação. A quitação transferida pode aparecer com outra data documental e permanece uma entrada única quando a identidade do pagamento é comprovada. O valor original permanece. A data original comprovada determina a competência. A falta dessa data deixa a quitação sem alocação. Conflitos de valor, reversões e falta de prova do pagamento permanecem em revisão.

A combinação de apólice, parcela, vencimento e valor detecta sobreposição. Valor, vencimento, IDs coincidentes e proximidade das datas são sinais de investigação. No recorte, o ID de origem se repete inclusive entre documentos vigentes com vencimentos diferentes. O auxiliar se repete entre apólices. A coluna `valor_total` tem origens aceitas pelo adaptador que abrangem valor pago e emitido. Os cálculos realizados exigem a origem monetária e a moeda comprovadas.

O reconciliador recebe elos comprovados, mantém o histórico documental e separa inconsistências por motivo. Agregados retornam detalhe conciliado, cobertura e status. A Sprint 2 usa parcelas por documento e sinaliza registros sem possibilidade de pagamento pela situação contratual e financeira atual. A consolidação econômica depende de prova dos elos e do caixa. [Auditoria](grupos-multidocumento.md) · [Regras RN-01 a RN-13](regras-operacionais.md)

## Segurados

O `id_pessoa_origem` está preenchido nas apólices observadas e concorda com os endossos da mesma apólice, sem divergência de nascimento entre os pares comparáveis. O recorte não tem reutilização desse identificador entre apólices. A evidência sustenta estabilidade **dentro da apólice**. Para confirmar estabilidade entre contratos, falta o contrato do fornecedor ou evidência da mesma pessoa em mais de uma apólice.

A apresentação continua rotulada como **Apólices por faixa etária**. A implementação definitiva deve aplicar a elegibilidade às apólices antes de deduplicar pela identidade estável validada e tratar explicitamente ausência ou conflito. O UUID temporário do tradutor fica fora do cálculo.
