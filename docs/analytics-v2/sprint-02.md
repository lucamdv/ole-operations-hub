# Sprint 2 — Financeiro

## Parcela por documento

O Financeiro ganhou duas visões da posição atual, Funil de cobrança e Inadimplência por faixa de atraso. O servidor usa as parcelas deduplicadas dentro do documento e retorna somente contagens por dia de vencimento e faixa. Os novos painéis recebem o período geral e permitem fixar períodos próprios. Ambos também aparecem no catálogo da comparação existente, que usa os mesmos agregados.

- Funil em barras horizontais, com estados exclusivos e unidade declarada. Vencimentos no dia de referência ainda estão em A vencer. Aberta vencida entra em atraso ou inadimplência pelo limite existente do Cockpit.
- Faixas em dias corridos desde o vencimento. O total das quatro faixas equivale à soma de atrasadas e inadimplentes no mesmo período. A situação contratual atual da apólice fica fora dessa metodologia.
- A auditoria real confirmou emissões ativas com parcelas abertas ou com quitação total. Emissões canceladas saem da base. Parcial, estados desconhecidos, inconsistência de quitação e datas inválidas ficam fora das contagens e têm indicador de cobertura.
- A data civil de quitação usa Fortaleza. A posição permanece atual quando o usuário filtra o vencimento para meses anteriores. A auditoria agregada dos estados e datas fica em [consulta somente leitura](auditoria-cobranca.sql). Os totais reais estão na evidência privada.

## Limites e rastreabilidade

Funil e faixas entregam a unidade documental. Filtros de cobertura e situação de cobrança e perspectivas por contrato e USD ficam pendentes. A chave documental permite contar registros. A mesma obrigação econômica pode aparecer sob endossos distintos e precisa de reconciliação antes de somar valores ou estimar recebimentos. A previsão e a evolução histórica dependem de vínculo, reversões, agenda e estado efetivo no fechamento. [Identidade financeira](identidade-obrigacoes.md) · [Previsão](metodologia-previsao.md)

As RN-10 e RN-11 acrescentaram uma contagem de parcelas em aberto sem possibilidade de pagamento pela situação atual da apólice. A nova informação acompanha os mesmos filtros do painel e a área exportável. A contagem documental conserva os registros e sua unidade. [Regras operacionais](regras-operacionais.md) · [Auditoria de grupos](grupos-multidocumento.md)

O contrato atual do prêmio e os Repasses Excelsior continuam operando a partir de seus pipelines. As perspectivas adicionais de Composição do Prêmio continuam pendentes de evidência. [Contratos](contratos.md) · [20 módulos e 22 decisões](rastreabilidade.md)

Os arquivos funcionais ficam no agregador, em `documentary-collection.ts`, no catálogo, no dashboard e no teste existente de Analytics. Superpowers orientou TDD, investigação da data e revisão dos limites. Apple Design, Frontend Design e UI/UX Pro Max foram aplicados na reutilização de controles contextuais, tipografia, responsividade e foco. Barras compactas com contagens explícitas seguem os critérios das skills de BI e visualização.

## Revisão e início da carteira

A revisão independente confirmou o isolamento do Repasse e identificou que o PDF da comparação capturava o card sem o selo externo de período. Os dois painéis passaram a indicar o intervalo efetivo, inclusive recortes de um dia, dentro da área capturada.

A auditoria somente leitura de beneficiários confirmou o caminho por cobertura, identificadores de origem presentes e repetidos dentro da mesma apólice, participação total de 100% nas coberturas com beneficiários e um limite em USD positivo representado como texto em cada uma dessas coberturas. A semântica do tipo de limite, a identidade entre apólices e a normalização das variações de parentesco seguem em análise. A avaliação quantitativa fica fora do Git.

A ocupação está registrada em texto no recorte. Não foi identificado código de seis dígitos no campo observado nem uma apólice com mais de um texto profissional. A normalização e a unidade de segurado distinto seguem em aberto.

## Verificação

