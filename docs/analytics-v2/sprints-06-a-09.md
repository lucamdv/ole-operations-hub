# Sprints 6 a 9 do Analytics 2.0

## Sprint 6 · Operacional

| Módulo | Implementação | Limite e critério para avançar |
| --- | --- | --- |
| Volume de Emissões | Documento original e endossos A de fatura, A de correção, B, C e D. Granularidade mensal, trimestral ou anual. A data documental precisa estar disponível. | As categorias sem registros no recorte ficam fora da série. Documentos sem data verificável ficam sinalizados. |
| Reincidência de Erros | Período, tipo e categoria. O histórico anterior ao recorte confirma reincidência. Apólice, tipo e endosso deduplicam achados, preservando exceções da auditoria. | A cobertura parcial permanece sinalizada. O total do recorte deduplica ocorrências que podem reaparecer em diferentes pontos. |
| Taxa de Inconsistências | Usa reprovadas divididas pelas apólices efetivamente processadas nas execuções elegíveis. Com filtros, o numerador conta apólices com achados correspondentes. | Um contrato auditado duas vezes ocupa duas unidades de execução. A taxa com filtros exclui execuções cujo detalhamento não reconcilia com o total de reprovadas. |
| Correções por Apólice | Histograma por faixa de correção e período, com opção de segmentação pela situação atual. | A situação atual segmenta a carteira e não reconstitui a situação da data de um endosso. Motivo estruturado ainda depende da origem. |

A consulta de verificação usou agregados somente leitura de execuções armazenadas. O denominador e a correspondência do detalhamento foram verificados nas execuções elegíveis do recorte investigado. As lacunas de data, detalhamento e falha técnica têm tratamento explícito. O Analytics consulta os resultados armazenados. Os motores de auditoria, cobrança e emissão permanecem sob os seus fluxos existentes.

Arquivos centrais da sprint são `analytics-operational.functions.ts`, `operational-audit.ts`, `operational-audit.server.ts`, `operational-emissions.ts` e os respectivos painéis. A suíte operacional cobre execução parcial, falha técnica, cobertura inconciliável, filtros, deduplicação, exceções, calendário civil e exportação dos agregados do recorte.

## Sprint 7 · Exploração e personalização

O navegador guarda ordem e visibilidade por usuário e permite reordenar por arraste ou botões. A configuração inicial pode ser restaurada. A área Comparar mantém as comparações nomeadas existentes. O usuário pode duplicar um painel com período ou situação contratual ajustável, mantendo os dois recortes independentes.

Os painéis podem ser expandidos individualmente. O usuário escolhe os gráficos da apresentação e navega pela seleção. Os relatórios PDF usam os painéis selecionados. As opções dos painéis exportam PNG, SVG e PDF. Os painéis com tabela de agregados oferecem inspeção do recorte e Excel. As tabelas exibem os mesmos valores e a mesma base usada no gráfico. O SVG exportado inclui `foreignObject` e destina-se a visualizadores que renderizam HTML incorporado.

O detalhamento disponível é agregado. As tabelas e exportações introduzidas nesta etapa não usam identificadores de apólices, endereços ou coordenadas individuais. O mapa mantém as supressões existentes. A disponibilidade de uma tabela específica depende do contrato de cada painel. A personalização é local ao navegador atual, sem sincronização entre dispositivos.

Arquivos centrais da sprint são `layout-controls.tsx`, `layout-preferences.ts`, `use-analytics-layout.ts`, `panel-tools.tsx`, `analytics-data-table.tsx`, `export-charts.ts` e a rota Comparar.

## Sprint 8 · Insights e atualização

Os avisos determinísticos destacam saldo recuperável conciliável, resultados parciais e lacunas que impedem atribuir valores ao histórico. A data de consulta mostra quando o painel recebeu dados. A data de referência de cada cálculo permanece na métrica. A atualização manual e a revalidação no acesso consultam o Analytics. Revalidações após os fluxos de sincronização existentes invalidam apenas as caches correspondentes.

Arquivos centrais são `data-signals.ts`, `use-analytics.ts`, `use-audit.ts`, `use-policies.ts` e a rota Analytics. Nenhuma explicação de causalidade ou meta foi adicionada.

## Posições efetivas e dependências históricas

A migration adicional cria `homolog.analytics_portfolio_positions`. Um administrador pode registrar a posição do dia no ambiente de homologação. O primeiro registro diário é imutável, com prazo de atraso e data civil de Fortaleza armazenados. O serviço tem leitura e INSERT nas colunas necessárias, e as sessões comuns leem somente os agregados pela fronteira de autorização existente. Um ensaio descartável verificou INSERT, unicidade, rejeição de retroatividade, integridade do denominador, bloqueio de UPDATE e DELETE e preservação da tabela pública sintética.

