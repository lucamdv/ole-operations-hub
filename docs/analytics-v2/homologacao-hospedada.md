# Homologação hospedada do Analytics 2.0

## Destino e proteção

- Repositório `lucamdv/ole-operations-hub`, branch `feat/analytics-v2`, projeto Vercel `olexcockpit`.
- A proteção Vercel Authentication está habilitada para o Preview. Nenhum domínio, projeto ou plano adicional foi contratado.
- As duas URLs, `VITE_SUPABASE_URL` e `SUPABASE_URL`, foram conferidas pelo valor. Ambas apontam ao projeto OleCockpit. O Auth é compartilhado. O contexto operacional de Preview usa `homolog`, com mutações de identidade e schedulers bloqueados.
- O primeiro commit remoto desta etapa bloqueou temporariamente o deploy automático da branch até confirmar as quatro substituições de configuração exclusivas de Preview. Os destinos de auditoria, extração, correção e sincronização externa foram desabilitados nesta branch. O workflow principal e as variáveis de Production ficaram fora da operação.
- O catálogo revelou apenas identidades admin no projeto compartilhado. A publicação requer a jornada do admin existente e a negação anônima. Os ensaios anteriores com outros papéis ficam registrados como evidência histórica.

## Estrutura e dados

O catálogo confirma os seeds sintéticos em `homolog`. As tabelas de expectativa mensal e posições de carteira e a rotina de emissão original ainda estão ausentes nesse schema. Foi preparada uma migration de escopo exclusivo `homolog`, com SHA-256 `9dda24458f1fb0414932cdc5bebcbcc4e110b13b8d1695487f4520fa7a3411b8`. A revisão automática recusou a instalação por envolver DDL persistente e permissões em um projeto compartilhado. A instalação exige autorização explícita para essa alteração em `homolog`.

O refresco do Analytics utiliza a consulta de status que já existe no shell. Revisões de sincronização bem-sucedida, parcial ou com mudanças confirmadas invalidam apenas Analytics e KPIs de operação. A verificação usa revisões repetidas, parcial seguido de recuperação e consulta ativa. O histórico financeiro conserva a primeira posição. Não se deduz permanência, encerramento ou recuperação por identidade a partir de totais agregados.

A consulta somente leitura confirmou o universo do manifesto original. A reconciliação de LTV comparou o SQL independente e o algoritmo candidato sobre a mesma fotografia pseudonimizada. As duas cadeias aprovadas no G31 ficaram independentes. A configuração server-side `ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION` precisa ser confirmada na futura janela de ativação para reproduzir essa evidência. Totais reais e referências de exceções permanecem fora do Git.

Os hashes já comprovados de Repasses e do Mapa permanecem como referência. A evidência de dados reais cobre o fallback materializado no banco. A comparação com a resposta viva da Olé depende de uma credencial de leitura disponível para a sessão. O comparativo de galeria inclui somente evidências sintéticas.

## Checklist para aprovação

- [x] Projeto, branch, proteção de acesso, URLs efetivas configuradas e isolamento de webhook.
- [x] Inventário e classificação dos 19 módulos.
- [x] Reconciliação real do LTV com controle em centavos e G31.
- [x] Validação do manifesto e ensaio do executor produtivo em PostgreSQL descartável.
- [ ] Autorizar separadamente e aplicar as estruturas de `homolog` necessárias às capturas hospedadas.
- [ ] Validar a sessão de um admin autorizado e a negação anônima no Preview existente.
- [ ] Validar sincronização controlada com captura no destino hospedado.
- [ ] Confirmar configuração documental de Production, janela, operador e autorização produtiva.

[Matriz final](auditoria-modulos.md) · [Executor](emissao-original.md) · [Runbook](runbook-publicacao.md)
