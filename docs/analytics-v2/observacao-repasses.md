# Observação de auditoria sobre Repasses Excelsior

O pipeline protegido agrupa quitações com identificação documental. Na auditoria da RN-01, apareceram grupos com mais de uma quitação registrada sob documentos distintos que compartilham apólice, número da parcela e vencimento. Parte dos grupos inclui um documento alcançado por endosso C.

A chave por documento permite que linhas distintas atravessem esse filtro. É um risco de dupla contagem **se** as linhas representarem a mesma transferência de quitação. As datas civis divergem e os dados disponíveis não determinam a identidade econômica nem permitem recalcular um valor confiável de repasse. A observação também não confirma a transferência bancária de qualquer valor.

A regressão compara gráfico, tooltip, cálculo e arquivos de origem com o baseline protegido `652bae8`. Qualquer investigação ou ajuste do pipeline de repasses fica separado da reconciliação financeira do Analytics 2.0. [Auditoria multidocumento](grupos-multidocumento.md)
