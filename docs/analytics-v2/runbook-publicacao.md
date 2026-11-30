# Runbook de publicação e reversão

Estado atual de preparação. A janela produtiva requer autorização expressa do Product Owner. O PR #3 continua em rascunho até essa decisão.

## Antes da janela

1. Identificar o commit, o deployment anterior apto à reversão e o ambiente exato. Confirmar que produção resolve o schema `public` e que Preview e desenvolvimento resolvem `homolog`. Conferir as origens efetivas no servidor e no cliente usando metadados sanitizados.
2. Conferir a execução dos papéis admin, manager e user no candidato. Validar a negação anônima, as exportações, a captura restrita, o isolamento entre schemas e a igualdade dos Repasses. Bloquear a publicação se qualquer acesso exceder a matriz aprovada.
3. Aprovar a janela de baixa atividade, o operador, o ponto de restauração e a recuperação seletiva. Registrar o estado anterior com contagens por operação e conferência de catálogo. No Postgres, confirmar que o executor dispõe dos privilégios necessários para DDL e recuperação seletiva. Evitar exportar propostas integrais.
4. Conferir os manifestos privados de emissão e de elos documentais, suas impressões digitais e os resultados do ensaio. O manifesto de emissão exige um original único por chave, endosso `000000`, data corroborada com precisão da origem e relatório de chaves ausentes, preenchidas, iguais e conflitantes. Revalidar a posição imediatamente antes de gravar, incluindo apólices incluídas após a auditoria. O manifesto de elos precisa corresponder ao recorte e às evidências aprovadas, incluindo as duas cadeias G31.
5. Registrar a referência do deployment anterior, os fingerprints da migration e do manifesto, o estado do gatilho de captura e a identidade do operador. Conferir a lista de migrations e o catálogo (`public`, `homolog` e schema privado do histórico), antes de selecionar os arquivos da janela.

## Ordem da execução autorizada

1. Aplicar primeiro a parcela `public` da migration de emissão original quando o catálogo confirmar que `homolog` já está instalado por execução isolada. A migration canônica `20261128090000_analytics_original_issuance.sql` contempla os dois schemas. Validar tipo, precisão, constraints, grants, RLS e definições das rotinas em ambos os schemas. Conciliar o registro da versão somente depois de conferir a equivalência dos dois catálogos. Conferir a saúde da versão anterior com a coluna aditiva.
2. Fazer dry-run somente na janela autorizada, com o executor `--production`, a impressão digital do manifesto e o destino direto validado por TLS. Conferir que o conjunto contém apenas originais do lote. Registrar a impressão digital da posição, que vincula a autorização de aplicação ao recorte revisado. [Executor e parâmetros](emissao-original.md#executor-produtivo-preparado)
3. Conferir a estrutura piloto `20261129164116_analytics_prospective_history.sql` no catálogo de `homolog`. Instalar somente a versão ainda ausente e validar a correspondência com o histórico. A migration `20261129230602_analytics_prospective_history_production.sql` depende dessa estrutura e instala tabelas privadas vazias com gatilho produtivo desabilitado. Verificar ACLs com sessões `anon`, `authenticated` e `service_role`. Publicar o SHA aprovado e validar o fallback de emissão com originais ainda vazios. Carregar o manifesto de elos no gerenciador de configuração do servidor para o escopo correto.
4. Aplicar o backfill aprovado em lote identificado e transacional, utilizando o mesmo manifesto e a mesma posição revisada. A autorização de aplicação tem escopo distinto da autorização de reversão. Registrar horário, contagens por resultado, fingerprints, ambiente e SHA. Parar diante de divergência com o dry-run, erro de permissão, contenção prolongada, registros inesperados ou conflito sem explicação.
5. Revalidar microssegundos, endossos posteriores, contagens por mês em Fortaleza e a distinção entre emissão e aquisição. Reexecutar a classificação do manifesto, a comparação dos Repasses e os cenários de exportação do recorte afetado.
6. Preparar a chave HMAC de produção em segredo restrito, com versão e responsável conforme o [histórico prospectivo](historico-prospectivo.md). Habilitar o consumidor somente no ambiente aprovado com os controles `ANALYTICS_HISTORY_PRODUCTION_ENABLED` e `ANALYTICS_HISTORY_ENABLED`. Confirmar o escopo no runtime e a ausência de trabalho com o gatilho ainda pausado. Habilitar o gatilho com a credencial de instalação dentro da janela autorizada. Aguardar a sincronização operacional existente.

## Reversão

- **Histórico.** Pausar a captura pelo script operacional transacional e desabilitar o consumidor. O mecanismo impede a confirmação de uma captura em andamento após a pausa. Preservar posições, eventos, previsões e lacunas para leitura autorizada e investigação.
- **Código.** Restaurar o deployment anterior pelo mecanismo do provedor e conferir o SHA em execução. Manter a coluna aditiva e a trilha para que o código anterior possa operar enquanto a causa é investigada.
- **Dados.** Reverter somente os preenchimentos registrados para o lote aprovado. A rotina exige que o valor atual ainda corresponda ao instalado pelo lote e que nenhuma observação posterior válida o tenha confirmado. Registrar preenchimentos preservados, reversões e casos que pedem revisão. Reconciliar novamente a contagem dos originais em branco.
- **Interrupção.** Bloquear a publicação ou iniciar o rollback em caso de regressão de Repasses, destino incorreto, perda de acesso existente, vazamento de identificadores, inconsistência financeira ou alteração fora de originais comprovados. Remover a estrutura aditiva exige decisão separada sobre o histórico da trilha e sobre escritores que possam continuar ativos.

## Monitoramento

Na primeira sincronização, registrar o identificador da execução e confirmar as duas vias concluídas, o registro na fila, o lease e a captura da primeira posição diária com os denominadores esperados. Conferir proveniência, datas efetivas desconhecidas, imutabilidade, privacidade e continuidade das permissões. Uma captura cujo fechamento não foi observado aparece como lacuna e pode ter referência tardia separada. No término da janela, verificar erros de consulta e callback, latência, conflitos novos e emissão por competência. Reexecutar os fingerprints de catálogo, Repasses Excelsior e Mapa de Repasses sobre a mesma fotografia. Guardar evidências sanitizadas e tornar o SHA de reversão acessível ao operador.

[Emissão original](emissao-original.md) · [Homologação](homologacao.md) · [Ambientes](ambientes.md) · [Permissões](permissoes.md)
