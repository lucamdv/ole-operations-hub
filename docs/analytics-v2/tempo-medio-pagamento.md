# Tempo médio para pagamento

O TMP é o vigésimo módulo ativo do Analytics. Está no Financeiro, junto ao Funil de Cobrança. O padrão é Geral, com todas as periodicidades, no período geral do Analytics. Os filtros próprios de painel são guardados por usuário. Uma comparação pode manter recortes independentes por painel e inclui o escopo na exportação.

## Unidade e evidência

- Uma observação por pagamento já aceito pela conciliação. A data de quitação e sua precisão vêm do documento que sustenta a quitação original. A emissão de recorrência vem da versão de origem da obrigação. Uma reemissão corretiva conserva ambas as datas quando o encadeamento as comprova. As regras de conciliação permanecem as mesmas de RN-03 e RN-08.
- Em Aquisição, entra apenas a primeira quitação comprovada de cada contratação, calculada antes dos filtros do painel. A emissão vem da coluna de emissão original ou do campo explícito do próprio documento original, quando há uma data válida e sem divergência no fallback. A ordenação considera quitações com precisão suficiente e exclui uma primeira posição ambígua. Coortes, por sua vez, usam identidade do segurado.
- Geral junta as observações aceitas de Aquisição e Recorrência. A média é aritmética por pagamento e a mediana usa a população do recorte. O intervalo é calculado em dias a partir dos instantes, com precisão de até microssegundos. Competência e mesmo dia usam a data civil de America/Fortaleza.
- Mensal ou Anual exige declaração documental compatível de fatura na contratação. Cadências ausentes ou divergentes aparecem apenas em Todas. Lacunas de data, pagamentos indeterminados e quitações anteriores à emissão ficam fora da média. Registros com competência desconhecida são sinalizados separadamente em recortes fechados. Cobertura divide as observações analisadas pelo conjunto analisado mais exclusões do recorte. A falta de quitação confirmada entre os candidatos da conciliação aparece como exclusão, sem afetar o total financeiro conciliado.
- A variação compara uma janela com início e fim à janela imediatamente anterior com a mesma quantidade de dias, nos mesmos filtros. As duas precisam ter valores e cobertura integral. O painel mantém lacunas na série mensal. Com uma única observação mensal, exibe o ponto em formato compacto.

## Auditoria e operação

A leitura produtiva confirmou a presença de quitações e datas de emissão recorrente. A coluna de emissão original está instalada em `homolog` e segue ausente em `public` no recorte auditado. A perspectiva Aquisição precisa dessa evidência para apresentar resultado no conjunto real. Os números, amostras minimizadas e a simulação com originais confirmados ficam na evidência privada fora do Git. A simulação injeta as datas em memória. O indicador apresentado usa exclusivamente a evidência disponível na origem selecionada.

O cálculo usa os mesmos lotes de apólices, endossos e cobranças lidos pelo Analytics e a mesma atualização automática. A interface recebe a série numérica para recortes e medianas, sem identificadores contratuais, instantes de quitação ou dados pessoais. O detalhamento e as exportações exibem agregados por competência. O TMP agrega sobre a reconciliação existente e não exige novas tabelas, permissões, schedules ou alterações dos motores.

[Contratos das métricas](contratos.md) · [Matriz de módulos](auditoria-modulos.md) · [Runbook de publicação](runbook-publicacao.md)
