# Sprint 0 — Baseline de dados e escopo contratual DP-22

A revisão posterior qualificou a chave de cobrança por documento e distinguiu substituições não reconciliadas. Registrou também a matriz atual de papéis e a evidência de produção e homologação disponível. [Identidades](identidade-obrigacoes.md) · [Permissões](permissoes.md) · [Ambientes](ambientes.md)

A auditoria complementar das RN-01 a RN-13 juntou as parcelas aos payloads e aos endossos C. Distinguiu divergências entre situação da cobrança e cancelamento documental de uma colisão sem causa confirmada. Os identificadores de origem e auxiliar foram localizados e testados quanto a repetição. As datas civis de quitação conflitantes permanecem pendentes. [Relatório de reconciliação](grupos-multidocumento.md)

Baseline do repositório e do domínio oficial no commit `652bae8f87a23a0ceb8697374c2d9854b8b9e5d9`. Trabalho local na branch `feat/analytics-v2`.

## Auditoria da posição atual

O denominador é o total de apólices de cada linha. As células indicam quantas apólices tinham pelo menos um valor preenchido no caminho avaliado. A medição cobre presença. Validade, estabilidade de identidade, distribuição das participações e cobertura histórica exigem verificações próprias.

### Produção, somente leitura

O relatório privado da Sprint 0 contém os totais reconciliados de ativas, suspensas, canceladas e carteira total, além da completude por campo e da cobertura da cobrança. Os valores operacionais ficaram fora do histórico versionado. A auditoria preserva a carteira ativa como referência de perfil.

### Homologação, fixtures existentes

| Situação | Apólices | Profissão | Parentesco | Participação | UF | Município | Nascimento | Vigência | ID do segurado |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Ativa | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 4 | 4 |
| Suspensa | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 1 |
| Cancelada | 2 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 2 |
| Total | 7 | 0 | 0 | 0 | 0 | 0 | 0 | 7 | 7 |

### Método e limites

O SQL somente leitura reconstrói a posição contratual com os sinais de resilição e suspensão, a cadeia documental e a evidência de cobrança. O resultado apresenta só totais. A auditoria produtiva também conferiu os casos de cadeia documental sem motivo explícito. Os totais reconciliados e o resultado dessa conferência estão no relatório privado. Validar com fixtures os casos de substituição, duplicidade e inconsistência antes de reutilizar essa lógica em histórico. [Consulta agregada](auditoria-completude.sql)

Profissão usa `itens[].dados_item.ocupacao`. Parentesco e participação usam `itens[].coberturas[].beneficiarios[]`. UF, município e nascimento usam a parte de papel SEGURADO. A auditoria conta presença por apólice e preserva denominadores separados. Ela não publica valores de campos, endereços, nomes ou números de apólices. A identidade de pessoa precisa vir de fonte estável. Os UUIDs gerados pelo tradutor de apresentação são inadequados para deduplicar observações analíticas.

## Inventário preliminar de permissões

| Superfície | Evidência atual | Proposta ou bloqueio |
| --- | --- | --- |
| Rotas Analytics e Comparar | A rota pai valida a sessão. O código lido não condiciona a entrada a `admin`, `manager` ou `user`. | Preservada. Validar com uma sessão autorizada de cada papel. |
| Agregador legado | `requireSupabaseAuth` e cliente administrativo com escopo operacional. A lógica inspecionada não decide por papel. | Sem mudança de middleware, RLS ou grants. |
| Prêmio por cobertura | A listagem e `getPolicyByNumero` já permitem aos mesmos usuários autenticados consultar os dados de prêmio nas propostas, sem limitar a situação contratual. | As partições DP-22 retornam agregados sob a mesma fronteira. A verificação de papéis em runtime permanece pendente. |
| Comparações nomeadas e PDF existentes | Persistência local e operação no navegador para a sessão da rota. | Preservados. O novo filtro acompanha o painel. |
| Tabelas operacionais | Catálogo confirmou RLS em apólices, endossos, cobranças e auditorias. Grants de tabela e acesso efetivo pelo PostgREST são verificações distintas. | Medir autorização efetiva por papel antes de aprovar qualquer matriz nova. |
| Drill-down, exportação de registros, sensibilidade e relatórios | Capacidade nova a validar contra os papéis e as políticas originais. | Bloqueados para mudanças de permissão. Sem alteração de privilégios nesta fatia. |

O runtime roteia Production em modo produtivo a `public`, e Preview, desenvolvimento e modo de teste a `homolog`. O ID em `supabase/config.toml` identifica a stack local. A auditoria consultou o projeto `OleCockpit`, confirmado pelo catálogo, pela documentação e pelo bundle de Production. A URL efetiva do servidor no futuro Preview ainda precisa de verificação antes de escrita. A etapa executou somente consultas. [Evidências de ambiente](ambientes.md)

## Alterações e validação

- Contrato, PRD, critérios de aceite e [matriz dos 20 módulos e das 22 decisões](rastreabilidade.md) atualizados.
- Escopo independente de Situação das Apólices, Distribuição Etária e Prêmio contratado no Analytics atual e na comparação existente. API legada manteve o campo de prêmio de ativas e acrescentou partições por situação.
- Arquivos funcionais em `src/lib/analytics`, no agregador do Analytics, nos componentes de gráficos e na rota Comparar. Novos testes em `tests/analytics-contract-scope.test.mjs`.
- Superpowers orientou isolamento, TDD, revisão e verificação. Apple Design, Frontend Design e UI/UX Pro Max orientaram a revelação progressiva, o foco e alvos de toque. `analyze-data-quality` e `design-kpis` orientaram a separação entre presença, validade e unidade do denominador. As skills de visualização do plugin oficial `build-web-data-visualization` 0.1.21, revisão `5fd93af4`, foram verificadas para os critérios de gráfico e acessibilidade. `design-kpis` e `analyze-data-quality` foram instaladas a partir de `openai/plugins@981b02c0c44058b595f3b4180002c3ae3c806d40`.
- Prévio em leitura, 37 testes unitários passaram em memória e sete asserções adicionais de roteamento passaram. Após o RED observado, a suíte focada no checkout passou 32 testes, incluindo as primeiras regressões DP-22, cálculos de Repasses, cobrança e classificação.
- No checkout, `npm run ci` terminou com 329 testes estáticos aprovados, um optativo omitido, typecheck concluído e lint com zero erros. O build compilou cliente, SSR, Nitro e PWA. O primeiro build no sandbox bloqueou a criação do cache descartável do Nitro. A repetição local concluiu.
- Os cinco smoke tests também passaram no build local, com servidor escutando exclusivamente em loopback.
- A validação visual usou os três componentes reais, estilos do Cockpit e dados sintéticos em Chromium. Passaram as oito seleções, independência entre painéis, recarga da seleção vazia, restauração, prêmio de suspensas, foco por teclado e salvamento e reabertura da configuração de comparação. Capturas em 1280×850 e 390×844 ficaram no diretório privado de evidências. O filtro respeitou movimento reduzido e ficou sem overflow global em 390×844.
- A revisão independente comparou com a baseline o trecho integral de `RepasseChart` e seu tooltip, o bloco de derivação financeira e a ausência de diff nas regras, fontes e estilos compartilhados de Repasses.