Playwright conferiu os componentes reais com dados sintéticos em 1366 × 768 e 390 × 844, com regressão dos filtros da Sprint 1. A suíte reconciliou a soma das faixas e os totais do funil, filtrou um único dia, preservou o outro painel e confirmou o período no card exportável. A inspeção visual detectou sobreposição do controle externo no mobile. O layout agora dá linhas próprias ao controle e ao card, com prova de separação vertical e ausência de overflow horizontal. As capturas locais foram revisadas, incluindo o recorte de um dia.

A regressão final passou em 345 verificações com PostgreSQL 17.5 descartável, sem falhas e sem testes omitidos. Typecheck, build cliente/SSR/Nitro/PWA e cinco smoke tests em loopback passaram. O lint manteve 24 avisos preexistentes e zero erros. A conferência com `652bae8` confirmou a igualdade dos trechos protegidos de renderização, tooltip e cálculo dos Repasses, além de ausência de mudanças em fontes, regras e estilos compartilhados.

## Verificação das regras operacionais

Os 30 cenários de caracterização e 12 regressões adicionais passaram com fixtures sintéticas. A revisão independente identificou casos de valor divergente em correção quitada, quitação potencialmente duplicada em versões intermediárias e conflitos de causa e risco no mesmo dia. As correções preservam os motivos de pendência e a cobertura. Os mesmos testes guardam Repasses e os motores operacionais por hash do baseline.

Playwright conferiu os novos rodapés em 1366 × 768 e 390 × 844, com totais independentes e sem sobreposição. Apple Design, Frontend Design e UI/UX Pro Max orientaram a posição do aviso junto ao total e sua legibilidade. Superpowers orientou os testes e a revisão. As skills de BI e Supabase orientaram a cobertura, o grão e as consultas agregadas somente leitura.

A regressão final com PostgreSQL descartável passou em 387 verificações, sem falhas ou omissões. Typecheck, build cliente/SSR/Nitro/PWA e cinco smoke tests locais passaram. O lint geral manteve 24 avisos preexistentes e zero erros, com nova verificação focada do reconciliador após a última correção.

## Revisão de RN-03 e RN-08

G31 esclareceu que duas cadeias comprovadas podem ter as mesmas características documentais. O reconciliador preserva as duas obrigações e avalia a identidade dos pagamentos separadamente. Uma transferência comprovada conserva o valor original e usa a competência de origem quando disponível. A data de baixa da sucessora fica na trilha documental.

Previsão e inadimplência passaram a consumir a posição reconciliada em testes. A previsão mantém a fotografia imutável, e cada cálculo produz cobertura própria. A revisão verificou que evidências conflitantes do mesmo pagamento mantêm ambas as cadeias em revisão. Uma divergência entre vencimento e elegibilidade impede a projeção de recuperação até confirmação. Recebimentos mensais e LTV realizado omitem pagamentos com competência original desconhecida e contabilizam essa lacuna.

O caso confirmado e a conferência independente das datas estão no [relatório de reconciliação](grupos-multidocumento.md). A aplicação de totais reais depende de fonte com cobertura para os elos, identidade e competência de pagamento, posição efetiva da carteira e agenda de renovação. O LTV acrescenta a necessidade de identidade de cliente comprovada.

A regressão final executou 398 verificações com PostgreSQL descartável, incluindo 53 verificações focadas nas regras e guardas. Typecheck, build e cinco smoke tests locais passaram. O lint geral registrou os 24 avisos preexistentes e zero erros. Os motores operacionais e os Repasses passaram nas guardas do baseline.

## Consolidação e integração

