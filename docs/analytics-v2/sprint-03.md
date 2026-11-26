# Sprint 3 — Carteira

## Relações de beneficiários

O módulo reúne duas perspectivas da posição atual na aba Carteira. O ranking de beneficiários usa a unidade de beneficiário identificado por apólice. O ranking de apólices usa todas as apólices elegíveis como denominador e permite que cada apólice participe de várias categorias. O painel informa cobertura, quantidade e percentual, e oferece explicação metodológica sob demanda.

DP-22 inicia o painel com apólices ativas e mantém o recorte local junto ao gráfico. O catálogo de comparação usa o mesmo painel e o PDF captura o recorte, a data de referência, os dois rankings e as notas de cobertura. Salvar a comparação conserva a seleção contratual em uso, inclusive a seleção vazia e o recorte herdado do rascunho.

Apple Design, Frontend Design e UI/UX Pro Max orientaram o uso dos controles contextuais existentes, dos estados de foco e do layout que empilha os rankings em espaços estreitos. Contagens e percentuais rotulados seguem os critérios de visualização de BI. A metodologia e os testes sintéticos registram denominadores, categorias não reconhecidas, cobertura incompleta e identidade deduplicada. [Metodologia de beneficiários](metodologia-beneficiarios.md)

## Verificação e pendências

- A regressão focada executou 106 verificações, incluindo os testes sintéticos de identidade, cobertura, escopo, privacidade, comparação e exportação. As guardas preservaram o cálculo e a renderização protegida dos Repasses Excelsior e os motores operacionais.
- Playwright validou o painel real com dados sintéticos em 1366 × 768 e 390 × 844. A verificação cobriu os dois denominadores, a área exportável, a alteração do recorte para incluir suspensas no mobile e a ausência de rolagem horizontal.
- A perspectiva de capital segurado aguarda Condições Gerais e Nota Técnica Atuarial para validar participação, aplicabilidade e limites compartilhados.
- A consulta agregada de `id_pessoa_origem` confirmou preenchimento no recorte e não encontrou a mesma chave em múltiplas apólices. Esse recorte é insuficiente para validar estabilidade entre contratos. A idade continua com unidade de apólice e a distribuição definitiva por segurado permanece pendente. A consulta não leu CPF. [Auditoria de completude](auditoria-completude.sql) · [Módulos do Analytics](rastreabilidade.md)
