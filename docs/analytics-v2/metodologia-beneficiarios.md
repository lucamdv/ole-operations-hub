# Metodologia de relações de beneficiários

A posição atual usa `policies.proposta` e lê `itens[].coberturas[].beneficiarios[]`. O servidor agrega por situação contratual. O painel inicia com apólices ativas e aplica o recorte DP-22 a numeradores e denominadores. O mesmo painel compõe a carteira, a comparação e o PDF, com a posição de referência e a situação selecionada. [DP-08 e DP-22](prd.md)

| Perspectiva                     | Unidade                                                | Denominador                                                                                   |
| ------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Beneficiários por parentesco    | Beneficiário identificado uma vez por apólice          | Total de beneficiários identificados dentro das apólices elegíveis                            |
| Apólices por parentesco         | Apólice com pelo menos um beneficiário na categoria    | Todas as apólices elegíveis, inclusive quando a proposta carece de registros de beneficiários |
| Capital segurado por parentesco | Valor de capital atribuído ao parentesco, em validação | Depende das regras dos limites e da participação por cobertura                                |

Uma apólice pode integrar várias categorias. Os percentuais da visão de apólices podem somar mais de 100%. A cobertura informa quantas apólices elegíveis contêm registros de beneficiários e quantos registros carecem de identidade para a contagem por pessoa.

## Identidade e normalização

A auditoria agregada confirmou repetições de `id_pessoa_beneficiario` em coberturas da mesma apólice. A identidade é local à apólice. A estabilidade entre apólices ainda carece de evidência. O Analytics lê o identificador de origem bruto no servidor. Identificadores de registros locais, identificadores gerados pelo tradutor, CPF, nomes e rótulos brutos ficam fora dos agregados.

A normalização harmoniza acentos, caixa, espaços, pontuação e flexões observadas. Cônjuge abrange cônjuge, esposo, esposa e marido. Filhos e enteados abrangem os dois vínculos e suas flexões. Genitores abrangem mãe, pai e genitor. Companheiro abrange companheiro e união estável. Irmãos abrangem irmão e irmã. Os demais valores e os ausentes se agrupam em Parentesco indeterminado.

Para cada identidade, um parentesco reconhecido prevalece quando as outras ocorrências são indeterminadas. Dois parentescos reconhecidos distintos para a mesma identidade produzem uma ocorrência indeterminada e entram na contagem de divergências. Beneficiários sem identidade comprovada permanecem fora da primeira perspectiva. O parentesco registrado nesses casos ainda pode comprovar a presença da categoria na apólice na segunda perspectiva.

A identidade global do segurado é uma dependência distinta. `id_pessoa_origem` é o candidato preferencial e sua estabilidade requer evidência entre apólices. Os indicadores deste painel usam unidades comprovadas pela fonte local de beneficiários. [Contratos de métricas](contratos.md)

## Capital segurado

A hipótese em validação aplica a participação ao limite da cobertura vinculada. A documentação necessária é a Condição Geral e a Nota Técnica Atuarial do produto. A metodologia precisa confirmar o significado da participação e dos tipos de limite, identificar limites compartilhados e a aplicabilidade por cobertura e omitir coberturas sem beneficiários elegíveis. A presença de percentuais que somam 100% ajuda a conferir a fonte.
