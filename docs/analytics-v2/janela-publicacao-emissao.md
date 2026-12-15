# Qualificação e janela de emissão original

Binário avaliado `373baa6fc09152252581246cff4d48933714f905`. O commit de documentação é descendente apenas com alterações em `docs/analytics-v2/`. Referência para restauração `652bae8f87a23a0ceb8697374c2d9854b8b9e5d9`. Preserve o identificador imutável do deploy servido no domínio oficial na hora da janela. O PR #3 permanece em rascunho durante a qualificação.

## Abertura da janela

- A fotografia atual, a listagem oficial e cada detalhe original precisam fechar o mesmo conjunto de apólices. O manifesto privado aprovado precisa cobrir a população integral, sem conflitos de fonte e com precisão preservada. Reconferir uma carteira que mudou entre a aprovação e o início da janela.
- A homologação autenticada exige os três papéis, isolamento entre contas, negação anônima, exportações e atualização após uma revisão controlada. No ambiente compartilhado, a autorização continua a mesma de produção. Use QA hospedada isolada com dados sintéticos e autorização específica para provisionamento.
- Confirmar credencial do operador, TLS com validação do certificado, projeto OleCockpit, `public`, backup recuperável e identificação da reversão. Vincular a autorização a operação, destino, fingerprint e lote. O dry-run produtivo acontece após a instalação autorizada da coluna.
- Confirmar que `ANALYTICS_HISTORY_ENABLED` e `ANALYTICS_HISTORY_PRODUCTION_ENABLED` permanecem desligadas. Manter os agendamentos existentes e deixar a captura prospectiva fora desta janela.

## DDL indispensável

| Migration | Decisão para esta release | Evidência no código |
| --- | --- | --- |
| `20261128090000_analytics_original_issuance.sql`, somente `public` | Indispensável. Instala coluna anulável, constraint de original, observações com RLS e RPC restrita. | O agregador e o motor de emissão consultam `endorsements.data_emissao_original`. A recuperação usa a RPC. |
| `20261126200001`, `20261126200002`, `20261126200003` | Pilotos de expectativa e posições em `homolog`. Fora da janela produtiva inicial. | `receiptForecastSnapshotTable` e `portfolioPositionTable` retornam `null` em Production. Sem posições comprovadas, as séries mantêm lacunas. |
| `20261129164116`, `20261129230602` | Fora da janela. | A leitura, a fila e a captura prospectivas ficam atrás de guardas e flags. A estrutura não é pré-requisito do agregador com o histórico desligado. |

`homolog` já tem a parcela de emissão original, registrada como `20261128235247`. O derivado para a janela muda exclusivamente o array-alvo da migration canônica. A variante isolada foi ensaiada com `homolog` já instalado. O catálogo e os hashes de `homolog` permaneceram iguais. A política de registro de versões deve ser reconciliada com o executor autorizado após comprovar a equivalência. Evite aplicar a migration combinada ou usar push de migrations em lote.

| Arquivo | SHA-256, bytes UTF-8 LF |
| --- | --- |
| Migration canônica | `98e1b21388f92eadeb6997a9e3805bf8eefdd3ade8dfa9d7f1c85d652b93fff5` |
| `20261128090000_emissao_original_public_only.sql` | `838015e49c5ea03291c9a23675753466b0ddd1494adc9e640f1e44d3e9749847` |
| `pre-pos-somente-leitura.sql` | `0698b127ec21f242ec19a265cc2c61e8f0d8966eb405fd0fb5f0d28492a9c228` |

## Comandos preparados para uma janela autorizada

Executar a partir do checkout limpo do binário aprovado. A pasta do pacote privado contém o derivado SQL e o verificador. A URL de PostgreSQL, o CA e o driver `pg` auditado devem estar disponíveis localmente ao executor. O operador preenche `ANALYTICS_BACKFILL_PRODUCTION_DB_URL`, `ANALYTICS_BACKFILL_CA_FILE` e, se necessário, `ANALYTICS_BACKFILL_PG_DRIVER` por canal local seguro. `psql -W` solicita a senha sem eco. Os comandos abaixo são fases separadas.

