# Qualificação da candidata Analytics 2.0

Base de continuidade `8123398` e `8309741`. A aplicação produtiva continua sujeita à aprovação expressa.

## Infraestrutura e isolamento

O Docker Desktop respondeu com Engine 29.8.0, oito CPUs e aproximadamente 7,7 GiB. A inicialização fria original da imagem PostgreSQL 17.6 excedeu a janela da CLI enquanto ainda executava o bootstrap por socket Unix. A mensagem transitória sobre o papel `postgres` apareceu durante essa fase. Ainda não havia listener TCP, gateway ou migrations do Cockpit.

Na pasta descartável, aumentar `[db].health_timeout` permitiu ao banco finalizar o bootstrap. O Docker mediu cinco sondas consecutivas com sucesso, `pg_isready` e uma consulta no loopback passaram. A CLI 2.115.0 permaneceu após essa fase sem iniciar as migrations nem o gateway. O ensaio isolado usou o mesmo PostgreSQL saudável, GoTrue, PostgREST e um gateway limitado ao loopback. Nenhum projeto externo foi vinculado.

As migrations foram aplicadas na cópia descartável. Ficaram fora apenas o agendamento de cobrança já desativado na cópia e as quatro políticas de anexos do calendário, pois Storage não integra o ensaio. Confirmou-se a presença da rotina de reconciliação e a ausência de jobs. URLs e chaves do cliente e do servidor do ensaio pertencem ao mesmo loopback. Os serviços Auth e REST responderam pelas rotas locais.

| Papel sintético | Sessão e Analytics | Próprio papel via PostgREST | Acesso direto à trilha de emissão | Controle de captura | Exportações no navegador |
| --- | --- | --- | --- | --- | --- |
| admin | Confirmados | Confirmado | Negado, SQLSTATE `42501` | Visível | PNG, SVG, Excel e PDF |
| manager | Confirmados | Confirmado | Negado, SQLSTATE `42501` | Ausente | Excel |
| user | Confirmados | Confirmado | Negado, SQLSTATE `42501` | Ausente | Excel |

O callback HTTP do artefato compilado confirmou criação sintética sem data, recuperação posterior com precisão integral, divergência em payload legado e ausência da apólice em `public`.

A preparação do navegador usou o preset Nitro `node-server` local, com as mesmas origens de Auth e REST. A rota de login e oito bundles responderam HTTP 200. O navegador sem sessão foi encaminhado de Analytics para a autenticação.

O admin gravou uma posição de carteira. A chamada direta do mesmo endpoint foi recusada para manager e user. O banco permaneceu com uma única posição após as duas tentativas. Os cenários no navegador também confirmaram mudança nos dados ao selecionar a situação contratual, persistência e restauração da seleção, reordenação e ocultação do layout, drill-down, expansão, navegação na apresentação, atualização manual consultando o backend e reabertura de comparação nomeada.

## Cobertura funcional e dados

- **LTV.** Total, média, segurados e pagamentos reconciliados. A distribuição corresponde a faixas do acumulado e o detalhamento permanece agregado. A série oferece total datado acumulado e recebido por competência. A comparação usa pagamentos datados.
- **Retenção e coortes.** Risco atual e denominador datado. A matriz usa a população de aquisição observada e separa mês futuro, mês sem evidência e zero certificado. Os valores de retenção e recuperação reais dependem de trilha efetiva.
- **Geografia.** Coroplético por polígonos e intensidade por marcas posicionadas na malha pública do IBGE. O tamanho da marca acompanha o valor agregado publicável. Sem marcadores de segurados ou exploração abaixo da granularidade disponível.
- **Repasses.** A série e as quatro abas do Mapa produziram hashes idênticos ao baseline `72a1574` para os mesmos dados projetados. A verificação inclui uma coluna aditiva de emissão na entrada candidata. O ensaio do Mapa cobre o fallback de banco. A fusão com a fonte Olé ao vivo permanece coberta por testes de regressão sintéticos.

