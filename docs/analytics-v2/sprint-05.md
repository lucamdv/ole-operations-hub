# Sprint 5 — Histórico de relacionamento

DP-03 passou a separar churn definitivo por cancelamento e churn definitivo após suspensão por inadimplência. Cliente ativo em atraso e pré-suspensão são situações de risco distintas. DP-04 mantém a coorte original e os eventos históricos de churn quando uma contratação recupera o vínculo.

O núcleo de transições foi caracterizado com fixtures. A saída ocorre ao perder a última apólice ativa. O mesmo contrato suspenso é terminal. Uma nova apólice posterior recupera o cliente. Evidência contraditória na mesma data fica indeterminada.

LTV realizado consome pagamentos reconciliados e atribuídos por identidade comprovada. A competência original comprovada determina o corte, inclusive após encerramento e transferência de quitação. Se faltarem competência ou vínculo de cliente, o cálculo reporta a lacuna e exibe cobertura parcial ou indisponível. CAC distingue o cliente realmente novo do recuperado. Séries históricas ainda exigem identidade estável, fontes econômicas e eventos efetivos completos antes da integração com dados reais. [Metodologia](metodologia-retencao.md) · [Rastreabilidade](rastreabilidade.md)

O acumulado integral foi testado separadamente. Pode incluir pagamentos comprovados sem data de competência quando a unidade de cliente tem identidade validada. A ausência de data permanece informada e não afeta o valor integral desse modo. O painel de recebimentos apresenta caixa acumulado sem atribuição de cliente. LTV publicado por cliente ainda depende de confirmação do identificador entre apólices.

A auditoria agregada de `id_pessoa_origem` encontrou o campo preenchido e nenhuma repetição da chave entre apólices no recorte. Essa amostra não permite confirmar a preservação de identidade em recontratações. [Consulta somente leitura](auditoria-completude.sql)
