# Data original de emissão

## Origem oficial e datas dos endossos

O cliente usa `https://api.sistemaexcelsior.com.br`. `EXCELSIOR_SERVICES_BASE_URL` tem prioridade e `EXCELSIOR_CONTRACTS_BASE_URL` continua como alias. Uma configuração com a origem descontinuada resolve para a origem oficial. Configurações deliberadas de isolamento seguem apontando para o destino configurado. Login, listagem, contrato e detalhe de emissão usam a mesma origem HTTPS, com Bearer após o login. A qualificação verifica cobrança aberta, quitada e individual separadamente. Valide também o tráfego do runtime da Vercel antes de promover o código.

A data do original `000000` continua em `endorsements.data_emissao_original`. A migration `20261217120000_analytics_endorsement_issuance.sql` propõe a coluna `endorsements.data_emissao_documento` para os demais documentos. As duas colunas têm precisão de microssegundos. A normalização usa o envelope do próprio documento. O callback envia as datas de endossos por lote a uma RPC, com a chave da apólice e o sequencial de cada documento. Um lote repetido conserva o resultado. Um conflito fica na trilha e preserva a data anterior. A recuperação não precisa reaplicar a proposta nem o consolidado da apólice.

A sincronização existente identifica linhas sem data. Usa o instante explícito do envelope documental já armazenado ou consulta o detalhe oficial quando essa evidência falta. O Volume de Emissões e o TMP usam a data documental comprovada. Os cálculos de Repasses, a classificação contratual, a competência de quitação e os métodos de cobrança têm suas fontes próprias.

Para uma futura janela autorizada, confira primeiro a estrutura de emissão original em cada schema. Instale a estrutura de endossos antes de disponibilizar o código desta revisão. O backfill de originais e sua reversão seletiva continuam usando o executor e o manifesto exclusivos de `000000`. O registro de endossos ocorre pelo fluxo de sincronização já existente, sem agendamento adicional.

## Captura do original

O motor transporta os instantes corroboráveis de listagem e detalhe antes de escolher `proposta`. O callback valida o campo explícito do lote direto e as datas documentais do original no formato agrupado legado. Horários com offset são normalizados em UTC sem reduzir microssegundos. O mês analítico usa America/Fortaleza. A fonte histórica de datas do Repasse continua independente dessa projeção.

A migration adiciona `endorsements.data_emissao_original timestamptz(6)`, anulável e restrita ao sequencial `000000`. A observação registra lote e candidatos em tabela restrita. Sob bloqueio da linha original, valores diferentes são registrados como conflito e o atual é preservado. A sincronia de um endosso posterior e a ausência de data em outro lote não alteram o campo.

Se o original já estiver registrado sem data, a sincronização direta pode recuperar o metadado em um lote próprio usando listagem e detalhe. A recuperação segue o mesmo controle de conflitos e preserva a proposta vigente. Essa via cobre uma falha transitória de gravação e permite detectar a disponibilização posterior da data.

## Backfill em PostgreSQL descartável

O manifesto privado verifica chave documental, SHA-256 da chave e igualdade de detalhe e listagem. A cobertura por fonte e a reconciliação ficam no relatório privado, junto ao manifesto. O ensaio de escrita usa fixtures sintéticas.

1. Provisione o PostgreSQL descartável no loopback com os schemas espelhados e aplique a migration nesse destino.
2. Prepare um manifesto JSON no formato `{"version":1,"entries":[{"numero_apolice":"<chave original>","numero_endosso":"000000","data_emissao_original":"2026-04-01T01:15:12.123456Z","source":"api-dual"}]}`. Use `legacy-and-api` quando houver confirmação histórica adicional.
3. Aponte `ANALYTICS_BACKFILL_DB_URL` para o banco descartável com `127.0.0.1` e porta explícita. O script usa o módulo `pg` ou a entrada indicada em `ANALYTICS_BACKFILL_PG_DRIVER`. Execute `node scripts/backfill-original-emission.mjs <manifesto> dry-run`.
4. Conferidos os totais, habilite `ANALYTICS_BACKFILL_LOCAL_WRITE=1` para o ensaio isolado e execute o mesmo comando com `apply`. O identificador do lote é estável. A saída tem contagens de operações e impressão digital do manifesto.
5. Execute `rollback` com o mesmo manifesto para reverter apenas preenchimentos daquele lote. A guarda preserva alterações ou confirmações posteriores. Use `dry-run` novamente para verificar a posição.

A operação padrão continua restrita a `homolog` no loopback.

## Executor produtivo preparado

O modo explícito `--production` exige destino direto `db.<projeto>.supabase.co:5432/postgres`, TLS com validação de hostname e CA do projeto. O operador informa o projeto e o schema `public`. A credencial PostgreSQL permanece no ambiente privado do processo. O executor recusa instâncias de pooler, queries na URL e destinos divergentes.

Variáveis da janela aprovada:

| Variável | Finalidade |
| --- | --- |
| `ANALYTICS_BACKFILL_PROJECT_REF` e `ANALYTICS_BACKFILL_SCHEMA` | Identificação explícita do projeto e de `public`. |
| `ANALYTICS_BACKFILL_PRODUCTION_DB_URL` e `ANALYTICS_BACKFILL_CA_FILE` | Conexão direta privada e certificado da instância. |
| `ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT` | SHA-256 canônico do manifesto aprovado. O lote deve derivar dele. |
| `ANALYTICS_BACKFILL_DRY_RUN_FINGERPRINT` | Fingerprint da leitura revisada para a aplicação. Mudanças na posição interrompem o lote. |
| `ANALYTICS_BACKFILL_AUTHORIZATION` | Aplicação usa `apply:<projeto>:public:<lote>:<manifesto>:<dry-run>`. Reversão usa `rollback:<projeto>:public:<lote>:<manifesto>`. |
| `ANALYTICS_BACKFILL_PG_DRIVER` | Entrada absoluta de uma instalação privada e auditada do driver `pg`, caso o módulo não esteja disponível no checkout. |

Os comandos seguem `node scripts/backfill-original-emission.mjs <manifesto> <modo> --production`. O dry-run usa transação somente leitura. A aplicação e a reversão são transacionais, com bloqueio do lote, espera limitada e reconciliação por original. Uma reaplicação precisa de nova posição revisada se a anterior mudou. O registro de rollback só reverte uma data preenchida pelo lote que permaneça sem confirmação posterior. A janela produtiva aguarda aprovação do Product Owner.

## Backlog de fonte

- Validar `identificador_parcela` e vínculos de predecessor e sucessor em amostra focal. Conferir a identidade documental separadamente da econômica e do pagamento.
- Comparar situações e metadados de contrato em fotografias correspondentes.
- Confirmar unidade, natureza e relações de campos financeiros adicionais, prorrogações e motivos de cancelamento. Manter a composição documental em USD e a investigação de quitações encerrada.

[Homologação](homologacao.md) · [Rastreabilidade](rastreabilidade.md)
