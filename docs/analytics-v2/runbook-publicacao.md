# Runbook de publicação e reversão

Estado atual de preparação. A janela produtiva requer autorização expressa do Product Owner. O PR #3 continua em rascunho até essa decisão.

A [qualificação da janela](janela-publicacao-emissao.md) identifica a candidata, as duas migrations de emissão, os comandos e os critérios de interrupção. O domínio produtivo permanece na versão anterior durante a recuperação e a validação protegida.

## Antes de pedir a autorização produtiva

1. Identificar o commit, o deployment anterior apto à reversão e o ambiente exato. Confirmar que produção resolve o schema `public` e que Preview e desenvolvimento resolvem `homolog`. Conferir as origens efetivas no servidor e no cliente usando metadados sanitizados.
2. Conferir o acesso de um admin já autorizado no candidato e a negação anônima. Validar exportações, isolamento entre schemas e igualdade dos Repasses. A release preserva a autorização atual. Hierarquia de usuários e homologação de manager e user ficam fora do aceite desta release.
3. Aprovar a janela de baixa atividade, o operador, o ponto de restauração e a recuperação seletiva. Registrar o estado anterior com contagens por operação e conferência de catálogo. No Postgres, confirmar que o executor dispõe dos privilégios necessários para DDL e recuperação seletiva. Evitar exportar propostas integrais.
4. Conferir os manifestos privados de emissão e de elos documentais, suas impressões digitais e os resultados do ensaio. O manifesto de emissão exige um original único por chave, endosso `000000`, data corroborada com precisão da origem e relatório de chaves ausentes, preenchidas, iguais e conflitantes. Revalidar a posição imediatamente antes de gravar, incluindo apólices incluídas após a auditoria. O manifesto de elos precisa corresponder ao recorte e às evidências aprovadas, incluindo as duas cadeias G31.
5. Registrar a referência do deployment anterior, os fingerprints da migration e do manifesto, o estado do gatilho de captura e a identidade do operador. Conferir a lista de migrations e o catálogo (`public`, `homolog` e schema privado do histórico), antes de selecionar os arquivos da janela.
6. Para o [TMP](tempo-medio-pagamento.md), conferir a existência da coluna de emissão original usada pela consulta compartilhada, medir cobertura por perspectiva e confirmar a exclusão de lacunas e ordens invertidas. Separar o resultado observado da simulação com o manifesto. O TMP reaproveita a carga e a atualização do Analytics. A migração e o preenchimento de emissão original permanecem sujeitos à janela autorizada abaixo.
7. Atualizar a fotografia da carteira com leitura de `public` e confrontar o conjunto integral de chaves originais com a listagem e o detalhe `000000` da API oficial. Ambos precisam concordar no instante, com a precisão original. Investigar diferenças em relação à versão anterior do manifesto. Guardar a fotografia minimizada, a evidência de cada fonte e a impressão digital do manifesto aprovado em local privado. Suspender o pedido de publicação se faltar chave, prova ou decisão sobre conflito.
8. Ensaiar captura e recuperação de originais e endossos em sincronizações sucessivas, além de aplicação repetida, conflito, concorrência e reversão seletiva. Reprocessar a mesma fotografia antes e depois do preenchimento em memória. Conferir emissão por competência, TMP e cobertura, coortes pela primeira quitação, classificação da carteira, LTV, Repasses Excelsior e Mapa de Repasses. Registrar quais jornadas hospedadas foram executadas e quais dependem de identidades isoladas.

## Ordem da janela após autorização expressa

1. Usar a sequência do [runbook de emissão](janela-publicacao-emissao.md#2-ddl-e-fingerprints). Em `public`, instalar primeiro a estrutura de originais e depois a de endossos. Em `homolog`, conferir a instalação anterior de originais e autorizar o DDL de endossos separadamente.
2. Conferir cobertura e fingerprints com o [procedimento de leitura](janela-publicacao-emissao.md#3-pré-janela-e-leitura-de-cobertura). O backfill seletivo dos originais requer autorização própria. A sincronização existente recupera as datas de endossos.
3. Validar os dados persistidos e a candidata protegida antes de atribuir o domínio público. Conferir permissões, regressão financeira, histórico desligado e deploy anterior disponível. Promover somente após autorização de publicação.

## Histórico prospectivo em janela separada

Preparar a chave HMAC em segredo restrito, com versão e responsável conforme o [histórico prospectivo](historico-prospectivo.md). A ativação requer autorização específica. Conferir o escopo antes de habilitar o consumidor com `ANALYTICS_HISTORY_PRODUCTION_ENABLED` e `ANALYTICS_HISTORY_ENABLED`. Habilitar o gatilho somente após validar a captura pausada e aguardar a sincronização operacional existente.

## Reversão

- **Histórico.** Pausar a captura pelo script operacional transacional e desabilitar o consumidor. O mecanismo impede a confirmação de uma captura em andamento após a pausa. Preservar posições, eventos, previsões e lacunas para leitura autorizada e investigação.
- **Código.** Antes da promoção, manter o domínio na versão anterior. Após a promoção, restaurar primeiro o deployment anterior pelo mecanismo do provedor e conferir o SHA em execução. Manter as colunas aditivas e a trilha para diagnóstico.
- **Dados.** Com autorização de reversão específica, reverter somente os preenchimentos registrados para o lote aprovado. A rotina exige que o valor atual ainda corresponda ao instalado pelo lote e que nenhuma observação posterior válida o tenha confirmado. Registrar preenchimentos preservados, reversões e casos em revisão. Reconciliar novamente a contagem dos originais em branco.
- **Interrupção.** Bloquear a publicação ou iniciar o rollback em caso de regressão de Repasses, destino incorreto, perda de acesso existente, vazamento de identificadores, inconsistência financeira ou divergência de datas documentais comprovadas. Remover a estrutura aditiva exige decisão separada sobre o histórico da trilha e sobre escritores que possam continuar ativos.

## Monitoramento

Nas duas primeiras sincronizações da release, registrar as execuções e conferir as datas persistidas de originais e endossos, incluindo a recuperação, a contagem de conflitos e o estado do histórico prospectivo desativado. No término da janela, verificar erros de consulta e callback, latência e emissão por competência. Reexecutar os fingerprints de catálogo, Repasses Excelsior e Mapa de Repasses sobre a mesma fotografia. Guardar evidências sanitizadas e tornar o SHA de reversão acessível ao operador.

[Emissão original](emissao-original.md) · [Homologação](homologacao.md) · [Ambientes](ambientes.md) · [Permissões](permissoes.md)
