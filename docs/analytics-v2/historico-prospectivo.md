# Proposta de histórico prospectivo

Piloto em homologação e preparação da estrutura produtiva. A trilha começa na primeira observação certificada. O histórico anterior permanece com cobertura desconhecida.

## Origem e cadência

Usar a conclusão das sincronizações atuais de apólices e cobranças. O ponto de integração é a finalização do `policy_sync_runs`, depois de persistir as duas vias. Registrar uma tarefa de captura com chave por schema e execução, na mesma transação que confirma a conclusão. Consumir a tarefa após o commit. Na execução seguinte, confirmar somente a revisão que ainda corresponde à posição da origem e registrar as revisões substituídas como lacunas. Um timeout no Analytics não deve repetir nem desfazer a sincronização operacional. A origem mantém sua cadência sem novo agendamento.

Uma execução parcial registra cobertura e lacunas. Só escreve fatos positivamente comprovados, sem deduzir encerramento a partir de apólice ausente. A primeira posição certificada do dia e a primeira expectativa certificada do mês exigem ambas as vias concluídas, sem falhas que afetem seus denominadores. As leituras devem estar vinculadas à revisão da execução. Se outra revisão tiver alterado a carteira antes da leitura, a captura atrasada fica marcada como perdida e a execução posterior registra a sua própria data de observação.

## Trilha por segurado e apólice

| Campo | Origem e regra |
| --- | --- |
| Segurado | HMAC-SHA-256 do CPF normalizado e validado, com chave exclusiva por ambiente, versão da chave e resolução de identidade no servidor. Identidade ausente ou conflitante fica sem atribuição. |
| Apólice e documentos | Referências internas estáveis e versão documental. A política de acesso preserva esses dados no servidor. |
| Estado | Ativa, suspensa ou cancelada. Atraso financeiro fica como atributo separado. |
| Observação | Instante de leitura e revisão da sincronização, em UTC. Recortes civis em America/Fortaleza. |
| Data efetiva | Data contratual com fonte e versão comprovadas. O instante de observação e a emissão do endosso não substituem essa data. |
| Proveniência | Execução, fonte, documento de evidência, versão da regra e motivo estruturado quando disponível. |
| Idempotência | Apólice, tipo de evento e identificador imutável da evidência como chave única. A primeira observação é uma linha de base. Correções entram como nova revisão ligada ao evento anterior. |

Registrar linha de base, início, suspensão, encerramento, correção e nova contratação em trilha append-only. Só reconhecer churn na data efetiva em que termina a última apólice ativa. Uma nova apólice após perda comprovada marca recuperação. A entrada na coorte é o primeiro pagamento comprovado e mantém sua data após recuperação. Permanência e recuperação só ganham valor mensal nos períodos com observação suficiente da população. Usar estados distintos para zero comprovado, lacuna e mês futuro.

A leitura estrutural dos endossos C encontrou somente famílias de datas administrativas nos objetos examinados. Os totais atuais e essas datas são insuficientes para certificar transições individuais. A modelagem precisa de fonte efetiva corroborada. A publicação da trilha pode começar com observações prospectivas e campos efetivos nulos onde a fonte ainda estiver indisponível.

## Posições e previsão inicial

- Registrar a primeira execução certificada de cada dia civil em Fortaleza como posição da carteira. Gravar contagem de ativas, suspensas, canceladas e denominadores observados da inadimplência. A chave `as_of` e a inserção sem sobrescrita preservam a imutabilidade.
- Congelar a expectativa com a primeira população comprovada por uma sincronização encerrada e observada no último dia civil do mês anterior em Fortaleza. O fechamento exige conciliação integral das obrigações e valor sem estimativas de renovação. A previsão permanece vinculada à revisão que a certificou, inclusive quando outra sincronização no mesmo dia encontra valores diferentes.
- Uma observação após a virada pode formar a posição diária e registrar a previsão de abertura ou tardia com sua data real. A previsão inicial permanece em lacuna quando faltar fechamento. As execuções seguintes atualizam a projeção revisada e o realizado.
- Se a cadência atual não produzir execução certificada no dia ou no mês, manter a lacuna e exibi-la no painel de qualidade. A ação administrativa serve para recuperação observada no dia atual. A atualização da interface continua sendo uma releitura e não é gatilho de escrita.

## Privacidade, volume e aceite

Armazenar pseudônimos, referências operacionais e evidências mínimas. Restringir as rotinas de captura e leitura ao servidor e manter a supressão de grupos pequenos. A leitura de origem contém a proposta no worker temporariamente para calcular o pseudônimo. As tabelas históricas registram apenas os campos admitidos pelo contrato SQL. Pseudônimos permanecem dados protegidos. Manter o histórico enquanto houver finalidade operacional, sujeito à política de retenção e privacidade da Excelsior.

O ensaio PostgreSQL 17 com 100 observações, três posições, duas previsões e 501 membros registrou 278.528 bytes em `pg_total_relation_size`, incluindo heap, índices e TOAST. A fila ocupou 65.536 bytes, os eventos 114.688 bytes e as posições e previsões 49.152 bytes cada. O volume reflete a amostra sintética. Medir novamente após um ciclo representativo para dimensionar a retenção operacional.

