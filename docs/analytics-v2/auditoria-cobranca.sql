-- Auditoria agregada de somente leitura. Confirme o projeto e o schema antes de executar.
-- O resultado real fica fora do Git. Nenhuma linha expõe apólices ou pessoas.
with classified as (
  select case
      when lower(btrim(status_pagamento)) like 'total%' then 'total'
      when lower(btrim(status_pagamento)) like 'abert%' then 'aberta'
      when lower(btrim(status_pagamento)) like 'parcial%' then 'parcial'
      else 'outra'
    end as pagamento,
    case
      when lower(btrim(situacao_emissao)) like 'ativ%' then 'ativa'
      when lower(btrim(situacao_emissao)) like 'cancel%' then 'cancelada'
      else 'outra'
    end as emissao,
    data_quitacao,
    data_vencimento
  from public.policy_billing
)
select pagamento, emissao, count(*) as linhas,
  count(*) filter (where data_quitacao is not null) as com_quitacao,
  count(*) filter (where data_vencimento is not null) as com_vencimento,
  count(*) filter (where data_quitacao > now()) as quitacao_futura,
  count(*) filter (where (data_quitacao at time zone 'UTC')::time < time '03:00:00') as quitacao_na_virada_utc
from classified
group by pagamento, emissao
order by emissao, pagamento;
