# Sprint 0 — Papéis e superfícies de Analytics

As colunas indicam o efeito do código e das políticas documentadas para uma sessão válida. A prova de acesso efetivo requer contas autorizadas dos três papéis em Preview isolado.

| Superfície atual | Anônimo | admin | manager | user | Evidência |
| --- | --- | --- | --- | --- | --- |
| Rota Analytics e Comparar | Rota de autenticação | Autenticado | Autenticado | Autenticado | Rota pai chama `supabase.auth.getUser`. |
| Agregados do Analytics | Sessão exigida | Escopo atual | Escopo atual | Escopo atual | `requireSupabaseAuth` e fachada administrativa com schema operacional por ambiente. |
| Apólices e proposta já exibida | Sessão exigida | Escopo atual | Escopo atual | Escopo atual | Listagem e detalhe usam a mesma fronteira de autenticação. |
| Comparações nomeadas e PDF atual | Rota autenticada | Disponível na rota | Disponível na rota | Disponível na rota | Estado e geração existentes no navegador. |
| Administração de identidade | Recusado | Escopo produtivo | Recusado | Recusado | `assertAdmin` consulta o próprio papel sob RLS. A operação exige contexto produtivo. |
| RLS e grants das fontes | Conferir PostgREST | Conferir PostgREST | Conferir PostgREST | Conferir PostgREST | Catálogo confirmou RLS. Grants de tabela não provam acesso efetivo. A fachada administrativa depende das guardas do servidor. |

## Capacidades novas

Preservar os acessos atuais na transição. Definir separadamente acesso à área, agregados, detalhes, apólice, exportação de agregados, exportação de registros, relatório e dados sensíveis. Comparar a distribuição proposta com as três sessões reais antes de alterar qualquer privilégio. A Visão Geral usa os agregados da rota existente.

Em execução, verificar navegação, chamada direta, outro escopo, reabertura de comparações, exportação e revogação. Esta etapa mantém os papéis, grants e políticas vigentes.

A suíte do PostgreSQL 17.5 descartável passou em 32 verificações, incluindo RLS, ACL, negação de acesso anônimo e de identidades sem atribuição, isolamento entre escopos e preservação das tabelas e do Auth sintético de produção. A prova em Preview ainda exige sessões autorizadas dos três papéis.

## Expectativa inicial de recebimentos

A leitura da comparação usa a mesma sessão e o mesmo escopo dos agregados atuais. O registro prospectivo usa a verificação de admin existente, com escopo `homolog` em desenvolvimento ou Preview. No banco, o papel de serviço pode ler e inserir somente na tabela adicional. Os papéis anônimo e autenticado ficam sem acesso direto a essa tabela. A migration descarta privilégios padrão da relação recém-criada e concede apenas as operações necessárias. Os ensaios de RLS e ACL usam papéis sintéticos em PostgreSQL descartável.

## Exploração e posições da carteira

Tabelas de exploração e exportações novas usam agregados já autorizados e os filtros do painel. As quatro capacidades continuam distintas: leitura, detalhamento agregado, exportação e captura. Nenhum papel vigente ganhou acesso direto às relações prospectivas. A captura de posição da carteira usa a mesma verificação de admin e guarda de ambiente da previsão mensal. A relação nova está restrita a `homolog`.
