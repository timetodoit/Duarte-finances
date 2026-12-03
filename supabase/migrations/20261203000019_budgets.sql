-- Budgets (CLAUDE.md §8 v2): one budget per category / area, category budgets
-- include subcategories, and an alert at 80% and at 100% (once per month each).

create unique index budgets_category_uniq on public.budgets(household_id, category_id) where scope = 'category';
create unique index budgets_area_uniq on public.budgets(household_id, area_id) where scope = 'area';

create or replace view public.v_budget_status with (security_invoker = true) as
select b.id as budget_id, b.household_id, b.scope, b.category_id, b.area_id, b.amount as budget,
       date_trunc('month', (now() at time zone 'Europe/Lisbon'))::date as month,
       coalesce(sum(-v.amount), 0) as spent,
       round(coalesce(sum(-v.amount), 0) / b.amount, 4) as ratio
from public.budgets b
left join public.v_transactions v
  on v.household_id = b.household_id
 and v.effective_kind = 'expense'
 and v.month = date_trunc('month', (now() at time zone 'Europe/Lisbon'))::date
 and ((b.scope = 'category' and (v.root_category_id = b.category_id or v.category_id = b.category_id))
   or (b.scope = 'area' and v.area_id = b.area_id))
group by b.id;

-- At most one alert per budget, month and threshold.
create unique index alerts_budget_once on public.alerts
  (household_id, (payload->>'budget_id'), (payload->>'month'), (payload->>'threshold'))
  where type = 'budget';

-- Insert the alerts for budgets that crossed 80% / 100% this month. Going
-- straight past 100% gives only the 100% alert. Push (v2) listens to inserts.
create or replace function public.check_budget_alerts()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.alerts (household_id, type, payload)
  select s.household_id, 'budget',
         jsonb_build_object(
           'budget_id', s.budget_id,
           'month', s.month::text,
           'threshold', case when s.ratio >= 1 then 100 else 80 end,
           'scope', s.scope,
           'label', coalesce(c.name, a.name),
           'spent', s.spent,
           'budget', s.budget)
  from public.v_budget_status s
  left join public.categories c on c.id = s.category_id
  left join public.areas a on a.id = s.area_id
  where s.ratio >= 0.8
    and not exists (
      select 1 from public.alerts x
      where x.type = 'budget'
        and x.household_id = s.household_id
        and x.payload->>'budget_id' = s.budget_id::text
        and x.payload->>'month' = s.month::text
        and (x.payload->>'threshold')::int >= case when s.ratio >= 1 then 100 else 80 end)
  on conflict do nothing;
end;
$$;

create or replace function public.budget_alerts_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.check_budget_alerts();
  return null;
end;
$$;

revoke all on function public.check_budget_alerts() from public, anon, authenticated;
revoke all on function public.budget_alerts_trigger() from public, anon, authenticated;

-- Statement-level: one check per import / sync / edit, not per row.
create trigger transactions_budget_alerts
  after insert or update of amount, category_id, area_id, booked_at on public.transactions
  for each statement execute function public.budget_alerts_trigger();

create trigger budgets_budget_alerts
  after insert or update of amount, category_id, area_id on public.budgets
  for each statement execute function public.budget_alerts_trigger();
