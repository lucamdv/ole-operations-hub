# Retomada após a auditoria de integridade

O candidato registra a emissão original em uma coluna própria e usa essa fonte no Volume de Emissões. A trilha de observações e o manifesto permitem recuperar datas seletivamente. O ensaio de escrita usa dados sintéticos em PostgreSQL descartável. [Emissão original e backfill](emissao-original.md)

## Decisões e módulos

| Decisão operacional ou de produto | Aplicação e evidência |
| --- | --- |
| 19 módulos e DP-02 revogada | Sete financeiros, oito de carteira e quatro operacionais. A Saúde Financeira continua na Visão Geral e resolve comparações salvas. CAC saiu do catálogo. |
| DP-01 | LTV acumula o prêmio bruto efetivamente pago em USD pelo segurado. Atribuição corroborada no original e no histórico, com cobertura de conciliação visível. |
| DP-03 e DP-04 | Risco atual por segurado. Primeiro pagamento efetivo no histórico disponível para aquisição e coorte. Encerramento efetivo, recuperação e permanência exigem trilha contratual. |
| CPF no backend | Validação de dígitos, tratamento de conflito, filtro de apólices antes da deduplicação. Apenas agregados chegam à tabela, exportação e apresentação. |
| DP-05 | Expectativa congelada, posição atual, realização e risco mantêm suas populações. A validação de novas competências depende das posições certificadas. |
| DP-06 | Heatmap de agregados municipais publicáveis, inclusive municípios vizinhos no recorte local. A exploração intramunicipal continua condicionada à fonte segura. |
| DP-07 e DP-09 | Composição documental em USD continua sendo a fonte de valores analíticos. |
| DP-08 | As três perspectivas de beneficiários usam seus próprios denominadores e critérios de cobertura. |
| DP-10 a DP-21 | Layout, comparações nomeadas, exportação, apresentação, atualização e autorização preservam seus contratos. As novas visualizações registram tabelas no mesmo mecanismo. |
| DP-22 | A situação padrão por módulo permanece. O perfil por segurado deduplica no recorte efetivo. |
| RN-01 a RN-13 | G31 preserva duas obrigações. Uma transferência comprovada preserva uma entrada de caixa, o valor e a competência original conhecida. As quitações históricas sobrevivem ao cancelamento. |

A [matriz dos 19 módulos](rastreabilidade.md) detalha a cobertura de cada painel. Ficam condicionadas à fonte as séries de retenção, churn e permanência, posições anteriores à primeira observação certificada, composição financeira por cobertura quando a atribuição não estiver demonstrada e a cobertura intramunicipal. Os demais campos Olé aguardam validação focal no [backlog](emissao-original.md#backlog-de-fonte).

## Evidências e proteção

A revisão usou Superpowers para TDD e revisão de código, Analyze Data Quality para a reconciliação dos arquivos e Frontend Design, Apple Design e UI/UX Pro Max para manter hierarquia, controles próximos aos gráficos e adaptação mobile. A comparação programática de Repasses usa as mesmas fixtures antes e depois, com uma data original adicional no candidato. Guardas de fonte cobrem o componente de Repasses, o Mapa e o fluxo de cobrança.

- A suíte integrada executou 516 testes, com zero falhas e zero casos ignorados.
- PostgreSQL descartável confirmou a migration nos dois schemas, precisão de microssegundos, permissões, dry-run, aplicação idempotente, reversão e concorrência em duas sessões.
- Os resultados de Repasses Excelsior e do Mapa coincidiram com o baseline `72a1574` na comparação de seis competências e quatro abas.
- O ensaio visual com dados sintéticos cobriu desktop e mobile. A autenticação integrada com os três papéis ficou pendente. O banco da stack descartável Supabase permaneceu `unhealthy` e o gateway não ficou disponível para o teste.

## Checklist de publicação

- [x] Revisar, em modo leitura, as chaves originais e a evidência disponível do manifesto.
- [x] Ensaiar migration, escrita, repetição, reversão, grants e corrida em PostgreSQL descartável.
- [x] Confirmar resultados protegidos do Repasse e do Mapa na mesma fixture.
- [ ] Conferir o deployment de homologação com destino verificado e sessões dos três papéis.
- [ ] Aprovar o manifesto privado, a janela de publicação, o procedimento de reversão e a ordem entre migration e código.
- [ ] Autorizar explicitamente aplicação e backfill em produção após a homologação.

[Homologação](homologacao.md) · [Contratos](contratos.md) · [Permissões](permissoes.md)
