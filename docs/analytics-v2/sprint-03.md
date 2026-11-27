# Sprint 3 — Carteira

## Relações de beneficiários

O módulo reúne duas perspectivas da posição atual na aba Carteira. O ranking de beneficiários usa a unidade de beneficiário identificado por apólice. O ranking de apólices usa todas as apólices elegíveis como denominador e permite que cada apólice participe de várias categorias. O painel informa cobertura, quantidade e percentual, e oferece explicação metodológica sob demanda.

DP-22 inicia o painel com apólices ativas e mantém o recorte local junto ao gráfico. O catálogo de comparação usa o mesmo painel e o PDF captura o recorte, a data de referência, os dois rankings e as notas de cobertura. Salvar a comparação conserva a seleção contratual em uso, inclusive a seleção vazia e o recorte herdado do rascunho.

Apple Design, Frontend Design e UI/UX Pro Max orientaram o uso dos controles contextuais existentes, dos estados de foco e do layout que empilha os rankings em espaços estreitos. Contagens e percentuais rotulados seguem os critérios de visualização de BI. A metodologia e os testes sintéticos registram denominadores, categorias não reconhecidas, cobertura incompleta e identidade deduplicada. [Metodologia de beneficiários](metodologia-beneficiarios.md)

## Verificação e pendências

- A regressão focada executou 106 verificações, incluindo os testes sintéticos de identidade, cobertura, escopo, privacidade, comparação e exportação. As guardas preservaram o cálculo e a renderização protegida dos Repasses Excelsior e os motores operacionais.
- Playwright validou o painel real com dados sintéticos em 1366 × 768 e 390 × 844. A verificação cobriu os dois denominadores, a área exportável, a alteração do recorte para incluir suspensas no mobile e a ausência de rolagem horizontal.
- As Condições Gerais e a Nota Técnica Atuarial fornecidas confirmaram a regra de rateio. O painel ganhou capital em USD por cobertura de morte, restrito a limites e percentuais comprovados na proposta registrada. A auditoria verificou a estrutura da fonte em modo somente leitura. [Metodologia](metodologia-beneficiarios.md)
- A consulta agregada de `id_pessoa_origem` confirmou preenchimento no recorte e não encontrou a mesma chave em múltiplas apólices. Esse recorte é insuficiente para validar estabilidade entre contratos. A idade continua com unidade de apólice e a distribuição definitiva por segurado permanece pendente. A consulta não leu CPF. [Auditoria de completude](auditoria-completude.sql) · [Módulos do Analytics](rastreabilidade.md)

## Perfil e distribuição

A Carteira ganhou Distribuição de Profissões, refinamentos na Situação das Apólices e na Distribuição Etária. O ranking usa unidade de apólice, busca, opções de Top e cobertura. A normalização utiliza a CBO e aliases controlados. Termos de origem sem correspondência e conflitos ficam identificados sem transmitir texto livre. O recorte de início de vigência em Profissões usa meses completos e a situação contratual da posição atual.

A Situação das Apólices mantém as três opções no padrão. Idade e profissões usam Ativas como padrão. Datas de nascimento, propostas e chaves individuais ficam no servidor. A amostra de eventos técnicos não comprovou uma trilha temporal de situação contratual para Evolução da Carteira Ativa.

Os componentes e agregadores da Carteira são compartilhados pela comparação. Os arquivos de metodologia descrevem limites, denominadores e testes de cada perspectiva. [Carteira](metodologia-carteira.md) · [Beneficiários](metodologia-beneficiarios.md)

A revisão usou Superpowers, Apple Design, Frontend Design, UI/UX Pro Max, Analyze Data Quality e Design KPIs. A skill PDF orientou a leitura das cláusulas de capital e rateio. Playwright conferiu a distribuição contratual, a idade em percentual com faixa selecionada, a busca de profissões e a seleção de cobertura de capital em 1366 × 768 e 390 × 844, com fixtures sintéticas e sem rolagem horizontal. A suíte final executou 481 verificações e a fonte das coberturas foi conferida por consultas reais agregadas. A sessão autenticada de homologação segue pendente.
