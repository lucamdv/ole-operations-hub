-- One immutable baseline per captured month. The dashboard only reads saved results.
create table receipt_closing.estimates (
  as_of date primary key references receipt_closing.cuts(as_of),
  frozen_at timestamptz not null default clock_timestamp(),
  estimate jsonb not null
);
alter table receipt_closing.estimates enable row level security;
revoke all on receipt_closing.estimates from public, anon, authenticated, service_role;

create or replace function public.receipt_month_ends() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(c) order by as_of desc),'[]'::jsonb)
  from (select as_of,captured_at,documents,billing from receipt_closing.cuts s
        where not exists(select from receipt_closing.estimates e where e.as_of=s.as_of)
        order by as_of desc) c
$$;

create function public.freeze_receipt_estimate(
  p_day date, p_total bigint, p_renewals bigint, p_members jsonb
) returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  source_time timestamptz;
  target date := p_day + 1;
  members jsonb;
  valid boolean;
begin
  select captured_at into strict source_time from receipt_closing.cuts where as_of=p_day;
  if p_total is null or p_total not between 0 and 9007199254740991 or
     p_renewals is null or p_renewals not between 0 and p_total or
     jsonb_typeof(p_members) is distinct from 'array' then
    raise exception 'Invalid forecast parameters';
  end if;
  select count(*)>0 and count(distinct key)=count(*) and sum("usdCents")=p_total
    and coalesce(sum("usdCents") filter(where key like 'renewal:%'),0)=p_renewals
    and count(*) filter(where
      (key ~ '^billing:[^:[:space:]]+:[0-9]{6}:[0-9]+$' or
       key ~ '^renewal:[^:[:space:]]+:[0-9]{4}-[0-9]{2}-[0-9]{2}:(monthly|annual)$')
      and "usdCents" between 0 and p_total and date="dueDate"
      and date>=target and date<target+interval '1 month')=count(*),
    jsonb_agg(to_jsonb(m) order by key)
    into valid,members
    from jsonb_to_recordset(p_members) m(key text, date date, "dueDate" date, "usdCents" bigint);
  if valid is not true then raise exception 'Invalid forecast population'; end if;
  insert into receipt_closing.estimates(as_of,estimate)
  values(p_day,jsonb_build_object(
    'month',to_char(target,'YYYY-MM'),'asOf',p_day,'capturedAt',source_time,
    'status','partial','captureBasis','estimated_close','thresholdDays',10,
    'usdCents',p_total,'estimatedUsdCents',p_renewals,'population',members
  )) on conflict do nothing;
  return found;
end $$;

create function public.frozen_receipt_estimates() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(estimate order by as_of desc),'[]'::jsonb) from receipt_closing.estimates
$$;
revoke all on function public.freeze_receipt_estimate(date,bigint,bigint,jsonb),
  public.frozen_receipt_estimates(), public.receipt_month_ends() from public, anon, authenticated;
grant execute on function public.freeze_receipt_estimate(date,bigint,bigint,jsonb),
  public.frozen_receipt_estimates(), public.receipt_month_ends() to service_role;
