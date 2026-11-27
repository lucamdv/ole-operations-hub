# Inteligência Geográfica

O mapa parte do Brasil por UF e abre a malha municipal da UF selecionada. O recorte de município mostra a fronteira, a população residente e o agregado da perspectiva selecionada quando publicável. A posição contratual começa em Ativas. O filtro DP-22 se aplica às métricas da carteira, inclusive no ranking e na navegação por teclado. A população residente tem sua própria referência.

## Métricas da posição atual

| Perspectiva | Fonte e elegibilidade |
| --- | --- |
| Capital segurado | Soma parcial dos limites máximos de apólice comprovados em USD. O campo `policies.proposta.limite_maximo_apolice` fornece um limite por apólice. Os valores das coberturas e os endossos ficam fora da soma. |
| Quantidade de apólices | Contagem de apólices distintas da posição corrente no território reconhecido. |
| Taxa de inadimplência | Apólices ativas classificadas como `INADIMPLENTE`, divididas pela base ativa classificada. A taxa fica vazia quando a seleção exclui Ativas ou quando a solicitação usa limiar diferente da configuração canônica de 10 dias. A restrição evita inferência por diferença entre limiares. |
| Quantidade de segurados | A deduplicação entre apólices aguarda evidência da identidade transversal no contrato da fonte ou em repetição confirmada. |
| Prêmio mensal | Aguarda contrato de composição e periodicidade em USD para comparação de apólices mensais e anuais. |
| Valor inadimplente | Aguarda atribuição ao território no servidor a partir de saldo por obrigação já conciliado. |
| Sinistralidade | Aguarda fonte conciliada de sinistros e denominador de exposição. |
| População residente | Estimativa do IBGE com referência em 01/07/2026 e revisão de 29/10/2026. [Planilha IBGE](https://ftp.ibge.gov.br/Estimativas_de_Populacao/Estimativas_2026/POP2026_20261029.ods) |

Histórico e recorte por cobertura dependem de posição efetiva e de metodologia de limites por cobertura. O mapa de calor intramunicipal aguarda uma fonte espacial agregada e validada. A cartografia municipal usa apenas limites públicos. Não há envio de endereços a terceiros, captura de coordenadas de residentes ou associação do mapa a apólices individuais.

## Território e privacidade

O servidor lê `partes[].enderecos` somente quando há uma única parte de papel `SEGURADO`. Dá prioridade ao endereço residencial. Um país explícito deve identificar o Brasil. A UF precisa corresponder a um código, sigla ou nome do IBGE. O município deve corresponder a um nome inequívoco na mesma UF. Se houver divergência de municípios reconhecidos na mesma UF, o registro só contribui no nível da UF. UF ambígua ou desconhecida fica fora dos resultados territoriais.

Cada célula precisa reunir ao menos cinco CPFs válidos distintos como evidência conservadora de diversidade. Verificar os dígitos não comprova identidade transversal da população, que continua fora das métricas publicadas. O CPF é lido somente em memória no servidor. A taxa exige a mesma diversidade no numerador e no complemento. Uma situação com base territorial abaixo do limiar bloqueia a publicação também nas combinações que a incluam. Quando a diferença entre o total superior e as áreas publicáveis deixaria um residual pequeno, a área publicável de menor base também é suprimida. Uma UF suprimida mantém seus municípios suprimidos nessa situação e métrica.

O JSON inclui apenas a referência, os códigos IBGE e valores numéricos autorizados por máscara contratual. Dados ausentes e suprimidos usam a mesma indicação visual. As mesmas células alimentam o mapa, a dica de leitura e o ranking. O limiar e a cobertura em uma base autenticada ainda exigem homologação antes de publicação. A supressão complementar cobre esta posição e estes recortes. A avaliação de privacidade também deve considerar divulgações sucessivas e cruzamentos com outras fontes.

## Arquivos públicos

As formas foram derivadas da API Malhas v4 do IBGE em 26/11/2026, no formato GeoJSON com qualidade mínima. O recorte nacional contém as 27 UFs. Os recortes por UF contêm 5.571 códigos municipais, incluindo Brasília, Fernando de Noronha e Boa Esperança do Norte. A ferramenta de geração valida a correspondência entre códigos da malha, catálogo e estimativas. A projeção cilíndrica equivalente usa paralelo padrão de 15° S e meridiano central de 54° W. [API Malhas do IBGE](https://servicodados.ibge.gov.br/api/docs/malhas?versao=4) · [Malha Municipal do IBGE](https://www.ibge.gov.br/geociencias/organizacao-do-territorio/malhas-territoriais/15774-malhas.html)

O aplicativo carrega somente a malha correspondente à navegação em arquivos da própria origem, sem token, geocodificação, dependência cartográfica adicional ou serviço de tiles. O SVG nativo atende à escala nacional e municipal, ao mapa coroplético, à captura do painel e a navegação por teclado. MapLibre GL JS foi avaliado como opção para tiles, camadas raster e heatmaps. A malha distribuída é pequena e a fonte agregada para essas camadas não existe nesta entrega. [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/)

Para reproduzir os arquivos, disponibilize um diretório local com os seguintes downloads públicos e execute `py -3 scripts/generate-analytics-geography.py <diretório>`.

| Arquivo de entrada | Origem |
| --- | --- |
| `v4-BR.json` | [Brasil com subdivisão UF](https://servicodados.ibge.gov.br/api/v4/malhas/paises/BR?formato=application%2Fvnd.geo%2Bjson&qualidade=minima&intrarregiao=UF) |
| `v4-<UF>.json` | `/api/v4/malhas/estados/<código IBGE da UF>` com os parâmetros `formato=application%2Fvnd.geo%2Bjson&qualidade=minima&intrarregiao=municipio`. [Exemplo Ceará](https://servicodados.ibge.gov.br/api/v4/malhas/estados/23?formato=application%2Fvnd.geo%2Bjson&qualidade=minima&intrarregiao=municipio) |
| `municipios.json` | [API Localidades do IBGE](https://servicodados.ibge.gov.br/api/v1/localidades/municipios) |
| `pop2026.ods` | [Estimativa revisada de 2026](https://ftp.ibge.gov.br/Estimativas_de_Populacao/Estimativas_2026/POP2026_20261029.ods) |

As habilidades Apple Design, Frontend Design e UI/UX Pro Max orientaram navegação territorial, hierarquia e interação. Analyze Data Quality e Design KPIs foram usadas na revisão de fontes, abrangência e denominadores. Superpowers orientou casos sintéticos de segurança por diferença e a verificação da integração.
