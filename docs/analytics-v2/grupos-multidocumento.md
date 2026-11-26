# Reconciliação multidocumento

A [consulta somente leitura](auditoria-grupos-multidocumento.sql) usa a chave documental para juntar parcelas de cobrança aos JSONs armazenados. Para investigar RN-03, compara a situação da emissão na cobrança com os alvos explícitos de endossos C. A chave apólice, parcela e vencimento serve para detectar sobreposição. A saída contém apenas ordinais de execução e métricas de evidência. Os resultados produtivos completos ficam fora do Git.

| Classe | Resultado da investigação | Tratamento |
| --- | --- | --- |
| Divergência entre camada documental e cobrança | Em parte das colisões, a cobrança mantém ativo um documento alcançado por endosso C válido. | Explica a aparente coexistência na consulta da RN-03. A quitação ainda exige validação própria. |
| Colisão vigente remanescente | Os documentos quitados continuam ativos na cobrança e ambos carecem de cancelamento explícito entre os sinais disponíveis. Há origens distintas no grupo. | Indeterminada. As fontes disponíveis não provam erro do motor nem confirmam dois pagamentos independentes. |
| Mesma parcela e vencimento, valores de cobrança diferentes | Há registros abertos e cancelados em alguns grupos. O recorte não mostrou valor divergente entre quitações do mesmo grupo. | Comparar apenas quitações da cadeia comprovada para RN-07. Valores de parcelas abertas permanecem evidência documental. |
| Datas civis de quitação divergentes | A divergência persiste em Fortaleza. Compartilhar origem ou auxiliar em parte dos grupos não confirma transferência. | Indeterminado para caixa e competência. Obter prova do pagamento original e da substituição. |
| Histórico de sincronização da colisão remanescente | A maioria dos pares textualmente diferentes representa o mesmo instante. O callback compara valores textuais antes de gravar. | O formato explica as atualizações repetidas observadas. A origem da sobreposição entre os dois documentos continua em investigação. |
| Reversões explícitas | A busca em estados atuais e nos estados anteriores e posteriores da sincronização não apontou marcadores de estorno, reembolso ou reversão. | A evidência se limita aos campos consultados. Qualquer novo marcador deve seguir para investigação. |

### Limites da identidade

O join documental recupera `id_parcela_origem` e `id_parcela_auxiliar`. Ambos se repetem em apólices diferentes. O ID de origem também se repete sob a mesma apólice com mais de um documento aparentemente vigente e vencimentos distintos. Nenhum dos dois é chave econômica isolada. O campo persistido `id_parcela_seguradora` continua vazio no recorte. O adaptador da API aceita nomes que podem indicar identificador de parcela ou de pagamento. Esses aliases de compatibilidade não demonstram semântica financeira de cada campo.

O contrato formal desses identificadores e um vínculo inequívoco entre antecessora e sucessora continuam necessários para publicação de caixa consolidado. A composição, o vencimento e o valor emitido no payload não substituem evidência do pagamento original. A auditoria só lê as fontes operacionais. [Regra de identidade](identidade-obrigacoes.md) · [Registro separado sobre Repasses](observacao-repasses.md)