### 1. Verificar e instalar sob autorização de DDL

```powershell
$produto = '373baa6fc09152252581246cff4d48933714f905'
if ((git rev-parse HEAD) -ne $produto -or (git status --porcelain)) { throw 'Checkout divergente' }
$pacote = (Resolve-Path '<pasta-privada-revisada>').Path
$ddl = Join-Path $pacote '20261128090000_emissao_original_public_only.sql'
$check = Join-Path $pacote 'pre-pos-somente-leitura.sql'
if ((Get-FileHash -Algorithm SHA256 $ddl).Hash.ToLowerInvariant() -ne '838015e49c5ea03291c9a23675753466b0ddd1494adc9e640f1e44d3e9749847') { throw 'DDL divergente' }
if ((Get-FileHash -Algorithm SHA256 $check).Hash.ToLowerInvariant() -ne '0698b127ec21f242ec19a265cc2c61e8f0d8966eb405fd0fb5f0d28492a9c228') { throw 'Verificador divergente' }
$env:ANALYTICS_BACKFILL_PROJECT_REF = 'otljnpasmhkoehmwnjvl'
$env:ANALYTICS_BACKFILL_SCHEMA = 'public'
$env:PGHOST = "db.$($env:ANALYTICS_BACKFILL_PROJECT_REF).supabase.co"
$env:PGPORT = '5432'
$env:PGDATABASE = 'postgres'
$env:PGUSER = '<usuario-autorizado>'
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = $env:ANALYTICS_BACKFILL_CA_FILE
if (-not (Test-Path -LiteralPath $env:PGSSLROOTCERT -PathType Leaf)) { throw 'CA ausente' }
psql -X -W -qAt -v ON_ERROR_STOP=1 -f $check | Set-Content (Join-Path $pacote 'pre-ddl.json')
if ($LASTEXITCODE -ne 0) { throw 'Preflight falhou' }
```

Conferir TLS, população, correspondência única dos originais, schema e versão produtiva ainda em serviço. Somente após autorização da DDL:

```powershell
psql -X -W -1 -v ON_ERROR_STOP=1 -c "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '30s';" -f $ddl
if ($LASTEXITCODE -ne 0) { throw 'Instalação interrompida' }
psql -X -W -qAt -v ON_ERROR_STOP=1 -f $check | Set-Content (Join-Path $pacote 'pos-ddl.json')
if ($LASTEXITCODE -ne 0) { throw 'Catálogo pós-DDL não verificado' }
```

Verificar a coluna `timestamp(6) with time zone`, a constraint, RLS, RPC `SECURITY DEFINER` com `search_path` fixo e ACL. Apenas `service_role` executa a RPC entre os três papéis de API. Comparar o catálogo de `homolog` e os fingerprints dos dados operacionais. Verificar a saúde do domínio anterior.

### 2. Dry-run e aplicação sob autorização de dados

```powershell
$manifesto = (Resolve-Path '<manifesto-privado-aprovado.json>').Path
$esperado = Get-Content -Raw -LiteralPath $manifesto | ConvertFrom-Json
$env:ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT = '<sha256-canonico-aprovado>'
if ($esperado.fingerprint -ne $env:ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT) { throw 'Manifesto divergente' }
$dryJson = node scripts/backfill-original-emission.mjs $manifesto dry-run --production
if ($LASTEXITCODE -ne 0) { throw 'Dry-run falhou' }
$dry = $dryJson | ConvertFrom-Json
if ($dry.schema -ne 'public' -or $dry.project -ne $env:ANALYTICS_BACKFILL_PROJECT_REF -or $dry.entries -ne $esperado.entries.Count -or $dry.missing -or $dry.conflict) { throw 'Posição rejeitada' }
if (([int]$dry.eligible + [int]$dry.confirmed) -ne $esperado.entries.Count) { throw 'Cobertura incompleta' }
$dryJson | Set-Content (Join-Path $pacote 'dry-run-revisado.json')
```

