# Observação de auditoria sobre Repasses Excelsior

O pipeline protegido agrupa quitações com identificação documental. Na auditoria da RN-01, apareceram grupos com mais de uma quitação registrada sob documentos distintos que compartilham apólice, número da parcela e vencimento. Parte dos grupos inclui um documento alcançado por endosso C.

A chave por documento permite que linhas distintas atravessem esse filtro. Existe risco de dupla contagem quando as linhas representam a mesma quitação transferida. Datas diferentes podem ocorrer numa transferência. G31 foi confirmado como duas obrigações que compartilham características documentais. O impacto nos Repasses exige evidência individual de pagamento e escopo próprio de investigação.

A regressão compara gráfico, tooltip, cálculo e arquivos de origem com o baseline protegido `652bae8`. Qualquer investigação ou ajuste do pipeline de repasses fica separado da reconciliação financeira do Analytics 2.0. [Auditoria multidocumento](grupos-multidocumento.md)
