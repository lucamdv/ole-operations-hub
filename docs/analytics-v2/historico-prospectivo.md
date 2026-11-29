# Proposta de histórico prospectivo

Implementação piloto para homologação isolada. A trilha começa na primeira observação certificada. O histórico anterior permanece com cobertura desconhecida.

## Origem e cadência

Usar a conclusão das sincronizações atuais de apólices e cobranças. O ponto de integração é a finalização do `policy_sync_runs`, depois de persistir as duas vias. Registrar uma tarefa de captura com chave por schema e execução, na mesma transação que confirma a conclusão. Consumir a tarefa na execução vigente após o commit. A execução seguinte também drena as tarefas pendentes. Um timeout no Analytics não deve repetir nem desfazer a sincronização operacional. A origem mantém sua cadência sem novo agendamento.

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
- Congelar a expectativa com a população comprovada no último dia civil do mês anterior quando as obrigações conciliam integralmente e o valor dispensa estimativas de renovação. Nas demais competências, a primeira captura certificada traz a data real e a indicação de abertura ou captura tardia. As execuções seguintes atualizam a projeção revisada e o realizado.
- Se a cadência atual não produzir execução certificada no dia ou no mês, manter a lacuna e exibi-la no painel de qualidade. A ação administrativa serve para recuperação observada no dia atual. A atualização da interface continua sendo uma releitura e não é gatilho de escrita.

## Privacidade, volume e aceite

Armazenar apenas pseudônimos, chaves internas e evidências mínimas. Ler e gravar por fachada server-side com papel restrito, métricas agregadas e supressão de grupos pequenos. A chave HMAC fica no gerenciador de segredos e a rotação usa versão explícita sem trocar a identidade histórica silenciosamente. Pseudônimos permanecem dados protegidos. A política de retenção e os acessos precisam de aprovação.

Em um exemplo de 100 apólices, uma linha de base e 1% de mudanças por dia resultam em cerca de 465 linhas no primeiro ano. A estimativa de 0,5 a 1 KB por linha, incluindo índices, fica abaixo de 0,5 MB. Com duas mudanças por apólice por mês, são cerca de 2.500 linhas e até 2,5 MB. Somar 365 posições diárias e 12 previsões. A 500 obrigações por previsão e 150–300 bytes por membro, o conteúdo mensal acrescentaria aproximadamente 0,9–1,8 MB por ano. Medir `pg_total_relation_size` na homologação após um ensaio antes de dimensionar produção.

A aprovação deve definir a fonte da data efetiva, a política de chaves e retenção e o critério de completude por métrica. O ensaio pré-produção deve exercitar concorrência entre as duas vias, retries, captura após indisponibilidade, meia-noite em Fortaleza, duplicatas, perda da última apólice e recuperação da coorte.

## Operação do piloto

- A migration `20261129164116_analytics_prospective_history.sql` opera no schema `homolog`. A fila e as três tabelas de evidências têm RLS e o acesso passa pelas funções específicas do servidor. A finalização operacional insere a tarefa em sua transação. Uma falha local na fila preserva a conclusão operacional e registra o código SQLSTATE para investigação.
- O consumidor requer `ANALYTICS_HISTORY_ENABLED=1` e `ANALYTICS_HISTORY_HMAC_KEY` com pelo menos 32 bytes, exclusiva do ambiente e armazenada em segredo. A aplicação recusa a captura em runtime de produção. O caminho de leitura continua aceitando o histórico legado, cuja população permanece sem certificação de comparabilidade quando falta o identificador metodológico.
- A captura só usa uma revisão terminal certificada. Um lease impede trabalho concorrente na mesma revisão e pode ser recuperado. A confirmação revalida a origem antes de gravar posição, trilha e previsão na mesma transação. Revisões substituídas, parciais ou com retries esgotados preservam seu motivo de lacuna.
- A trilha registra a origem na revisão e usa a mesma classificação de situação e as mesmas regras financeiras do painel. Sem fonte efetiva corroborada, mantém a data efetiva vazia. O leitor retorna ao navegador posições agregadas e indicadores de cobertura.

## Gate de publicação

1. Revisar o Preview, a galeria e as evidências de permissões e concorrência. Validar a sessão admin no Preview com uma identidade autorizada.
2. Formalizar fonte da data contratual efetiva, política de retenção e custódia da chave. Validar a trilha e a cobertura por coorte com dados autorizados. Lacunas continuam identificadas até haver fonte suficiente.
3. Aprovar separadamente o desenho da migration produtiva, alterações de privilégios estritamente necessárias e estratégia de rollback. O piloto de `homolog` deve permanecer com sua configuração independente.
4. Definir a janela, responsável de acompanhamento, baseline dos Repasses, limites de atraso da fila e critérios de suspensão. Medir latência, locks e armazenamento em uma sincronização representativa antes de habilitar captura em produção.
5. Condicionar qualquer ativação ou aplicação produtiva à autorização do Product Owner. Prever interrupção do consumidor e desativação do gatilho como reversão inicial, preservando os fatos gravados para análise.
