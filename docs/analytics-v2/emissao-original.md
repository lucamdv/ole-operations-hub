# Data original de emissão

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

A CLI restringe a operação a `homolog` no loopback. Produção exige autorização e procedimento de aplicação próprios após aprovação do checklist.

## Backlog de fonte

- Validar `identificador_parcela` e vínculos de predecessor e sucessor em amostra focal. Conferir a identidade documental separadamente da econômica e do pagamento.
- Comparar situações e metadados de contrato em fotografias correspondentes.
- Confirmar unidade, natureza e relações de campos financeiros adicionais, prorrogações e motivos de cancelamento. Manter a composição documental em USD e a investigação de quitações encerrada.

[Homologação](homologacao.md) · [Rastreabilidade](rastreabilidade.md)