A carteira ativa aparece por posição efetiva. A inadimplência mantém a carteira ativa no denominador. Quando a cobertura identificável de cobrança é parcial, a interface mostra o contingente observado e deixa a taxa vazia. O histórico começa com a primeira captura disponível. Retenção, churn e cohorts exigem identidade estável do cliente e trilha efetiva de aquisição e transições. Posições agregadas preservam a evolução do volume, mas não demonstram mudanças individuais.

O histórico em USD continua apoiado pelas quitações conciliadas da premiação bruta. LTV por cliente depende de identidade validada entre apólices e de cobertura histórica suficiente. As perspectivas Excelsior e combinada exigem atribuição econômica comprovada ao cliente e ao pagamento. CAC contratual depende da base de aquisição e da regra de atribuição; CAC efetivo depende da fonte do custo incorrido. O funil e o histórico de recebimentos permanecem disponíveis dentro da cobertura demonstrada.

## Sprint 9 · Preparação da homologação

A matriz de permissões existente inclui a captura prospectiva restrita ao administrador e ao ambiente de homologação. Os testes de banco descartável e regressão local usam dados sintéticos. A verificação real das fontes de auditoria e beneficiários se limita às agregações de leitura. Capturas do navegador com fixtures demonstram apresentação, responsividade e interações. Uma prova em Preview exige validar o host efetivo do servidor, o host do bundle e a resolução de schema antes de conectar dados de teste.

A sequência para homologação está em [Homologação](homologacao.md). O estado dos 20 módulos e das 22 decisões permanece na [matriz de rastreabilidade](rastreabilidade.md).

## Validação visual e rastreabilidade

Apple Design guiou a abertura progressiva dos controles, foco e apresentação. Frontend Design e UI/UX Pro Max orientaram densidade, contraste, adaptação de filtros e estados de dados. Analyze Data Quality e Design KPIs orientaram os denominadores e a distinção entre ausência, incompletude e cobertura comprovada. Superpowers guiou a execução incremental, testes focados, investigação de falhas e verificação de resultados.

A revisão local encontrou excesso de espaço quando a taxa de inconsistências tem apenas um período apurado. A tela agora usa uma leitura compacta nesse caso. Nos demais recortes, mantém a série. A revisão do navegador conferiu tabela de exploração, apresentação e os quatro formatos de arquivo. A evidência visual usa dados sintéticos. As malhas públicas do IBGE são as mesmas usadas pelo painel.

A [matriz](rastreabilidade.md) registra as dependências de cada módulo. O protocolo [Homologação](homologacao.md) diferencia ACL em PostgreSQL descartável, autenticação Supabase em ambiente isolado e verificação de runtime no Preview. O PR de homologação depende de um destino isolado confirmado.

## Evidência local de 27/11/2026

| Verificação | Resultado |
| --- | --- |
| Suite estática com banco descartável obrigatório | 504 passaram, sem falhas ou omissões |
| Regressão focada de Analytics e das relações prospectivas | 59 passaram, sem falhas ou omissões |
| Typecheck e lint | Typecheck aprovado. Lint com 24 avisos e zero erros. |
| Build e smokes | Build Vite/Nitro gerado. Os cinco smokes em loopback passaram, incluindo as rejeições de callbacks e do scheduler sem autorização. O build relatou aviso de tamanho em bundles. |
| Navegador com dados sintéticos | 14 capturas em 1366×768 e 390×844, com escopos operacionais, tabela, apresentação, histórico, Teresina e Timon e curva de recebimentos. |
| Downloads no navegador | Excel, SVG, PNG e PDF baixados e formato verificado. |
| Fontes reais | Consultas agregadas somente leitura para cobertura de auditoria, relação entre executadas e reprovadas e divergências de propostas e endossos. |
| Supabase Auth local | Ensaio preparado. O gateway local aguardava a disponibilização da imagem PostgreSQL exigida pela CLI, e a verificação de readiness expirou. |
| Preview e homologação | Pendentes a confirmação de destino isolado e a execução com sessões admin, manager e user. |

As capturas e os logs sanitizados ficam na pasta de saída local do ensaio. Os ensaios de ACL em banco descartável e as capturas com fixtures não substituem a verificação hospedada. O [protocolo](homologacao.md) contém o procedimento de retomada, as superfícies a verificar e o critério de isolamento.