Revisar a contagem da carteira também no preflight. A verificação do executor compara somente as chaves que constam no manifesto. Um original que chegou fora desse conjunto exige atualização da lista e nova aprovação. Guardar o `dryRunFingerprint` produzido contra o destino, a população e o lote efetivos. Com autorização da aplicação:

```powershell
$env:ANALYTICS_BACKFILL_DRY_RUN_FINGERPRINT = $dry.dryRunFingerprint
$env:ANALYTICS_BACKFILL_AUTHORIZATION = "apply:$($dry.project):public:$($dry.batch):$($dry.fingerprint):$($dry.dryRunFingerprint)"
try {
  $apply = node scripts/backfill-original-emission.mjs $manifesto apply --production
  if ($LASTEXITCODE -ne 0) { throw 'Backfill interrompido' }
  $apply | Set-Content (Join-Path $pacote 'resultado-apply.json')
} finally { Remove-Item Env:ANALYTICS_BACKFILL_AUTHORIZATION -ErrorAction SilentlyContinue }
```

### 3. Verificar os dados persistidos e a candidata protegida

Repetir o script SQL somente leitura e o dry-run. Exigir a população aprovada, todos os registros do manifesto `confirmed`, ausência de elegíveis, conflitos e faltas, zero datas em endossos posteriores, catálogo de `homolog` preservado e hashes operacionais iguais. Se uma operação normal mudar a fotografia, parar para identificar o delta e revisar a evidência antes de promover. Reprocessar Volume de Emissões, TMP, coortes, LTV, classificação e saídas de Repasses com a fotografia pós-backfill e validar o acesso no binário.

Sob autorização de criar o staging produtivo protegido, partir do SHA aprovado e do projeto confirmados. `--prod --skip-domain` prepara o deploy com configuração de Production sem atribuir o domínio. Confirmar que a URL individual exige autorização antes de abrir qualquer dado, que o runtime aponta a `public`, que o histórico está desativado e que o domínio público ainda serve o deployment anterior. O Preview aprovado com `homolog` tem outra finalidade. [Deploy sem atribuição de domínio](https://vercel.com/docs/cli/deploy#skip-domain)

```powershell
vercel deploy --prod --skip-domain
vercel inspect <url-individual-protegida>
vercel inspect olexcockpit.vercel.app
```

Manter `main` separada desta preparação. Um commit ou merge em `main` pode acionar a atribuição automática do domínio. Depois do aceite do resultado persistido e da candidata protegida e somente com autorização de publicação, executar `vercel promote <deployment-produtivo-validado>` e verificar o SHA e as jornadas essenciais no domínio oficial. [Promoção de deploy preparado](https://vercel.com/docs/deployments/promoting-a-deployment)

## Critérios de interrupção e reversão

- Interromper por divergência de SHA ou ambiente, certificado inválido, manifesto incompleto, alteração de população, locks, alteração da posição entre dry-run e aplicação, falha de acesso, conflito, vazamento de registros ou regressão financeira. Preservar evidências sanitizadas, o deployment anterior e o lote. A ativação do histórico fica fora desta release.
- Antes de promover, o domínio já serve o deployment anterior. Após promoção problemática, a reversão de tráfego autorizada usa `vercel rollback <deployment-anterior-confirmado>` e exige conferir o SHA no domínio. Preservar a coluna e a trilha aditivas para diagnóstico. [Rollback da Vercel](https://vercel.com/docs/cli/rollback)
- Se a reversão seletiva de dados for autorizada, reusar exatamente o manifesto e o lote aplicado. A RPC preserva confirmações posteriores e valores alterados. Guardar a saída, conferir contagens e reexecutar a leitura. Nenhuma limpeza ampla faz parte da reversão.

```powershell
$env:ANALYTICS_BACKFILL_AUTHORIZATION = "rollback:$($dry.project):public:$($dry.batch):$($dry.fingerprint)"
try {
  node scripts/backfill-original-emission.mjs $manifesto rollback --production
  if ($LASTEXITCODE -ne 0) { throw 'Reversão interrompida' }
} finally { Remove-Item Env:ANALYTICS_BACKFILL_AUTHORIZATION -ErrorAction SilentlyContinue }
```
