# Sprint 4 — Inteligência Geográfica

O painel de Carteira usa navegação Brasil, Estado e Cidade, busca por território e malhas oficiais do IBGE servidas pelo próprio aplicativo. A malha municipal é carregada quando o usuário entra em uma UF. A população de referência territorial e as métricas da carteira têm fontes e unidades explícitas.

O capital registrado em USD, a distribuição de apólices e a inadimplência operacional com limiar canônico são calculados na origem. A seleção DP-22 usa combinações autorizadas pelo controle de supressão e suas complementares. A resposta geográfica entrega células agregadas com códigos territoriais, sem documentos, endereços ou coordenadas individuais. Os controles de navegação e a busca funcionam por teclado.

As perspectivas de prêmio, sinistros e segurados distintos dependem de fontes suficientes. A visão Cidade localiza e amplia o município. O heatmap de áreas internas depende de fonte intramunicipal segura e anonimização verificável. [Metodologia de Geografia](metodologia-geografia.md) · [Rastreabilidade](rastreabilidade.md)

Os arquivos ficam no agregador geográfico, nos componentes de mapa e navegação, no catálogo territorial, nas malhas `public/analytics-geography` e nos testes de escopo e privacidade.

Playwright verificou os três níveis, busca, zoom, retorno pela navegação e ausência de rolagem horizontal em 1366 × 768 e 390 × 844. As capturas usam malhas e população oficiais com dados sintéticos da carteira. Os testes de domínio cobrem combinações DP-22, supressão complementar e exclusão de identificadores da resposta. A validação autenticada com fontes operacionais segue pendente. [Skills e reprodução das fontes](metodologia-geografia.md)
