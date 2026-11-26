# Sprint 5 — Histórico de relacionamento

DP-03 passou a separar churn definitivo por cancelamento e churn definitivo após suspensão por inadimplência. Cliente ativo em atraso e pré-suspensão são situações de risco distintas. DP-04 mantém a coorte original e os eventos históricos de churn quando uma contratação recupera o vínculo.

O núcleo de transições foi caracterizado com fixtures. A saída ocorre ao perder a última apólice ativa. O mesmo contrato suspenso é terminal. Uma nova apólice posterior recupera o cliente. Evidência contraditória na mesma data fica indeterminada.

LTV realizado consome pagamentos reconciliados e atribuídos por identidade comprovada. A competência original comprovada determina o corte, inclusive após encerramento e transferência de quitação. Se faltarem competência ou vínculo de cliente, o cálculo reporta a lacuna e exibe cobertura parcial ou indisponível. CAC distingue o cliente realmente novo do recuperado. Séries históricas ainda exigem identidade estável, fontes econômicas e eventos efetivos completos antes da integração com dados reais. [Metodologia](metodologia-retencao.md) · [Rastreabilidade](rastreabilidade.md)