A fotografia real foi produzida por consulta somente leitura. A projeção substituiu as chaves e excluiu documentos de identidade, propostas integrais, nomes e endereços. A fotografia, o SQL executado, as contagens produtivas, as competências e o resultado completo da comparação ficam fora do Git. A reconciliação independente comprova população contratual, CPF com dígito válido, originais documentais e quitações observadas. Presença de chaves territoriais e de beneficiários indica disponibilidade técnica. A validação semântica exige normalização, elegibilidade e os denominadores de cada módulo. Quitações observadas também não equivalem ao LTV reconciliado.

## Verificações automatizadas e design

A suíte estática com banco obrigatório passou em 519 casos, sem falhas ou casos ignorados. Typecheck, lint e build foram executados. O lint registrou 24 avisos e zero erros. Os novos casos cobrem o acumulado datado do LTV, as faixas, a ausência de CPF no retorno, a matriz de coortes e a escala do modo geográfico por intensidade. A comparação dos Repasses manteve os mesmos hashes na série e na planilha projetadas.

Superpowers guiou a investigação, os testes em vermelho e verde e a verificação do candidato. Analyze Data Quality guiou a reconciliação por unidade e o registro das lacunas. Frontend Design, Apple Design e UI/UX Pro Max orientaram as referências de foco, a navegação por teclado, os cartões sem altura forçada e os controles compactos. Os arquivos de evidência usam fixtures sintéticas e ficam na pasta de resultados da homologação.

O Playwright verificou o filtro contratual no mobile, a igualdade do valor de LTV no cartão e na tabela, a comparação de competências, a navegação territorial pelo teclado e a mudança entre coroplético e intensidade. O teste de 390 px confirmou que somente a matriz de coortes rola horizontalmente. Os rótulos acessíveis das células futuras permanecem associados às próprias células.

O ensaio autenticado produziu 38 capturas para os 19 módulos, em 1366 × 900 e 390 × 844. As seis capturas complementares exercitam dados controlados que não pertencem aos seeds de isolamento. Uma captura de um estado vazio demonstra o tratamento da ausência de evidência daquele recorte.

## Critérios para aprovação

- [x] Evidência de migração e rollback da emissão original em banco descartável.
- [x] Comparação de Repasses e do Mapa no recorte sintético e na fotografia minimizada do banco.
- [x] Inventário dos 20 módulos, requisitos condicionados e cobertura transversal, incluindo o [TMP](tempo-medio-pagamento.md).
- [x] Validar o TMP nas três perspectivas, em desktop, notebook, tablet e mobile. Conferir filtros, preferências por conta, comparação, apresentação e exportação. O ensaio isolado verificou os três papéis e a atualização do TMP após uma sincronização sintética.
- [ ] Antes da publicação, rever a cobertura produtiva de Aquisição. O cálculo inicial permanece parcial enquanto a emissão de origem não estiver disponível. A conferência de dados e a autorização para preencher a coluna de emissão original seguem o runbook.
- [x] Conferir as sessões ponta a ponta com admin, manager e user, bloqueio de leitura direta da trilha e exportações nas três sessões.
- [x] Validar criação autorizada, recusa direta nos demais papéis, filtros, preferências, comparação nomeada, apresentação e atualização manual no ambiente isolado.
- [ ] Conferir a atualização automática em sincronia de homologação, os recortes condicionados à fonte e o destino efetivo da candidata em homologação hospedada.
- [ ] Confirmar a disponibilidade e o recorte dos indicadores financeiros e temporais antes da apresentação de cifras operacionais.
- [ ] Confirmar destino da candidata, manifesto atualizado, executor de produção e plano de reversão.
- [ ] Obter aprovação expressa para a janela produtiva.

[Matriz individual](auditoria-modulos.md) · [Runbook de publicação](runbook-publicacao.md) · [Protocolo de homologação](homologacao.md)
