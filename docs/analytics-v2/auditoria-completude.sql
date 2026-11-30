-- DP-22. Auditoria agregada, somente leitura, da posição atual em public.
-- A saída contém somente totais por situação. Uma cadeia documental completa
-- com contradição de cobrança permanece em revisão, evitando classificação silenciosa.
-- Em homologação, qualificar as três tabelas com o schema homolog.
with policy as (
  select numero_apolice, row_number() over(order by id)::int as k, proposta::jsonb as raw
  from public.policies
), profiles as (
  select k, case when raw ?| array['datas','itens','partes'] then raw else coalesce(raw #> '{endosso_A,proposta_endosso_A,proposta}',raw #> '{endosso_B,proposta_endosso_B,proposta}',raw #> '{endosso_C,proposta_endosso_C,proposta}',raw #> '{endosso_D,proposta_endosso_D,proposta}',raw) end as p
  from policy
), profile_rows as (
  select k,
  jsonb_path_exists(p,'$.datas.inicio_vigencia ? (@ != null && @ != "")') as vigencia,
  jsonb_path_exists(p,'$.itens[*].dados_item.ocupacao ? (@ != null && @ != "")') as profissao,
  jsonb_path_exists(p,'$.partes[*] ? (@.papel_parte == "SEGURADO").data_nascimento_fundacao ? (@ != null && @ != "")') as nascimento,
  jsonb_path_exists(p,'$.partes[*] ? (@.papel_parte == "SEGURADO" && (@.id_pessoa != null && @.id_pessoa != "" || @.id_pessoa_origem != null && @.id_pessoa_origem != ""))') as identificador,
  jsonb_path_exists(p,'$.partes[*] ? (@.papel_parte == "SEGURADO").enderecos[*].estado ? (@ != null && @ != "")') as uf,
  jsonb_path_exists(p,'$.partes[*] ? (@.papel_parte == "SEGURADO").enderecos[*].cidade ? (@ != null && @ != "")') as municipio,
  jsonb_path_exists(p,'$.itens[*].coberturas[*].beneficiarios[*].parentesco_beneficiario ? (@ != null && @ != "")') as parentesco,
  jsonb_path_exists(p,'$.itens[*].coberturas[*].beneficiarios[*].participacao_beneficiario ? (@ != null && @ != "")') as participacao
  from profiles
), e as (
  select p.k,p.numero_apolice, x.id, x.numero_endosso, x.proposta::jsonb as raw,
    case when x.proposta::jsonb ?| array['datas','itens','partes'] then null when x.proposta::jsonb ? 'endosso_A' then 'A' when x.proposta::jsonb ? 'endosso_B' then 'B' when x.proposta::jsonb ? 'endosso_C' then 'C' end as typ
  from public.endorsements x join policy p using(numero_apolice)
), env as (
  select *, raw -> ('endosso_'||typ) as envelope
  from e
), wr as (
  select *, envelope -> ('proposta_endosso_'||typ) as wrapper
  from env
), cleaned as (
  select *, coalesce(wrapper->'proposta',wrapper) as prop from wr
), signals as (
  select c.k,c.id,c.typ,
    upper(translate(concat_ws(' ',coalesce(prop->>'motivo_endosso',wrapper->>'motivo_endosso'),coalesce(prop->>'descricao_motivo_endosso',wrapper->>'descricao_motivo_endosso'),coalesce(prop->>'tipo_cancelamento',wrapper->>'tipo_cancelamento')),'áàâãäéêëíïóôõöúüçÁÀÂÃÄÉÊËÍÏÓÔÕÖÚÜÇ','aaaaaeeeiioooouucAAAAAEEEIIOOOOUUC')) as reason,
    array[c.numero_endosso, envelope->>'numero_documento_seguradora'] as docs,
    array[prop->>'numero_endosso_cancelado',wrapper->>'numero_endosso_cancelado',envelope->>'numero_endosso_cancelado'] as targets,
    c.numero_apolice
  from cleaned c
)
, resolved_sequences as (
  select m.k,m.typ,m.reason,
    case when cardinality(d.seqs)=1 then d.seqs[1] end as seq,
    case when cardinality(t.seqs)=1 then t.seqs[1] end as target
  from signals m
  cross join lateral (
    select array(select distinct case when v ~ '^[0-9]{1,6}$' then lpad(v,6,'0')
      when v ~ '^[0-9]+$' and length(v)=length(m.numero_apolice) and left(v,-6)=left(m.numero_apolice,-6) then right(v,6) end
      from unnest(m.docs) val cross join lateral (select trim(val) v) normalized where v is not null) as seqs
  ) d
  cross join lateral (
    select array(select distinct case when v ~ '^[0-9]{1,6}$' then lpad(v,6,'0')
      when v ~ '^[0-9]+$' and length(v)=length(m.numero_apolice) and left(v,-6)=left(m.numero_apolice,-6) then right(v,6) end
      from unnest(m.targets) val cross join lateral (select trim(val) v) normalized where v is not null) as seqs
  ) t
), reasons as (
  select k, bool_or(typ='A' and reason like '%RESILI%') as rescinded,
    bool_or(typ='C' and reason like '%INADIMPL%') as suspended,
    bool_or(typ='C') as has_c
  from resolved_sequences group by k
), usable_docs as (
  select distinct k,seq,typ,case when typ='C' then target end as target
  from resolved_sequences where not coalesce(seq='000000' and typ is null,false)
), docs as (
  select k, seq, typ, target from usable_docs
  union all select k,'000000','original',null from policy
), closure as (
  select r.k,
    not exists (select 1 from usable_docs d where d.k=r.k and (d.seq is null or d.seq='000000' or d.typ is null or d.typ not in ('A','B','C') or (d.typ='C' and (d.target is null or d.target>=d.seq)))) as valid,
    not exists (select 1 from docs d where d.k=r.k group by d.seq having count(*)>1) as consistent,
    (select count(*)=max(d.seq::int)+1 from docs d where d.k=r.k) as contiguous,
    not exists (select 1 from docs d where d.k=r.k and d.typ='C' and not exists (select 1 from docs a where a.k=d.k and a.seq=d.target and a.typ<>'C')) as known_targets,
    not exists (select 1 from docs d where d.k=r.k and d.typ<>'C' and not exists (select 1 from docs a where a.k=d.k and a.target=d.seq)) as no_survivor,
    not exists (
      select 1 from policy p join public.policy_billing b using(numero_apolice)
       where p.k=r.k and (
        coalesce(upper(trim(b.situacao_emissao)),'') not like 'CANCEL%'
        or not exists (select 1 from docs d where d.k=r.k and d.seq=case
           when trim(b.numero_endosso) ~ '^[0-9]{1,6}$' then lpad(trim(b.numero_endosso),6,'0')
           when trim(b.numero_endosso) ~ '^[0-9]+$' and length(trim(b.numero_endosso))=length(p.numero_apolice)
             and left(trim(b.numero_endosso),-6)=left(p.numero_apolice,-6) then right(trim(b.numero_endosso),6) end)
       )
    ) as raw_billing_closed
  from reasons r where r.has_c and not coalesce(r.rescinded,false) and not coalesce(r.suspended,false)
), classified as (
  select p.*, case
    when r.rescinded then 'Canceladas'
    when r.suspended then 'Suspensas'
    when c.valid and c.consistent and c.contiguous and c.known_targets and c.no_survivor then
      case when c.raw_billing_closed then 'Canceladas' else 'Revisao de cobranca' end
    else 'Ativas' end as situacao
  from profile_rows p left join reasons r using(k) left join closure c using(k)
)
select coalesce(situacao,'Total') as situacao,count(*) as apolices,
 count(*) filter(where profissao) as profissao,count(*) filter(where parentesco) as parentesco,
 count(*) filter(where participacao) as participacao,count(*) filter(where uf) as uf,
 count(*) filter(where municipio) as municipio,count(*) filter(where nascimento) as nascimento,
 count(*) filter(where vigencia) as vigencia,count(*) filter(where identificador) as identificador
from classified group by grouping sets ((situacao),()) order by situacao;

-- Cobertura e repetição do identificador candidato. A saída contém apenas contagens.
with insured as (
  select p.numero_apolice, nullif(btrim(s->>'id_pessoa_origem'), '') as origin
  from public.policies p
  cross join lateral jsonb_path_query(
    p.proposta::jsonb, '$.partes[*] ? (@.papel_parte == "SEGURADO")'
  ) s
), by_person as (
  select origin, count(distinct numero_apolice) as policies
  from insured where origin is not null group by origin
)
select (select count(distinct numero_apolice) from public.policies) as policies,
  (select count(distinct numero_apolice) from insured where origin is not null) as with_origin,
  count(*) as distinct_origins,
  count(*) filter (where policies > 1) as origins_in_multiple_policies
from by_person;
