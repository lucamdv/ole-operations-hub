# Homologação do Analytics 2.0

## Condições de execução

1. Usar um projeto descartável com identidade, PostgreSQL e chaves próprias ou o ambiente de homologação previamente autorizado. Conferir o destino real pelo runtime, pelo bundle e pelo catálogo do banco, sem imprimir chaves.
2. Confirmar o schema `homolog`, os grants vigentes da API e o target não produtivo. Em ensaio local da CLI, usar diretório sem vínculo e portas exclusivas. Desabilitar seeds, agendas e integrações externas. Aplicar as migrations com o destino confirmado. [CLI local](https://supabase.com/docs/guides/local-development/cli-workflows)
3. Criar três identidades sintéticas autorizadas, com os papéis admin, manager e user já existentes. Usar apólices artificiais nos dois schemas com valores claramente diferentes. O catálogo e o ensaio precisam demonstrar que os dados de produção ficaram fora dos resultados.
4. Usar um Preview do commit em revisão somente depois de confirmar o target e a origem Supabase do servidor e do cliente. Configurar chaves exclusivamente no armazenamento protegido do ambiente. Para um ensaio local, configurar todas as variáveis Supabase de servidor e cliente para o mesmo loopback.
5. Verificar o acesso anônimo, as leituras autenticadas, a chamada direta à captura e a escrita administrativa em homologação. Confirmar que admin, manager e user preservam os acessos vigentes. Confirmar que somente admin registra a captura em homologação. Verificar bloqueio de leitura direta e mutação nas tabelas prospectivas.
6. Conferir a primeira cópia, captura repetida, filtro explicitamente vazio e combinação de situações nos recortes. Validar isolamento de preferências ao trocar de conta. Comparar painel, tabela, Excel e PDF no mesmo filtro. Conferir viewport móvel, toque no mapa, carregamento, ausência de dados, falha de consulta e atualização manual.
7. Guardar apenas resultados sanitizados, versão do commit, identidade do ambiente, horários e contagens. Guardar evidências brutas em área privada. Usar teste local com banco obrigatório e verificar as guardas de Repasses e motores.

## Fontes e limitações

O desenvolvimento local e o Preview não devem obter credenciais de Production. O projeto de origem e os papéis atuais estão documentados em [Ambientes](ambientes.md) e [Permissões](permissoes.md). A execução sintética demonstra o fluxo com dados controlados. A auditoria real de fonte demonstra a existência e qualidade de campos nas operações consultadas. A prova completa em Preview quer demonstrar as sessões, permissões e a resolução do destino no ambiente efetivamente usado.

As três migrations prospectivas introduzem apenas relações ou atributos em `homolog`. A documentação de [previsão](metodologia-previsao.md) e o [relatório das sprints](sprints-06-a-09.md) detalham o primeiro registro e suas lacunas. Os arquivos de evidência local, credenciais e resultados brutos ficam fora do repositório.

## Ensaio no Windows com Supabase CLI 2.115.0

Na pasta descartável, defina um `project_id` próprio, configure as portas 55421, 55422 e 55420 e exponha `homolog` na API local. Configure `db.health_timeout` para acomodar a inicialização fria. O checkout oficial continua sem vínculo remoto. Copie as migrations para o ensaio e omita o bloco de agendamento de cobrança apenas nessa cópia. O arquivo versionado continua íntegro.

Execute `npx supabase@2.115.0 --workdir <pasta-isolada> start -x realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor`. Confirme o gateway local com o comando `status` da mesma versão sem compartilhar a saída de credenciais. Aponte `SUPABASE_URL` e `VITE_SUPABASE_URL` para `http://127.0.0.1:55421`, use apenas as chaves locais e configure `VERCEL_ENV=development`. Na raiz do app, execute `npm run dev -- --host 127.0.0.1 --port 4297 --strictPort`. Atribua os três papéis apenas a identidades sintéticas no banco descartável.

Se a CLI permanecer travada depois de o banco ficar saudável, a alternativa isolada é aplicar a cópia das migrations no PostgreSQL descartável e executar GoTrue e PostgREST na mesma rede local dedicada. O gateway de ensaio serve apenas Auth e REST no loopback. As quatro políticas de Storage referentes aos anexos do calendário dependem de `storage.objects`. Em um ensaio sem Storage, omita apenas essas políticas na cópia descartável. Confirme o ambiente, valide contra o catálogo e feche a stack após o teste. [Diagnóstico e verificações](qualificacao-candidata.md)
