-- Private, append-only source for estimates. Never insert into the certified history.
create schema receipt_closing;
revoke all on schema receipt_closing from public, anon, authenticated, service_role;
create table receipt_closing.cuts (
  as_of date primary key check (extract(day from as_of + 1) = 1),
  captured_at timestamptz not null default clock_timestamp(),
  sync_id uuid not null,
  documents jsonb not null,
  billing jsonb not null
);
alter table receipt_closing.cuts enable row level security;
revoke all on receipt_closing.cuts from public, anon, authenticated, service_role;

-- Project only the fields used by the monthly financial reader.
create function receipt_closing.payments(p jsonb) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select jsonb_build_object('parcelas', jsonb_agg(jsonb_build_object(
    'numero_parcela', i->'numero_parcela',
    'composicao_premio_parcela', (select jsonb_agg(jsonb_build_object(
      'moeda_premio', part->'moeda_premio','valor_premio', part->'valor_premio'))
      from jsonb_array_elements(i->'composicao_premio_parcela') part))))
  from jsonb_array_elements(p#>'{pagamento,parcelas}') i
$$;

create function receipt_closing.capture(day_end date) returns boolean
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  cutoff timestamptz := (day_end + 1)::timestamp at time zone 'America/Fortaleza';
  sync_id uuid;
  docs jsonb;
  bills jsonb;
  bad bigint;
  policies_count bigint;
  originals bigint;
begin
  if day_end is null or not isfinite(day_end) or extract(day from day_end + 1) <> 1 or cutoff > now() then
    raise exception 'Expected an elapsed month end';
  end if;
  if exists(select from receipt_closing.cuts where as_of=day_end) then return false; end if;
  select r.id into sync_id from public.policy_sync_runs r
    where r.finished_at >= (day_end::timestamp at time zone 'America/Fortaleza')
      and r.finished_at < cutoff and r.status='success'
      and r.emissoes_status='success' and r.cobrancas_status='success'
    order by r.finished_at desc limit 1;
  if sync_id is null then raise exception 'Missing successful synchronization for %',day_end; end if;

  if exists(select from public.policy_sync_changes where created_at>=cutoff and
      ((entity_type='endosso' and action<>'adicionado') or
       (entity_type in ('apolice','parcela') and action not in ('adicionado','atualizado')))) then
    raise exception 'Unsupported historical mutation';
  end if;
  if exists(select from public.policy_sync_runs r where r.created_at<cutoff
      and (r.finished_at>=cutoff or r.status='running')) then
    raise exception 'Synchronization crossed month boundary';
  end if;
  if exists(select from public.policy_sync_changes c where entity_type='parcela' and action='atualizado'
      and c.created_at>=cutoff and (before_data->>'created_at')::timestamptz<cutoff
      and not exists(select from public.policy_billing b where b.id::text=c.before_data->>'id')) then
    raise exception 'Missing historical installment';
  end if;
  -- Restore the first pre-image after the boundary. Never use today's value for a changed row.
  with changes as (
    select distinct on (numero_apolice) numero_apolice, before_data, count(*) over(partition by numero_apolice,created_at) ties
    from public.policy_sync_changes where entity_type='apolice' and action='atualizado' and created_at>=cutoff
    order by numero_apolice,created_at
  ), p as (
    select p.numero_apolice, case when c.numero_apolice is not null then c.before_data->'proposta'
      when p.updated_at<cutoff then p.proposta end proposal, c.ties
    from public.policies p left join changes c using(numero_apolice) where p.created_at<cutoff
  ), e as (
    select p.numero_apolice, p.proposal, p.ties, e.numero_endosso n,
      case when e.numero_endosso='000000' then 'O' when e.proposta?'endosso_A' then 'A'
        when e.proposta?'endosso_C' then 'C' end kind, e.proposta raw
    from p left join public.endorsements e on p.numero_apolice=e.numero_apolice and e.created_at<cutoff
  ), w as (
    select *,raw->('endosso_'||kind) envelope,
      raw->('endosso_'||kind)->('proposta_endosso_'||kind) wrapper from e
  )
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'numero_apolice',numero_apolice,'numero_endosso',n,'kind',kind,
    'issued',case when kind='O' then raw->'data_emissao' else envelope->'data_emissao' end,'reason',coalesce(wrapper->'motivo_endosso',wrapper->'proposta'->'motivo_endosso'),
    'description',coalesce(wrapper->'descricao_motivo_endosso',wrapper->'proposta'->'descricao_motivo_endosso'),'cancellation',coalesce(wrapper->'tipo_cancelamento',wrapper->'proposta'->'tipo_cancelamento'),
    'target',coalesce(wrapper->'numero_endosso_cancelado',wrapper->'proposta'->'numero_endosso_cancelado'),
    'payments',receipt_closing.payments(case when kind='O' then proposal else coalesce(wrapper->'proposta',wrapper) end)
  )) order by numero_apolice,n),count(distinct numero_apolice),
    count(distinct numero_apolice) filter(where kind='O'),
    count(*) filter(where kind is null or jsonb_typeof(proposal) is distinct from 'object' or ties>1 or (kind<>'O' and wrapper is null))
    into docs,policies_count,originals,bad from w;
  if bad>0 or originals<>policies_count or policies_count=0 then raise exception 'Missing document history'; end if;

  with changes as (
    select distinct on (before_data->>'id') before_data->>'id' id, before_data,
      count(*) over(partition by before_data->>'id',created_at) ties
    from public.policy_sync_changes where entity_type='parcela' and action='atualizado' and created_at>=cutoff
    order by before_data->>'id',created_at
  ), versions as (
    select case when c.id is not null then c.before_data when b.updated_at<cutoff then to_jsonb(b) end v,c.ties
    from public.policy_billing b left join changes c on b.id::text=c.id where b.created_at<cutoff
  )
  select jsonb_agg((select jsonb_object_agg(key,value) from jsonb_each(v) where key in
    ('id','numero_apolice','numero_endosso','numero_parcela','status_pagamento','situacao_emissao',
     'data_vencimento','data_quitacao','valor_total','updated_at')) order by v->>'id'),
    count(*) filter(where v is null or ties>1 or v->>'updated_at' is null or
      (v->>'updated_at')::timestamptz >= cutoff or (v->>'data_quitacao')::timestamptz >= cutoff)
    into bills,bad from versions;
  if bad>0 or bills is null then raise exception 'Missing or inconsistent billing history (%)',bad; end if;

  if exists(select from jsonb_array_elements(bills) b
      where not exists(select from jsonb_array_elements(docs) d
                       where d->>'numero_apolice'=b->>'numero_apolice'
                       and d->>'numero_endosso'=b->>'numero_endosso')) then
    raise exception 'Unmatched historical installment';
  end if;
  insert into receipt_closing.cuts(as_of,sync_id,documents,billing)
    values(day_end,sync_id,docs,bills) on conflict do nothing;
  return found;
end $$;
revoke all on all functions in schema receipt_closing from public, anon, authenticated, service_role;

create function public.receipt_month_ends() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by as_of desc),'[]'::jsonb)
  from (select as_of,captured_at,documents,billing from receipt_closing.cuts order by as_of desc limit 12) c
$$;
revoke all on function public.receipt_month_ends() from public, anon, authenticated;
grant execute on function public.receipt_month_ends() to service_role;

-- UTC scheduler. First run at 00:05 local, retries until the third.
select cron.schedule('receipt-month-end-v1','5 3 1-3 * *',
  $job$select receipt_closing.capture(date_trunc('month',now() at time zone 'America/Fortaleza')::date - 1)$job$);
