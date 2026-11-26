-- Somente leitura. Valide o destino antes de consultar. A saída omite chaves e valores reais.
with cancellations as (
  select numero_apolice, numero_endosso, proposta::jsonb->'endosso_C' as envelope
  from public.endorsements
  where proposta::jsonb ? 'endosso_C'
), wrapped as (
  select *, envelope->'proposta_endosso_C' as wrapper from cancellations
), signals as (
  select c.numero_apolice, d.seq, t.seq as target
  from wrapped c
  cross join lateral (
    select min(seq) as seq
    from (
      select case
        when v ~ '^[0-9]{1,6}$' then lpad(v, 6, '0')
        when v ~ '^[0-9]+$' and length(v) = length(c.numero_apolice)
          and left(v, -6) = left(c.numero_apolice, -6) then right(v, 6)
      end as seq
      from unnest(array[c.numero_endosso, c.envelope->>'numero_documento_seguradora']) as fields(v)
      where nullif(btrim(v), '') is not null
    ) s
    having min(seq) = max(seq) and count(seq) = count(*)
  ) d
  cross join lateral (
    select min(seq) as seq
    from (
      select case
        when v ~ '^[0-9]{1,6}$' then lpad(v, 6, '0')
        when v ~ '^[0-9]+$' and length(v) = length(c.numero_apolice)
          and left(v, -6) = left(c.numero_apolice, -6) then right(v, 6)
      end as seq
      from unnest(array[c.wrapper->'proposta'->>'numero_endosso_cancelado',
        c.wrapper->>'numero_endosso_cancelado', c.envelope->>'numero_endosso_cancelado']) as fields(v)
      where nullif(btrim(v), '') is not null
    ) s
    having min(seq) = max(seq) and count(seq) = count(*)
  ) t
  where t.seq < d.seq
), documents as (
  select numero_apolice,
    case
      when numero_endosso ~ '^[0-9]{1,6}$' then lpad(numero_endosso, 6, '0')
      when numero_endosso ~ '^[0-9]+$' and length(numero_endosso) = length(numero_apolice)
        and left(numero_endosso,-6) = left(numero_apolice,-6) then right(numero_endosso, 6)
    end as seq,
    nullif(ltrim(numero_parcela, '0'), '') as parcela,
    data_vencimento, valor_total, data_quitacao,
    upper(btrim(situacao_emissao)) like 'CANCEL%' as cancelada_cobranca,
    upper(btrim(situacao_emissao)) like 'ATIV%' as ativa_cobranca,
    upper(btrim(status_pagamento)) like 'TOTAL%' as quitada,
    upper(concat_ws(' ', situacao_emissao,status_pagamento)) ~ 'ESTORN|REEMB|REVERS' as reversao_explicita
  from public.policy_billing
), classified as (
  select d.*, exists (
    select 1 from signals s
    where s.numero_apolice = d.numero_apolice and s.target = d.seq
      and not exists (
        select 1 from signals other
        where other.numero_apolice = s.numero_apolice and other.seq = s.seq and other.target <> s.target
      )
  ) as endosso_c
  from documents d
), payloads as (
  select numero_apolice, '000000' as seq, proposta::jsonb as p from public.policies
  union all
  select numero_apolice,
    case
      when numero_endosso ~ '^[0-9]{1,6}$' then lpad(numero_endosso, 6, '0')
      when numero_endosso ~ '^[0-9]+$' and length(numero_endosso) = length(numero_apolice)
        and left(numero_endosso,-6) = left(numero_apolice,-6) then right(numero_endosso, 6)
    end,
    proposta::jsonb #> '{endosso_A,proposta_endosso_A,proposta}'
  from public.endorsements where proposta::jsonb ? 'endosso_A'
), installments as (
  select numero_apolice, seq, nullif(ltrim(b->>'numero_parcela', '0'), '') as parcela,
    min(nullif(btrim(b->>'id_parcela_origem'), '')) as origem,
    min(nullif(btrim(b->>'id_parcela_auxiliar'), '')) as auxiliar
  from payloads cross join lateral jsonb_path_query(p,'$.pagamento.parcelas[*]') b
  group by numero_apolice, seq, nullif(ltrim(b->>'numero_parcela', '0'), '')
  having count(*) = 1
), joined as (
  select c.*, i.origem, i.auxiliar
  from classified c left join installments i using (numero_apolice, seq, parcela)
), origin_profile as (
  select numero_apolice, origem,
    count(distinct seq) as docs,
    count(distinct data_vencimento) filter (where ativa_cobranca and not endosso_c) as live_due_dates,
    count(distinct seq) filter (where ativa_cobranca and not endosso_c) as live_docs
  from joined where origem is not null
  group by numero_apolice, origem
), grouped as (
  select numero_apolice, parcela, data_vencimento, count(*) as documentos,
    count(*) filter (where not cancelada_cobranca) as sem_cancelamento_cobranca,
    count(*) filter (where ativa_cobranca and endosso_c) as ativa_alvo_endosso_c,
    count(*) filter (where not cancelada_cobranca and not endosso_c) as sem_cancelamento_observado,
    count(*) filter (where data_quitacao is not null) as datas_quitacao,
    count(distinct valor_total) as valores_distintos,
    count(distinct valor_total) filter (where quitada and data_quitacao is not null) as valores_quitados_distintos,
    count(distinct data_quitacao) as timestamps_quitacao_distintos,
    count(distinct (data_quitacao at time zone 'America/Fortaleza')::date) as datas_quitacao_distintas,
    count(origem) as documentos_com_origem,
    count(distinct origem) as origens_distintas,
    count(distinct auxiliar) as auxiliares_distintos
  from joined
  where seq is not null and parcela is not null and data_vencimento is not null
  group by numero_apolice, parcela, data_vencimento
  having count(distinct seq) > 1
), successor_lags as (
  -- Documentos sobreviventes no recorte. A proximidade não prova o elo de pagamento.
  select date_key, extract(epoch from (j.data_quitacao - case
    when stamp ~* '[T ][0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}(:?[0-9]{2})?)$' then stamp::timestamptz
    else stamp::timestamp at time zone 'America/Fortaleza'
  end)) / 60 as minutes
  from grouped g
  join joined j using (numero_apolice, parcela, data_vencimento)
  join public.endorsements e on e.numero_apolice = j.numero_apolice
    and right(lpad(e.numero_endosso, 6, '0'), 6) = j.seq
  cross join lateral (values
    ('data_emissao_endosso', e.proposta::jsonb #>> '{endosso_A,data_emissao}'),
    ('registro_origem', e.proposta::jsonb #>> '{endosso_A,proposta_endosso_A,proposta,datas,registro_origem}'),
    ('assinatura', e.proposta::jsonb #>> '{endosso_A,proposta_endosso_A,proposta,datas,assinatura}'),
    ('ingestao_endosso', e.created_at::text)
  ) dates(date_key, stamp)
  where g.sem_cancelamento_cobranca > 1 and g.sem_cancelamento_observado = 1
    and j.ativa_cobranca and not j.endosso_c and j.quitada
    and j.data_quitacao is not null and pg_input_is_valid(stamp, 'timestamp with time zone')
), disputed_history as (
  select g.numero_apolice, g.parcela, g.data_vencimento, j.seq,
    h.before_data->>'data_quitacao' as old_date, h.after_data->>'data_quitacao' as new_date
  from grouped g
  join joined j using (numero_apolice, parcela, data_vencimento)
  join public.policy_sync_changes h on h.numero_apolice = j.numero_apolice
    and right(lpad(h.numero_endosso, 6, '0'), 6) = j.seq
    and nullif(ltrim(h.numero_parcela, '0'), '') = j.parcela
  where g.sem_cancelamento_observado > 1 and h.before_data is not null and h.after_data is not null
), parsed_history as (
  select *,
    case when pg_input_is_valid(old_date, 'timestamp with time zone') then old_date::timestamptz end as old_ts,
    case when pg_input_is_valid(new_date, 'timestamp with time zone') then new_date::timestamptz end as new_ts
  from disputed_history
), anonymized as (
  select row_number() over (order by numero_apolice, parcela, data_vencimento) as grupo,
    documentos, sem_cancelamento_cobranca, ativa_alvo_endosso_c, sem_cancelamento_observado,
    datas_quitacao, valores_distintos, valores_quitados_distintos, timestamps_quitacao_distintos,
    datas_quitacao_distintas, documentos_com_origem, origens_distintas, auxiliares_distintos
  from grouped
)
select (select count(*) from documents) as linhas_cobranca,
  (select count(*) from joined where origem is not null) as linhas_com_originais_vinculados,
  (select count(*) from origin_profile where docs > 1) as origens_repetidas_na_apolice,
  (select count(*) from origin_profile where docs > 1 and live_docs > 1) as origens_com_multiplos_documentos_vigentes,
  (select count(*) from origin_profile where docs > 1 and live_docs > 1 and live_due_dates > 1) as origens_vigentes_com_vencimentos_distintos,
  (select count(*) from documents where reversao_explicita) as indicios_reversao_status,
  (select jsonb_agg(to_jsonb(lag_summary) order by date_key)
   from (select date_key, count(*) as registros,
    count(*) filter (where minutes between 0 and 60) as ate_uma_hora,
    count(*) filter (where minutes >= 3 * 1440 and minutes < 5 * 1440) as tres_a_cinco_dias,
    count(*) filter (where minutes < 0) as baixa_anterior
    from successor_lags group by date_key
  ) lag_summary) as comparacoes_de_tempo,
  (select count(*) from public.policy_sync_changes where upper(concat_ws(' ',
    before_data->>'status_pagamento', after_data->>'status_pagamento',
    before_data->>'situacao_emissao', after_data->>'situacao_emissao'
  )) ~ 'ESTORN|REEMB|REVERS') as indicios_reversao_historico,
  (select count(*) from parsed_history where old_date is distinct from new_date) as historico_datas_texto_diferente,
  (select count(*) from parsed_history where old_date is distinct from new_date and old_ts = new_ts) as historico_mesmo_instante,
  (select count(*) from parsed_history
    where (old_ts at time zone 'America/Fortaleza')::date <> (new_ts at time zone 'America/Fortaleza')::date
  ) as historico_dia_civil_diferente,
  (select count(*) from signals) as sinais_c_com_alvo_validado,
  count(*) as grupos_multidocumento,
  count(*) filter (where valores_distintos > 1) as grupos_valores_divergentes,
  count(*) filter (where datas_quitacao > 1) as grupos_quitacao_multipla,
  count(*) filter (where datas_quitacao > 1 and datas_quitacao_distintas > 1) as grupos_quitacao_em_dias_distintos,
  count(*) filter (where valores_quitados_distintos > 1) as grupos_valores_quitados_distintos,
  count(*) filter (where sem_cancelamento_cobranca > 1) as grupos_nao_cancelados_cobranca,
  count(*) filter (where sem_cancelamento_cobranca > 1 and sem_cancelamento_observado <= 1) as grupos_explicados_por_c,
  count(*) filter (where sem_cancelamento_observado > 1) as grupos_sem_explicacao_por_c,
  jsonb_agg(to_jsonb(a) order by grupo) as grupos
from anonymized a;
