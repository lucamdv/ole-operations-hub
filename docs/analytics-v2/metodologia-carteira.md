# Perfil da carteira

## Posição e unidade

A data de referência é o dia civil de Fortaleza fornecido pelo agregador. O filtro DP-22 usa a classificação contratual existente. O painel Situação das Apólices começa com todos os estados. Idade e profissões começam com as ativas. Os três módulos aceitam qualquer combinação, inclusive a seleção vazia.

Cada apólice contribui uma vez no total geral e uma vez em cada cobertura que possuir, mesmo com itens ou coberturas repetidos. A cobertura filtra a população inteira. O percentual de situação usa todas as apólices no recorte. A situação contratual ativa inclui apólices financeiramente inadimplentes em pré-suspensão. As contagens referem-se a apólices. A confirmação de identidade do segurado entre contratos continua pendente.

## Distribuição etária

Calcular a idade em anos completos na posição de referência. Apurar média, mediana e histograma nas idades válidas da faixa selecionada. A faixa restringe os dados exibidos e mantém o denominador percentual em todas as idades válidas do recorte de situação e cobertura. Apólices sem idade civil válida integram o total de cobertura do indicador. O servidor fornece frequências por idade sem fornecer datas de nascimento.

## Distribuição de profissões

Ler `itens[].dados_item.ocupacao` de `policies.proposta`, no servidor, com o mesmo adaptador de envelope usado pelos beneficiários. A auditoria agregada confirmou a presença do caminho e o formato textual quando preenchido. O recorte usa meses inteiros de início de vigência, incluindo os meses das duas datas-limite. A auditoria confirmou o preenchimento desse campo e encontrou ausência de data de emissão. Apólices sem início de vigência ficam fora do recorte temporal e integram a contagem de cobertura. A situação e o perfil são os da posição atual dessas apólices.

A classificação usa títulos e sinônimos oficiais da Classificação Brasileira de Ocupações (CBO) e uma lista fechada de ocupações declaradas. A comparação exata é feita após normalizar acentuação, maiúsculas e espaços. Flexões equivalentes preservam a mesma ocupação. A lista de declarações mantém o nível de detalhe da fonte. Por exemplo, Médico(a) e Médico clínico permanecem separados, pois a primeira declaração não identifica uma especialidade. Termos CBO associados a mais de um código ficam sem correspondência inequívoca, salvo as declarações amplas expressamente reconhecidas no catálogo local. A apólice entra em **Não informado** quando falta informação, há texto sem correspondência inequívoca ou existem ocupações reconhecidas distintas. A metodologia do painel apresenta separadamente contagens de textos sem correspondência e de apólices com conflito.

A seleção de situação, cobertura e período determina o denominador. Busca e Top 5/10/20/Completo limitam apenas a lista. As barras mostram a participação da ocupação no total do recorte. O total parcial acompanha rankings e buscas que exibem parte da base.

O agregado autenticado contém rótulos do catálogo controlado, contagens e as dimensões de recorte. Texto original, número da apólice e identificadores pessoais ficam na fonte. A busca usa apenas os títulos apresentados e o texto digitado fica no componente durante sua exibição. A verificação em produção comparou apenas contagens agregadas com termos públicos já validados e manteve os totais fora do histórico versionado.

### Referência da taxonomia

O arquivo `src/lib/analytics/cbo-occupations.json` agrupa o código, seu título e os sinônimos dos CSVs nacionais do MTE. Foram adotados 2.694 códigos. Para atualizar a referência, importar as colunas `CODIGO` e `TITULO` dos CSVs separados por ponto e vírgula com codificação Windows-1252. Manter códigos como texto, agrupar sinônimos pelo código e verificar os testes de ambiguidade, equivalência e privacidade. [Downloads da CBO](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/cbo/servicos/downloads/downloads)

| CSV | SHA-256 |
| --- | --- |
| `cbo2002-ocupacao.csv` | `AD6D51D5D139125B15EA746464B2A39FA832AE295CDB6AA63DC7EDDF2D2BED00` |
| `cbo2002-sinonimo.csv` | `D49E700161106E0DA7E69083DB97D0A94EC6D7FEED3AB874DA5A0CD175A1ACE1` |

## Evolução da Carteira Ativa

**Bloqueada por fonte histórica.** O catálogo do OleCockpit não mostrou tabela de transições contratuais ou de fechamento mensal. O registro `policy_sync_changes` documenta alterações técnicas observadas pela sincronização. A verificação agregada dos campos de estado contratual efetivo e data efetiva nas imagens anterior e posterior encontrou ausência desses campos. A data da mudança observada indica a ingestão. A classificação vigente não prova a situação em meses anteriores.

O saldo mensal e os fluxos de entrada e saída exigem um estado inicial comprovado e a cobertura integral de eventos efetivos de abertura, cancelamento e suspensão ou fechamentos certificados com os movimentos conciliados. A suspensão terminal conserva a unidade de apólice segundo a RN-05. Uma nova apólice após perda do vínculo tem seu próprio movimento, com eventual recuperação no nível de cliente condicionada à identidade estável. [Regras operacionais](regras-operacionais.md) · [Contratos](contratos.md)