Guardar `ANALYTICS_HISTORY_HMAC_KEY` com pelo menos 32 bytes no gerenciador de segredos, com chave exclusiva por ambiente e acesso de execução restrito ao consumidor. Registrar `ANALYTICS_HISTORY_HMAC_VERSION=v1` e a referência do segredo no inventário de custódia da Excelsior, com proprietário, substituto autorizado e auditoria de acesso. Antes de uma rotação, preparar a aceitação da nova versão e a continuidade dos vínculos usando reconciliação restrita ou uma nova cobertura auditada. Preservar os pseudônimos gravados e tratar a chave antiga segundo a política da Excelsior. O consumidor desta versão aceita `v1`.

A aprovação deve definir a fonte da data efetiva, a política de chaves e retenção e o critério de completude por métrica. O ensaio pré-produção deve exercitar concorrência entre as duas vias, retries, captura após indisponibilidade, meia-noite em Fortaleza, duplicatas, perda da última apólice e recuperação da coorte.

## Operação do piloto

- A migration `20261129164116_analytics_prospective_history.sql` opera no schema `homolog`. A fila e as três tabelas de evidências têm RLS e o acesso passa pelas funções específicas do servidor. A finalização operacional insere a tarefa em sua transação. Uma falha local na fila preserva a conclusão operacional e registra o código SQLSTATE para investigação.
- O consumidor em homologação requer `ANALYTICS_HISTORY_ENABLED=1` e a chave de homologação. O caminho de leitura de posições continua aceitando o histórico legado. A comparabilidade depende do identificador metodológico e da cobertura disponível.
- A captura só usa uma revisão terminal certificada. Um lease impede trabalho concorrente na mesma revisão e pode ser recuperado. A confirmação revalida a origem antes de gravar posição, trilha e previsão na mesma transação. Revisões substituídas, parciais ou com retries esgotados preservam seu motivo de lacuna.
- A trilha registra a origem na revisão e usa a mesma classificação de situação e as mesmas regras financeiras do painel. Sem fonte efetiva corroborada, mantém a data efetiva vazia. O leitor retorna ao navegador posições agregadas e indicadores de cobertura.

## Preparação produtiva

- A migration `20261129230602_analytics_prospective_history_production.sql` depende do piloto versionado. Ela cria as tabelas vazias no schema privado `analytics_history_private`, revisa a regra de confirmação em `homolog` e instala as RPCs restritas em `public`. RLS, revogação explícita e bloqueio de alteração dos fatos preservam as evidências. O `service_role` executa as quatro RPCs e recebe acesso às evidências somente por elas. O gatilho produtivo é instalado desativado na mesma transação.
- Após autorização, conferir o alvo, a migration registrada, as ACLs e o gatilho `D` em `pg_trigger.tgenabled`. Configurar no deployment produtivo `ANALYTICS_HISTORY_PRODUCTION_ENABLED=1`, `ANALYTICS_HISTORY_ENABLED=1` e os segredos aprovados. Com a sincronização fora de execução, o proprietário do banco aplica [`analytics_prospective_history_enable.sql`](../../supabase/operations/analytics_prospective_history_enable.sql). A espera por lock da operação tem limite de dois segundos.
- Acompanhar a primeira sincronização comum após habilitar. Conferir as duas vias operacionais, a revisão e o SLA da fila, horário civil observado, posição e cobertura, status final do lease, consistência da previsão e invariantes dos Repasses. Confirmar ACLs e fingerprints dos componentes existentes. Guardar contagens e códigos de erro sanitizados.
- Para interromper, remover `ANALYTICS_HISTORY_ENABLED` do consumidor e aplicar [`analytics_prospective_history_pause.sql`](../../supabase/operations/analytics_prospective_history_pause.sql) com o proprietário do banco. O script desativa o gatilho e converte tarefas pendentes e leases em lacunas `capture_paused` na mesma transação. A guarda da RPC rejeita confirmações tardias. O histórico confirmado fica disponível para auditoria e o ambiente pode voltar ao deployment anterior.
- O ensaio em PostgreSQL 17.6 local confirmou um lease entre dois consumidores simultâneos e retorno imediato quando o motor já detém o lock da origem. Com uma confirmação em trânsito, a pausa atingiu o limite de espera e a transação foi revertida. A segunda tentativa desativou o gatilho e preservou a posição confirmada.

## Gate de publicação

1. Revisar o Preview, a galeria e as evidências de permissões e concorrência. Validar a sessão admin no Preview com uma identidade autorizada.
2. Formalizar fonte da data contratual efetiva, política de retenção e custódia da chave. Validar a trilha e a cobertura por coorte com dados autorizados. Lacunas continuam identificadas até haver fonte suficiente.
3. Aprovar separadamente o desenho da migration produtiva, alterações de privilégios estritamente necessárias e estratégia de rollback. O piloto de `homolog` deve permanecer com sua configuração independente.
4. Definir a janela, responsável de acompanhamento, baseline dos Repasses, limites de atraso da fila e critérios de suspensão. Medir latência, locks e armazenamento em uma sincronização representativa antes de habilitar captura em produção.
5. Condicionar qualquer ativação ou aplicação produtiva à autorização do Product Owner. Prever interrupção do consumidor e desativação do gatilho como reversão inicial, preservando os fatos gravados para análise.
