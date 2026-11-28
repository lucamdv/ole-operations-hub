# Runbook de publicação e reversão

Estado atual: aguardando homologação e aprovação expressa. Este documento orienta uma janela futura de publicação.

## Antes da janela

1. Identificar o commit, o deployment anterior apto à reversão e o ambiente exato. Confirmar que produção resolve o schema `public` e que Preview e desenvolvimento resolvem `homolog`. Conferir as origens efetivas no servidor e no cliente usando metadados sanitizados.
2. Conferir a execução dos papéis admin, manager e user no candidato. Validar a negação anônima, as exportações, a captura restrita, o isolamento entre schemas e a igualdade dos Repasses. Bloquear a publicação se qualquer acesso exceder a matriz aprovada.
3. Aprovar a janela de baixa atividade, o operador, o ponto de restauração e a recuperação seletiva. Registrar o estado anterior com contagens por operação e conferência de catálogo. No Postgres, confirmar que o executor dispõe dos privilégios necessários para DDL e recuperação seletiva. Evitar exportar propostas integrais.
4. Conferir o manifesto privado e sua impressão digital. Exigir um original único por chave, endosso `000000`, data corroborada com precisão da origem e relatório de chaves ausentes, preenchidas, iguais e conflitantes. Revalidar a posição imediatamente antes de gravar, incluindo apólices incluídas após a auditoria.

## Ordem da execução autorizada

1. Aplicar primeiro a migration de emissão original. A coluna anulável é aditiva. Validar tipo, precisão, constraint, grants, RLS e presença das rotinas em ambos os schemas. Conferir a saúde da versão anterior com a coluna nova.
2. Fazer dry-run somente na janela autorizada, com o executor `--production`, a impressão digital do manifesto e o destino direto validado por TLS. Conferir que o conjunto contém apenas originais do lote. Registrar a impressão digital da posição, que vincula a autorização de aplicação ao recorte revisado. [Executor e parâmetros](emissao-original.md#executor-produtivo-preparado)
3. Publicar o código e conferir que o deploy efetivo corresponde ao SHA aprovado. Validar o fallback de emissão enquanto houver originais com coluna vazia. A captura documental prospectiva pode observar a mesma apólice durante o backfill. Usar exclusivamente a rotina de reconciliação que bloqueia a linha, guarda a trilha e preserva divergências.
4. Aplicar o backfill aprovado em lote identificado e transacional, utilizando o mesmo manifesto e a mesma posição revisada. A autorização de aplicação tem escopo distinto da autorização de reversão. Registrar horário, contagens por resultado, fingerprints, ambiente e SHA. Parar diante de divergência com o dry-run, erro de permissão, contenção prolongada, registros inesperados ou conflito sem explicação.
5. Revalidar microssegundos, ausência de atualização em endossos posteriores, contagens por mês em Fortaleza e distinção entre emissão e aquisição. Reexecutar a classificação do manifesto, a comparação dos Repasses e os cenários de exportação do recorte afetado.

## Reversão

- **Código.** Restaurar o deployment anterior pelo mecanismo do provedor e conferir o SHA em execução. Manter a coluna aditiva e a trilha para que o código anterior possa operar enquanto a causa é investigada.
- **Dados.** Reverter somente os preenchimentos registrados para o lote aprovado. A rotina exige que o valor atual ainda corresponda ao instalado pelo lote e que nenhuma observação posterior válida o tenha confirmado. Registrar preenchimentos preservados, reversões e casos que pedem revisão. Reconciliar novamente a contagem dos originais em branco.
- **Interrupção.** Bloquear a publicação ou iniciar o rollback em caso de regressão de Repasses, destino incorreto, perda de acesso existente, vazamento de identificadores, inconsistência financeira ou alteração fora de originais comprovados. Remover a estrutura aditiva exige decisão separada sobre o histórico da trilha e sobre escritores que possam continuar ativos.

## Monitoramento

No término da janela e no próximo ciclo operacional de sincronização, verificar erros de consulta e callback, latência, datas ausentes, conflitos novos, aquisições e emissão por competência. Conferir que comparações, exportações e permissões seguem o recorte exibido. Reexecutar as guardas protegidas após a primeira sincronização e comparar somente fotografias com o mesmo corte. Guardar evidências sanitizadas e tornar o SHA de reversão acessível ao operador durante a janela.

[Emissão original](emissao-original.md) · [Homologação](homologacao.md) · [Ambientes](ambientes.md) · [Permissões](permissoes.md)
