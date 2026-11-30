# Reconciliação multidocumento

A [consulta somente leitura](auditoria-grupos-multidocumento.sql) usa a chave documental para juntar parcelas de cobrança aos JSONs armazenados. Compara a situação da emissão na cobrança com os alvos explícitos de endossos C. Apólice, parcela e vencimento formam um recorte de investigação. O valor é uma característica comparável. A consulta deve ser lida como diagnóstico de sobreposição, pois a cadeia validada é que distingue obrigações. A saída contém apenas ordinais e métricas de evidência.

| Classe | Resultado da investigação | Tratamento |
| --- | --- | --- |
| Divergência entre camada documental e cobrança | Em parte das colisões, a cobrança mantém ativo um documento alcançado por endosso C válido. | Explica a aparente coexistência na consulta da RN-03. A quitação ainda exige validação própria. |
| G31, duas obrigações documentadas | O Product Owner confirmou um par de cancelamento e substituição para a apólice original e outro para o primeiro endosso. A consulta confirmou os dois alvos C, a presença dos dois endossos A e os dois registros ativos quitados na cobrança. | Manter as duas obrigações. Para o caixa, validar a identidade, o valor efetivamente pago e a competência de cada pagamento. |
| Mesma parcela e vencimento, valores de cobrança diferentes | Há registros abertos e cancelados em alguns grupos. O recorte não mostrou valor divergente entre quitações do mesmo grupo. | Comparar apenas quitações da cadeia comprovada para RN-07. Valores de parcelas abertas permanecem evidência documental. |
| Datas civis de quitação divergentes | O recorte foi reproduzido usando `endosso_A.data_emissao` e `policy_billing.data_quitacao`. A referência de emissão difere de assinatura, registro de origem e ingestão. | A data original comprovada determina a competência. A cadeia comprovada e os estados compatíveis permitem reconhecer a transferência. A proximidade de baixa serve para pesquisa. |
| Histórico de sincronização de G31 | A maioria dos pares textualmente diferentes representa o mesmo instante. O callback compara valores textuais antes de gravar. | O formato explica as atualizações repetidas. Os pares de cancelamento e substituição esclarecem por que os dois documentos vigentes coexistem. |
| Reversões explícitas | A busca em estados atuais e nos estados anteriores e posteriores da sincronização não apontou marcadores de estorno, reembolso ou reversão. | A evidência se limita aos campos consultados. Qualquer novo marcador deve seguir para investigação. |

### Limites da identidade

O join documental recupera `id_parcela_origem` e `id_parcela_auxiliar`. Ambos se repetem em apólices diferentes. O ID de origem também se repete sob a mesma apólice com mais de um documento aparentemente vigente e vencimentos distintos. Nenhum dos dois é chave econômica isolada. O campo persistido `id_parcela_seguradora` continua vazio no recorte. O adaptador da API aceita nomes que podem indicar identificador de parcela ou de pagamento. Esses aliases de compatibilidade não demonstram semântica financeira de cada campo.

As descrições explícitas de substituição do A e o alvo de um C anterior compatível já identificam sucessoras. A confirmação complementar usa a [configuração por ambiente](ambientes.md) e ainda exige um C compatível. Descrições explícitas conflitantes deixam a cadeia em revisão. Sequências semelhantes ficam sem inferência automática.

Cada parcela é confrontada com o USD de seu próprio documento. Em uma cadeia comprovada, a versão aberta já substituída pode conservar o estado documental se seu valor de cobrança divergir. Essa divergência permanece em revisão. A análise usa somente o valor comprovado da sucessora no saldo vigente ou no pagamento feito nela. Duas quitações na mesma cadeia continuam exigindo compatibilidade de valores e preservam a competência original. [Regra de identidade](identidade-obrigacoes.md) · [Registro separado sobre Repasses](observacao-repasses.md)

## Cobertura dos dois recortes de quitação

O levantamento de 26 cadeias parte de sucessoras com descrição explícita compatível e um cancelamento anterior cujo alvo confere. Nesse universo, uma cadeia tinha quitação registrada nas duas versões. A investigação anterior partiu de colisões de parcela, vencimento e sinais documentais em grupos mais amplos. Encontrou sete grupos investigados com substituição e múltiplas quitações. Os denominadores e as unidades de análise são diferentes.

O primeiro recorte mede a cobertura do vínculo confirmado pelo texto e pelo alvo documental. O segundo ajuda a encontrar vínculos que exigem outra comprovação, como a confirmação operacional registrada por ambiente. A RN-08 preserva o caixa original apenas quando a identidade econômica e o pagamento são comprovados, independentemente da proximidade entre datas. Sem prova suficiente, a conciliação sinaliza a pendência. G31 mantém as duas cadeias independentes.