- O agregador autenticado do Analytics lê os textos reconhecidos nos endossos A e valida cada alvo de um C anterior compatível. A sucessora confirmada representa a obrigação vigente. G31 fica com duas cadeias. A evidência operacional complementar é lida somente no servidor. [Cadeias e limitações](grupos-multidocumento.md)
- O painel Previsão e recebimentos mostra valores regulares e em risco por vencimento, a agenda esperada e a série de caixa confirmado. A primeira baixa comprovada define competência. O acumulado integral pode incluir quitação sem mês comprovado. A série temporal mostra cobertura e usa seu próprio recorte.
- O Financeiro registra o saldo recuperável reconciliado da posição atual, com unidade USD e cobertura. As faixas documentais e os filtros existentes continuam disponíveis. Cálculos históricos de inadimplência ainda exigem posição efetiva em cada data.
- Agenda e caixa têm dependências próprias. A agenda usa períodos observados, continuidade de cobertura, padrões da própria apólice e preço corroborado. Exceções preservam seu registro efetivo e ficam fora do aprendizado de vencimento. [Metodologia da previsão](metodologia-previsao.md) · [Exceções](excecoes-financeiras.md)
- A expectativa é imutável no cálculo. A primeira gravação central prospectiva por fechamento ainda exige instalação em ambiente autorizado. A composição do prêmio contratual segue disponível e as demais perspectivas continuam rastreadas no contrato.

Foram mantidas as guardas de Repasses e motores. A possível sobreposição dos Repasses permanece em [relatório separado](observacao-repasses.md).

A revisão independente reproduziu cinco lacunas com fixtures sintéticas. O leitor agora exige correspondência do valor em USD também para parcelas abertas e confirma a parcela nas duas propostas antes de usar o vínculo documental como financeiro. Sucessora aberta com estado anterior desconhecido, alvos conflitantes em C e sinais explícitos de estorno ficam em revisão. Cada lacuna tem um teste específico.

A regressão dessa consolidação passou em 452 verificações com PostgreSQL 17.5 descartável, sem falhas ou omissões. Typecheck, build cliente/SSR/Nitro/PWA e cinco smoke tests em loopback passaram. O lint manteve os 24 avisos preexistentes. Playwright usou dados sintéticos para verificar o painel Financeiro em desktop e mobile, a independência dos recortes e a região exportável. A auditoria de origem foi agregada e somente leitura. O teste de ponta a ponta com sessão autenticada e fonte de homologação segue pendente.

## Continuidade do Financeiro

- RN-09 valida valor e vencimento de cada documento. A sucessora pode alterar ambos. A origem teve nova auditoria agregada dos estados e valores das duas versões. A divergência localizada na versão aberta já substituída fica registrada e a sucessora só contribui com valor comprovado no próprio documento. [Reconciliação](grupos-multidocumento.md)
- A expectativa inicial tem persistência prospectiva preparada em migration aditiva exclusiva de `homolog`. Admin captura o mês corrente mediante ação explícita. A chave mensal conserva o primeiro registro e a data vem do servidor e do banco. A comparação exibe expectativa inicial, previsão revisada e caixa confirmado, com cobertura e data visíveis. [Metodologia](metodologia-previsao.md)
- Funil e faixas passam pela reconciliação na posição atual. O servidor recorta vencimentos antes de classificar. Os controles alternam entre obrigações, contratos distintos e USD. O saldo recuperável tem cobertura própria. [Contratos](contratos.md)
- A captura inicial guarda agregados. A curva esperada por data e a comparação por coorte de obrigações dependem de detalhes contemporâneos da posição. A evolução histórica exige estados efetivos auditáveis. A composição do prêmio continua com a visão contratada.

O código desta etapa está nos leitores, no agregador autenticado, nos painéis Financeiros e na migration de expectativa. A confirmação complementar de G31 usa variáveis privadas específicas de cada ambiente.

Superpowers orientou TDD e revisão de integridade. Analyze Data Quality, Design KPIs e Supabase orientaram a separação das fontes, o grão e a verificação da migration. Apple Design, Frontend Design e UI/UX Pro Max orientaram a comparação por barras mensais, os controles de unidade e a leitura em viewport estreita.

A regressão final passou em 481 verificações, inclusive os ensaios com PostgreSQL 17.5 descartável, sem falhas ou omissões. O typecheck e o build cliente, SSR, Nitro e PWA passaram. O lint manteve os 24 avisos preexistentes e cinco smoke tests passaram em loopback. As guardas confirmaram a igualdade dos trechos protegidos de Repasses e dos motores operacionais. As capturas sintéticas de 1366 × 768 e 390 × 844 registram a comparação mensal, as lacunas explícitas de expectativa e o funil em USD.
