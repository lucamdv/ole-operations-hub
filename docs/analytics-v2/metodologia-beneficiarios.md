# Metodologia de relações de beneficiários

A posição atual usa `policies.proposta` e lê `itens[].coberturas[].beneficiarios[]`. O servidor agrega por situação contratual. O painel inicia com apólices ativas e aplica o recorte DP-22 a numeradores e denominadores. O mesmo painel compõe a carteira, a comparação e o PDF, com a posição de referência e a situação selecionada. [DP-08 e DP-22](prd.md)

| Perspectiva                     | Unidade                                                | Denominador                                                                                   |
| ------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Beneficiários por parentesco    | Beneficiário identificado uma vez por apólice          | Total de beneficiários identificados dentro das apólices elegíveis                            |
| Apólices por parentesco         | Apólice com pelo menos um beneficiário na categoria    | Todas as apólices elegíveis, inclusive quando a proposta carece de registros de beneficiários |
| Capital segurado por parentesco | Capital registrado na proposta da apólice, em centavos de USD, por cobertura de morte | Capital com limite e rateio comprovados na cobertura selecionada |

Uma apólice pode integrar várias categorias. Os percentuais da visão de apólices podem somar mais de 100%. A cobertura informa quantas apólices elegíveis contêm registros de beneficiários e quantos registros carecem de identidade para a contagem por pessoa.

## Identidade e normalização

A auditoria agregada confirmou repetições de `id_pessoa_beneficiario` em coberturas da mesma apólice. A identidade é local à apólice. A estabilidade entre apólices ainda carece de evidência. O Analytics lê o identificador de origem bruto no servidor. Identificadores de registros locais, identificadores gerados pelo tradutor, CPF, nomes e rótulos brutos ficam fora dos agregados.

A normalização harmoniza acentos, caixa, espaços, pontuação e flexões observadas. Cônjuge abrange cônjuge, esposo, esposa e marido. Filhos e enteados abrangem os dois vínculos e suas flexões. Genitores abrangem mãe, pai e genitor. Companheiro abrange companheiro e união estável. Irmãos abrangem irmão e irmã. Os demais valores e os ausentes se agrupam em Parentesco indeterminado.

Para cada identidade, um parentesco reconhecido prevalece quando as outras ocorrências são indeterminadas. Dois parentescos reconhecidos distintos para a mesma identidade produzem uma ocorrência indeterminada e entram na contagem de divergências. Beneficiários sem identidade comprovada permanecem fora da primeira perspectiva. O parentesco registrado nesses casos ainda pode comprovar a presença da categoria na apólice na segunda perspectiva.

A identidade global do segurado é uma dependência distinta. `id_pessoa_origem` é o candidato preferencial e sua estabilidade requer evidência entre apólices. Os indicadores deste painel usam unidades comprovadas pela fonte local de beneficiários. [Contratos de métricas](contratos.md)

## Capital segurado

As Condições Gerais do Olé Life, revisão 29.05.2026, tratam a distribuição da indenização no item 16.6, página 22. A Condição Especial da Morte Básica, página 29, vincula o capital contratado aos beneficiários designados. A Condição Especial da Morte Acidental, página 33, identifica um valor adicional próprio e a possibilidade de pagamento cumulativo no evento coberto. A Nota Técnica Atuarial assinada em julho de 2025 define o benefício da cobertura básica no item 2.1, página 3, e USD no item 10, página 8.

A auditoria agregada do payload confirmou códigos distintos para morte básica, morte acidental e invalidez, com limites do tipo `COBERTURA` em USD. Morte básica e adicional de morte acidental são duas visões independentes. Invalidez, limites globais ou compartilhados e coberturas fora da lista validada ficam fora do cálculo. Uma ocorrência duplicada da mesma cobertura na apólice exige revisão.

Para cada cobertura elegível, o servidor lê um único limite em USD e as participações explícitas que somam 100%. Registros idênticos do mesmo beneficiário dentro da cobertura contam uma vez. Participações conflitantes, identidades ausentes ou percentuais incompletos deixam o rateio indeterminado. O item 16.6 prevê divisão proporcional ao número de beneficiários na ausência de distribuição, mas o payload consultado não distingue omissão contratual de perda de dado. O painel informa quantas apólices têm rateio comprovado. Os centavos residuais são distribuídos pelo maior resto para preservar exatamente o total.

O resultado descreve o capital da cobertura na proposta registrada em `policies.proposta` para a situação contratual selecionada. Sua extensão a alterações posteriores depende da trilha efetiva de endossos. O cálculo não representa valor de sinistro. A documentação original e os dados financeiros por apólice ficam fora do Git.

## Divergências após a proposta original

A conferência agregada de coberturas reconhecidas encontrou alteração documental na alocação da cobertura básica em comparação com endosso posterior. O cálculo segrega cada cobertura em que a alocação ou limite comparado diverge. Uma divergência em morte básica não impede o cálculo independente da cobertura acidental. O denominador informa a cobertura observada, a alocação comprovada e os casos em revisão. A posição contratual vigente de documentos divergentes depende de comprovação da vigência da alteração.
