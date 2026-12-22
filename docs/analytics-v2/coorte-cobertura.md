# Retenção por cobertura paga

O módulo de carteira agrupa contratações pelo mês inicial da primeira cobertura quitada. Uma nova apólice do mesmo CPF inicia outro M0. A análise por CPF de LTV, risco e churn continua independente.

O servidor usa a conciliação financeira existente. O documento inicial da cadeia identifica a obrigação. Uma substituição confirmada pode comprovar o pagamento do original. Ela preserva o início e respeita a redução do período de cobertura. Um ajuste isolado não gera aquisição ou recorrência. Datas conflitantes exigem revisão. O navegador recebe apenas contagens por dia de entrada e periodicidade.

A periodicidade inicial é inferida pela duração da primeira cobertura original. De 28 a 32 dias indica mensal e 365 ou 366 dias indica anual. Outras durações ficam fora da classificação. O filtro de datas recorta entradas. A data de referência limita os aniversários observados.

M0 a M11 usam o dia inicial, limitado ao último dia do mês alvo e recalculado sempre a partir da origem. O intervalo inclui o início e exclui o fim. Uma cobertura paga pode abranger vários aniversários. O encerramento efetivo interrompe a contagem no numerador. O contrato permanece no denominador. A data futura fica em branco. Uma evidência inconclusiva impede emitir percentual para a célula afetada. Não há projeção ou carência.

## Verificação

Os testes em `tests/analytics-paid-coverage.test.mjs` percorrem a leitura financeira com dados sintéticos. O painel isolado foi verificado no Chromium a 390 e 1100 px, com seleção de periodicidade, rolagem da matriz, células futuras e conferência da tabela de exportação. A miniatura considera todas as periodicidades. A homologação da matriz com os vínculos aprovados do ambiente continua pendente.
