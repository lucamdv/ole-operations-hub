# Mapa de repasses · substituições

A cada geração, o servidor combina as parcelas da API com o espelho local. Em seguida, consulta os endossos da apólice e usa as quitações anteriores ao início do período apenas para identificar a origem de possíveis créditos transferidos. A operação não grava dados. Gerar novamente um período antigo aplica a regra nova sem modificar arquivos já exportados.

## Quando o mapa mantém apenas a quitação de origem

- Um C por SUBSTITUICAO referencia o documento de origem da mesma apólice. Um único C de substituição elegível é adjacente a um A emitido no mesmo dia, com motivo compatível.
- Há uma única parcela de cada lado após a conciliação das fontes, com mesmo número, vencimento, valor positivo e quitação total. A quitação original ocorreu até a emissão da substituição e a seguinte, a partir dela.
- Todas as coberturas de cada documento têm vigência uniforme. AJUSTE preserva a vigência e RESILICAO permite encurtar o prazo mantendo o início.
- Não há indícios de estorno ou devolução nem identificadores de pagamento divergentes nos campos verificados.

A tela lista as exclusões inferidas com o documento de origem. Sem um identificador comum de transação, esses critérios podem coincidir com pagamentos independentes. Conferir os vínculos com os comprovantes antes de exportar. Quando há um C de substituição adjacente mas a validação falha, a linha permanece e aparece para conferência. Um C ausente do espelho ou sem numeração adjacente pode deixar uma duplicidade sem alerta.

## Apresentação e verificação

A capa, os cartões e as colunas monetárias analíticas mostram negativos entre parênteses. A edição aceita sinal ou parênteses. O CSV conserva o sinal e o XLSX preserva números e fórmulas.

Os testes em tests/repasse-map.test.mjs exercitam substituição no mesmo período e entre períodos, conflitos, edição e exportação. A verificação do gráfico de Repasses Excelsior conserva os arquivos originais e separa a assinatura do gerador. Em Chromium com dados sintéticos, a célula C8 exibiu (4,25) após digitar -4,25 e sair da célula em larguras de 390 e 1280 px.

A numeração aceita C antes ou depois do A. Um C posterior que cancela o próprio A não indica transferência para esse A. Candidatos concorrentes ficam para revisão. A capa e a prévia arredondam os meios centavos como a função ROUND do arquivo exportado. O gráfico mantém o arredondamento original. Os testes incluem a sequência inversa e uma comissão de 35% sobre USD 24,90.
