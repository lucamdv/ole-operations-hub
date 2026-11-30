# Sprint 0 — Destinos do Cockpit Olé

| Camada | Destino esperado | Evidência obtida |
| --- | --- | --- |
| Vercel Production | Projeto Cockpit Olé, origem oficial e `main` | Deployment READY para o commit de baseline. Os bundles públicos de autenticação apontam para a origem HTTPS do Supabase documentado. |
| Vercel Preview | Mesmo projeto, target Preview | Deployments anteriores READY. Metadados das URLs genéricas abrangem ambos os targets. Há override em uma branch legada específica. |
| Operação produtiva | OleCockpit, `public` | Catálogo remoto e documentação ENV concordam. O resolvedor do servidor usa `public` apenas em Production no modo produtivo. |
| Homologação | `homolog` e modo de teste | Schema presente no catálogo. Resolvedor força homologação em Preview e desenvolvimento. |
| Desenvolvimento deste checkout | Aplicação local e base descartável explicitamente identificada em ensaios com escrita | Checkout tem somente `.env.example`. |

O `project_id` na raiz de `supabase/config.toml` é um identificador da stack local. A referência do projeto hospedado é um destino separado, escolhido no vínculo remoto. O checkout não tem `supabase/.temp/project-ref`, `.env.local` ou URLs Supabase carregadas no shell verificado. Isso explica por que os identificadores diferentes não determinam o destino da aplicação. [Configuração local da CLI](https://supabase.com/docs/guides/local-development/cli/config) · [Seleção de destino local ou hospedado](https://supabase.com/docs/guides/local-development/local-and-hosted-projects)

O runtime usa `SUPABASE_URL` no servidor e `VITE_SUPABASE_URL` no bundle. As consultas aos metadados Vercel confirmaram os alvos configurados. A URL efetiva do servidor ficou indisponível. Falta a confirmação em execução do futuro Preview da branch de Analytics.

Antes de qualquer escrita remota, conferir projeto, host e schema do destino efetivo. Este checkout permanece sem vínculo remoto. Ensaios locais com escrita exigem base descartável. A auditoria executou somente SELECTs agregados. O trabalho permanece local.

O ensaio de migração e isolamento ocorreu em PostgreSQL 17.5 descartável, com objetos e identidades sintéticos. Passaram 32 verificações; os dados sintéticos de produção e Auth permaneceram idênticos. A URL de runtime e os papéis reais do futuro Preview continuam aguardando verificação.

## Confirmações documentais privadas

O Analytics aceita um JSON server-side no formato `[{ "policyNumber": "...", "predecessorNumber": "000001", "successorNumber": "000005" }]`. Use uma variável por ambiente. `ANALYTICS_APPROVED_REPLACEMENTS_DEVELOPMENT` usa somente fixtures do banco local. `ANALYTICS_APPROVED_REPLACEMENTS_PREVIEW` contém somente chaves do ambiente de homologação. `ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION` fica restrita à configuração privada de Production e à ativação autorizada. Variáveis de ambientes diferentes e a chave genérica anteriormente usada em ensaios não são lidas.

O campo opcional `cancellationNumber` fixa o número do endosso C conferido no dossiê do caso. Use-o para elos revisados com os três documentos identificados, inclusive quando a reemissão foi registrada antes do C. O leitor exige um único documento de cancelamento compatível para o alvo original. A lista privada da fotografia auditada inclui a confirmação já existente de G31. Preserve as entradas vigentes ao preparar a configuração de cada ambiente.

Configure o valor no armazenamento protegido do ambiente que executa o servidor. A chave deve permanecer fora do Git, do bundle, das variáveis `VITE_` e de logs. Um JSON inválido, uma sucessora repetida ou um predecessor posterior invalida o conjunto. O reconhecimento de G31 continua condicionado ao endosso C correspondente no banco do próprio ambiente. Nenhuma configuração remota foi alterada nesta etapa.
