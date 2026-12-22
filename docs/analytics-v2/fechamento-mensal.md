# Fechamento mensal de recebimentos

O corte usa a data civil de Fortaleza. O primeiro instante do mês seguinte é exclusivo. Para executar manualmente, o operador do banco pode chamar `select receipt_closing.capture(date '2024-02-29')` com o último dia de um mês encerrado. A função devolve verdadeiro ao criar a posição e falso se ela já existe. Uma data inválida ou um histórico insuficiente interrompe a operação. A data de gravação é registrada separadamente.

O agendamento `receipt-month-end-v1` usa o relógio UTC do pg_cron às 03h05 dos dias 1 a 3. O primeiro dia registra a posição do último dia anterior. Os demais cobrem falhas transitórias. Conferir o resultado em `cron.job_run_details` e a existência do corte em `receipt_closing.cuts`. Se não houve sincronização completa naquele dia, investigar a lacuna. Não substituir a data por uma sincronização do mês seguinte.

## Origem e limites

O banco conserva somente os campos necessários à análise, sem a proposta integral. Usa o horário de entrada do documento, a primeira versão anterior a uma atualização posterior ao corte e os endossos históricos existentes. Exige um original por apólice e vínculo documental para as cobranças. A reconstrução depende dos registros de alterações disponíveis. Um documento conhecido apenas no mês seguinte fica de fora mesmo se tiver emissão retroativa.

O agendamento congela os insumos. O servidor calcula a estimativa na leitura, com o motor financeiro e os vínculos aprovados de produção. Mudanças futuras no motor ou nesses vínculos podem alterar a estimativa. A versão inicial usa dez dias para inadimplência. A interface discrimina documentos emitidos e renovações estimadas para o mês seguinte. A comparação acompanha apenas a população identificada. O caixa geral permanece independente. Uma referência certificada prevalece sobre a estimativa parcial. A captura diária de carteira e a certificação de posições continuam independentes.

O cliente recebe agregados. O acesso aos insumos é restrito ao servidor em produção. Os testes com dados sintéticos cobrem virada de ano, ano bissexto, horário local, versões ausentes, repetição, permissões, classificação parcial, prioridade da posição certificada e ausência de chaves de cobrança no retorno.
