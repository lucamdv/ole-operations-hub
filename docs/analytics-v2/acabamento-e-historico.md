# Analytics 2.0 — Acabamento e histórico prospectivo

Base `438921193031b0ffd746152071379fb44f13c154`. Escopo restrito às melhorias de leitura, à demonstração comparável e ao piloto de histórico da branch `feat/analytics-v2`.

## Apresentação

- A Visão Geral usa tendências somente com observações da mesma população. O minigráfico de caixa usa recebimentos datados e reconciliados com o total exibido.
- O Financeiro aproxima controles e contexto, mostra valores em USD e reúne o detalhamento opcional da previsão em áreas expansíveis. Quando há valores fora da população congelada, a ponte distingue as categorias conciliadas ou sinaliza a diferença entre os recortes.
- A Carteira separa posições certificadas de posições sem comparabilidade comprovada. As linhas respeitam datas sem captura, mudanças de população e mudanças na régua de inadimplência.
- O cabeçalho mobile é mais compacto e os controles interativos ganham transparência, contorno e foco visível. Os estilos de acabamento dos gráficos excluem Repasses Excelsior. O Mapa de Repasses conserva sua implementação.

## Evidência demonstrativa

Na captura mista anterior, a posição corrente somava 40 apólices ativas demonstrativas e 10 fixtures locais. A queda exibida vinha da diferença entre as posições históricas de 40 e 9. A posição de 9 pertencia a outra etapa de QA. Comparar essas posições induzia uma leitura incorreta da demonstração.

Na série demonstrativa isolada, a carteira atual tem 40 ativas, quatro suspensas e quatro canceladas. As duas posições sintéticas comparáveis têm 36 e 40 ativas. O caixa de novembro e a realização da população prevista são de USD 4.142,00. Na antiga captura mista, USD 75,00 de uma quitação sintética fora da população prevista explicavam integralmente a diferença para USD 4.217,00. A mesma apuração retornou USD 2.206,00 de perda de elegibilidade na população prevista, fora do caixa recebido.

A revisão financeira focal manteve os seis casos em análise. A referência documental dos endossos C foi conferida. A evidência preservada das descrições dos possíveis A sucessores é insuficiente para identificar o pagamento transferido. O quadro individual com os identificadores e as limitações está no artefato privado de homologação.

## Aceite

- [Histórico prospectivo e ativação futura](historico-prospectivo.md).
- [Permissões e isolamento das identidades de QA](qa-auth-isolado.md).
- [Runbook de publicação e reversão](runbook-publicacao.md).

O Preview protegido, a inspeção visual pelo Product Owner, a verificação admin hospedada e a aprovação produtiva são etapas distintas. A migration prospectiva desta rodada destina-se ao ensaio isolado. A habilitação produtiva depende de desenho de DDL, autorização e fonte efetiva devidamente comprovada.
