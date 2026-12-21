# Janela de publicação da integração Excelsior e do Analytics 2.0

O SHA autorizado é o head completo do [PR #3](https://github.com/lucamdv/ole-operations-hub/pull/3), registrado com o deployment imutável no registro da janela. O PR permanece em rascunho durante a qualificação. O domínio oficial permanece no deploy anterior até o aceite da persistência e da candidata protegida. A referência anterior conhecida é o commit 652bae8f87a23a0ceb8697374c2d9854b8b9e5d9. Confirme o deployment real servido pelo domínio no início.

## 1. Qualificação protegida

1. Confira SHA, Metadata de Preview, projeto olexcockpit, proteção de deployments e URL individual *.vercel.app. O Preview usa homolog. Execute a sondagem abaixo apenas pela autenticação Vercel, via vercel curl ou sessão autorizada. O JSON expõe status, validação de formato, janela/runtime e sinal de 403, sem payload, credenciais ou identificadores. O endpoint só responde no Preview imutável da branch feat/analytics-v2 e usa exclusivamente a nova origem HTTPS.

   ```powershell
   vercel curl "/api/excelsior-qualification?section=issuance" --deployment <preview-imutavel>
   vercel curl "/api/excelsior-qualification?section=billing" --deployment <preview-imutavel>
   ```

2. Registre status 200 do login, listagem, contrato, detalhe de emissão, cobrança aberta, quitada e individual. Compare o SHA retornado com o PR. 403, corpo não reconhecido, timeout ou modo diferente interrompem a qualificação. A sondagem não acessa Supabase. Ela valida conectividade do runtime, enquanto o ensaio da sincronização valida o motor e a persistência.
3. Valide no mesmo SHA a sessão de um admin já autorizado, a negação anônima, a leitura e as exportações em homolog. Use a [matriz de permissões](permissoes.md) como referência do comportamento existente. A homologação de manager e user fica fora desta release. Use o Preview e o Auth existentes. A validação dos dados do Analytics requer primeiro a estrutura de homolog autorizada.
4. Em ambiente descartável, execute uma emissão nova com o original e um endosso, seguida de outra sincronização incluindo novos endossos A/B/C/D e documentos antigos sem data. Confira a gravação de cada sequencial, repetição do lote, reexecução com outro lote e um conflito de um microssegundo. Cubra recuperação pela proposta arquivada, recuperação pelo detalhe e ausência legítima de evidência. O resultado deve preservar a proposta, a data anterior, a conciliação e as Repasses. Use o fluxo de motor/callback autorizado em ambiente descartável com fonte controlada. O motor externo e os agendamentos continuam bloqueados em Preview.
5. Confirme ANALYTICS_HISTORY_ENABLED e ANALYTICS_HISTORY_PRODUCTION_ENABLED desligadas, sem gatilho prospectivo habilitado. As migrations de histórico, as operações de ativação e os agendamentos não fazem parte desta release.

## 2. DDL e fingerprints

| Ordem | Migration canônica | SHA-256, UTF-8 LF | Destino |
| --- | --- | --- | --- |
| 1 | 20261128090000_analytics_original_issuance.sql | 98e1b21388f92eadeb6997a9e3805bf8eefdd3ade8dfa9d7f1c85d652b93fff5 | public. homolog já instalou a variante registrada como 20261128235247. Num banco novo isolado, aplicar a variante homolog antes da segunda migration. |
| 2 | 20261217120000_analytics_endorsement_issuance.sql | 2d4dda748a249f0770ac422860d8e8c87507e7b83fb31d999cd94e52e342d2d3 | homolog sob autorização própria. public somente em janela produtiva autorizada, após a primeira estrutura. |

Use variantes por schema, geradas de forma determinística. Os arquivos canônicos contêm os dois destinos.

| Variante | SHA-256 |
| --- | --- |
| 20261128090000_analytics_original_issuance_public_only.sql | 838015e49c5ea03291c9a23675753466b0ddd1494adc9e640f1e44d3e9749847 |
| 20261128090000_analytics_original_issuance_homolog_only.sql | ec451cb59cec474c6d882f037c968bb3b2b2bff2ad797582ec73236598074f3d |
| 20261217120000_analytics_endorsement_issuance_public_only.sql | d735311f02e6402a32f48241c790d9137596aa9838d3ea9921c512bf65c4b306 |
| 20261217120000_analytics_endorsement_issuance_homolog_only.sql | fa0f0441a1e338fb800f4cdab6acb264a3c5927906d7244e349c11f2f35c7fa3 |

Aplique cada variante autorizada em transação, com espera limitada e verificação após cada operação. Em public, teste a sequência sobre um catálogo descartável primeiro. Se encontrar uma instalação parcial ou divergência de fingerprint, interrompa e reconcilie a versão. Não use db push nem marque manualmente como aplicadas as migrations que abrangem ambos os schemas antes de reconciliar cada instalação.

## 3. Pré-janela e leitura de cobertura

Trabalhe no SHA autorizado, com cópia local privada dos manifestos comprovados, credencial autorizada, backup recuperável e deployment anterior identificado. Use conexão direta aprovada com TLS verify-full e certificado do projeto. O psql -W recebe a senha sem eco. PGPASSWORD, URLs com credenciais e manifestos ficam fora do Git e dos logs.

```powershell
$release = '<SHA-completo-registrado-no-aceite>'
if ((git rev-parse HEAD) -ne $release -or (git status --porcelain)) { throw 'Checkout divergente' }
$pacote = (Resolve-Path '<diretorio-privado-vazio>').Path
node scripts/qualify-issuance.mjs ddl $pacote
if ($LASTEXITCODE) { throw 'DDL inválido' }
$manifesto = (Resolve-Path '<manifesto-original-aprovado>').Path
$endossos = (Resolve-Path '<evidencia-endossos-aprovada>').Path
node scripts/qualify-issuance.mjs coverage $manifesto $endossos | Set-Content (Join-Path $pacote 'cobertura-esperada.json')
if ($LASTEXITCODE) { throw 'Evidência divergente' }

$env:ANALYTICS_BACKFILL_PROJECT_REF = 'otljnpasmhkoehmwnjvl'
$env:ANALYTICS_BACKFILL_SCHEMA = 'public'
$env:PGHOST = "db.$($env:ANALYTICS_BACKFILL_PROJECT_REF).supabase.co"
$env:PGPORT = '5432'
$env:PGDATABASE = 'postgres'
$env:PGUSER = '<usuario-autorizado>'
$env:PGSSLMODE = 'verify-full'
$env:PGSSLROOTCERT = $env:ANALYTICS_BACKFILL_CA_FILE
if (-not (Test-Path -LiteralPath $env:PGSSLROOTCERT -PathType Leaf)) { throw 'CA ausente' }
function Read-IssuanceCoverage([string] $Target, [string] $Output) {
  psql -X -W -qAt -v "target=$Target" -f supabase/operations/analytics_issuance_coverage.sql |
    Set-Content -LiteralPath (Join-Path $pacote $Output)
  if ($LASTEXITCODE) { throw 'Leitura interrompida' }
}
Read-IssuanceCoverage public pre-public.json
Read-IssuanceCoverage homolog pre-homolog.json
```

Compare policy_count, contagem por tipo, identity_sha256 dos dois grupos, chaves duplicadas, lacunas de original e fingerprints operacionais. O manifesto original e a evidência de endossos registram a população de referência e os fingerprints esperados. A presença de um campo no acervo aparece como indicação, enquanto datas válidas correspondem à evidência documental revisada. Uma nova emissão entre as leituras exige conciliar o delta e atualizar a evidência antes de aprovar a janela. Se precisar congelar a fotografia sem interferir nos motores, faça o preflight fora da execução de uma sincronização.

## 4. Instalação, confirmação e persistência

O executor abaixo só roda depois de autorização para o alvo. Para ensaio isolado configure PGHOST, as chaves e a conexão para o ambiente descartável e valide o destino antes da instalação.

```powershell
function Install-IssuanceDDL([string] $Artifact, [string] $ExpectedHash) {
  $file = Join-Path $pacote $Artifact
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash.ToLowerInvariant() -ne $ExpectedHash) { throw 'DDL divergente' }
  psql -X -W -1 -v ON_ERROR_STOP=1 -c "SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '30s';" -f $file
  if ($LASTEXITCODE) { throw 'Instalação interrompida' }
}
# Janela produtiva autorizada. Estes nomes e hashes apontam somente a public.
Install-IssuanceDDL '20261128090000_analytics_original_issuance_public_only.sql' '838015e49c5ea03291c9a23675753466b0ddd1494adc9e640f1e44d3e9749847'
Read-IssuanceCoverage public pos-original-public.json
# Conferir a primeira estrutura antes de prosseguir.
Install-IssuanceDDL '20261217120000_analytics_endorsement_issuance_public_only.sql' 'd735311f02e6402a32f48241c790d9137596aa9838d3ea9921c512bf65c4b306'
Read-IssuanceCoverage public pos-ddl-public.json
Read-IssuanceCoverage homolog pos-ddl-homolog.json
```

Verifique as duas colunas com microssegundos, constraints validadas, tabela de observações com RLS, RPCs com SECURITY DEFINER e search_path fixo. A RPC original e a RPC em lote são restritas a service_role no conjunto dos papéis da API. A função unitária de endosso fica privada. Confira igualdade de dados operacionais e de catálogo do outro schema antes e depois da instalação. Use a variante homolog de endossos com seu próprio hash quando executar a janela separada de homologação autorizada.

### Carga histórica dos originais, sob autorização separada

O dry-run produtivo é somente leitura e usa ANALYTICS_BACKFILL_PRODUCTION_DB_URL, ANALYTICS_BACKFILL_CA_FILE e, quando necessário, ANALYTICS_BACKFILL_PG_DRIVER no ambiente local. Use o SHA e a fotografia autorizados.

```powershell
$env:ANALYTICS_BACKFILL_MANIFEST_FINGERPRINT = '<fingerprint-canonico-aprovado>'
$dryJson = node scripts/backfill-original-emission.mjs $manifesto dry-run --production
if ($LASTEXITCODE) { throw 'Dry-run falhou' }
$dry = $dryJson | ConvertFrom-Json
$expected = Get-Content -Raw -LiteralPath (Join-Path $pacote 'cobertura-esperada.json') | ConvertFrom-Json
if ($dry.schema -ne 'public' -or $dry.project -ne $env:ANALYTICS_BACKFILL_PROJECT_REF -or
    $dry.entries -ne $expected.original.count -or $dry.missing -or $dry.conflict -or
    (($dry.eligible + $dry.confirmed) -ne $expected.original.count)) { throw 'Posição rejeitada' }
$dryJson | Set-Content (Join-Path $pacote 'dry-run-revisado.json')

# Somente após autorização da aplicação associada ao lote e à posição.
$env:ANALYTICS_BACKFILL_DRY_RUN_FINGERPRINT = $dry.dryRunFingerprint
$env:ANALYTICS_BACKFILL_AUTHORIZATION = "apply:$($dry.project):public:$($dry.batch):$($dry.fingerprint):$($dry.dryRunFingerprint)"
try {
  node scripts/backfill-original-emission.mjs $manifesto apply --production | Set-Content (Join-Path $pacote 'resultado-apply.json')
  if ($LASTEXITCODE) { throw 'Backfill interrompido' }
} finally { Remove-Item Env:ANALYTICS_BACKFILL_AUTHORIZATION -ErrorAction SilentlyContinue }
Read-IssuanceCoverage public pos-originais-public.json
```

Repita o dry-run. Exija todos os originais confirmados e compare persisted_dates_sha256 com o manifesto. A carga inicial de originais é opcional se a sincronização autorizada já corroborou e persistiu todos os instantes. A via automática deve continuar funcionando independentemente dessa carga inicial.

### Endossos históricos e sincronizações sucessivas

Após autorização de uma candidata de Production sem domínio público, a sincronização existente recupera o acervo de endossos. A validação segue duas execuções consecutivas, com ao menos uma nova emissão e endosso observado no ensaio isolado. Use a leitura após cada ciclo para comprovar a cobertura por tipo, a recuperação dos faltantes e a ausência de regressão nas linhas anteriores. Confira zero datas na coluna errada e compare os fingerprints de população e datas com a evidência. Um documento novo exige separar e verificar o delta; não declare igualdade com um manifesto de população anterior.

No ensaio produtivo autorizado, mantenha o domínio no deploy anterior e acompanhe a próxima execução normal, ou use uma sincronização manual especificamente autorizada. Uma sincronização produtiva faz escritas operacionais e fica fora da sondagem de leitura. Confira logs sanitizados de conflitos e faltas sem expor registros. Se a fonte não comprovar a data, preserve a lacuna e interrompa o aceite se ela estiver no acervo aprovado. Confira Volume de Emissões, TMP, coortes, LTV, classificação, auditorias e Repasses/MAPA depois da persistência.

## 5. Promoção e reversão

- Cadastre `ANALYTICS_APPROVED_REPLACEMENTS_PRODUCTION` como **Secret exclusivo de Production** no projeto oficial. Para um conjunto novo, use a evidência privada aprovada e entrada padrão do CLI, sem gravar o valor em arquivo versionado, argumento ou log. Mantenha Preview e Development fora dessa configuração.
- O manifesto versionado contém a quantidade esperada e o SHA-256 do conjunto canônico consumido pelo leitor. O build de Production e a leitura do Analytics recusam configuração ausente, inválida, duplicada, incompleta ou divergente. Evolua o manifesto e o Secret juntos após aprovar a evidência nova. Registre somente contagens e resultado da validação.
- Para qualificar um novo build use `vercel deploy --prod --skip-domain`, sem sobrescrever a configuração por parâmetros. Confirme a quantidade aprovada no log do build e na leitura autenticada do Analytics em Production com dados de `public`. Compare LTV, TMP, funil e coortes no mesmo corte. Verifique que o domínio ainda aponta para o deployment anterior e conserve seu ID para reversão.
- O PR #3 permanece em rascunho até o aceite. Pushes em `feat/analytics-v2` podem atualizar Preview. Antes de autorizar o merge em `main`, confira a integração Git da Vercel. O merge pode gerar e atribuir um novo deployment automaticamente. Para publicar exatamente um ID já qualificado, confirme primeiro que o merge não substitui seu domínio. Após autorização, valide o ID oficial e as métricas. Em incidente crítico, reverta para um ID Production conhecido e valide novamente alias, acesso e integração. O rollback de código não altera valores persistidos no banco.

- Crie a candidata de Production somente sob autorização, usando o mesmo SHA e vercel deploy --prod --skip-domain. Antes de abrir dados, confirme que a URL individual exige autorização. Verifique public, flags desligadas, runtime, deploy READY e domínio no deploy anterior. A criação da candidata não autoriza promoção. [Deploy sem atribuição de domínio](https://vercel.com/docs/cli/deploy#skip-domain)
- Interrompa por SHA, catálogo, credencial/destino, certificado, proteção ou domínio divergentes. Também interrompa por lock, perda de microssegundo, lacuna ou conflito no manifesto aprovado, quebra de permissões, falha de recuperação automática ou regressão financeira. Preserve evidências e o deployment anterior.
- Após autorização de publicação, atribua o domínio exclusivamente à candidata validada e verifique o SHA e a saúde do domínio. Se houver regressão crítica, execute vercel rollback <deployment-anterior-confirmado> com a autorização da janela. Preserve as estruturas aditivas e o histórico das observações. [Rollback da Vercel](https://vercel.com/docs/cli/rollback)
- Para reverter dados sob autorização própria, use exclusivamente o lote de originais aplicado. O executor protege valores alterados e confirmados posteriormente. As datas de endossos vindas de sincronizações e sua trilha não são removidas globalmente. Releia os dois schemas após uma reversão.

```powershell
$env:ANALYTICS_BACKFILL_AUTHORIZATION = "rollback:$($dry.project):public:$($dry.batch):$($dry.fingerprint)"
try {
  node scripts/backfill-original-emission.mjs $manifesto rollback --production
  if ($LASTEXITCODE) { throw 'Reversão interrompida' }
} finally { Remove-Item Env:ANALYTICS_BACKFILL_AUTHORIZATION -ErrorAction SilentlyContinue }
```
