-- Analysis views (CLAUDE.md §4). security_invoker: RLS of the caller applies.
-- Transfers between own accounts are excluded from spending/income totals.

create view public.v_transactions with (security_invoker = true) as
select
  t.id, t.household_id, t.account_id, a.name as account_name, a.bank_name,
  t.booked_at, date_trunc('month', t.booked_at)::date as month,
  t.amount, t.description_raw, t.merchant, t.note,
  t.category_id, c.name as category_name, c.kind as category_kind,
  coalesce(c.parent_id, c.id) as root_category_id,
  coalesce(p.name, c.name) as root_category_name,
  t.area_id, ar.name as area_name,
  t.categorised_by,
  -- uncategorised money in counts as income, out as expense
  coalesce(c.kind, case when t.amount < 0 then 'expense' else 'income' end) as effective_kind
from public.transactions t
join public.accounts a on a.id = t.account_id
left join public.categories c on c.id = t.category_id
left join public.categories p on p.id = c.parent_id
left join public.areas ar on ar.id = t.area_id;

create view public.v_monthly_by_category with (security_invoker = true) as
select household_id, month, root_category_id as category_id, root_category_name as category_name,
       -sum(amount) as spent, count(*) as tx_count
from public.v_transactions
where effective_kind = 'expense'
group by household_id, month, root_category_id, root_category_name;

create view public.v_monthly_by_area with (security_invoker = true) as
select household_id, month, area_id, area_name,
       -sum(amount) as spent, count(*) as tx_count
from public.v_transactions
where effective_kind = 'expense'
group by household_id, month, area_id, area_name;

create view public.v_monthly_totals with (security_invoker = true) as
select household_id, month,
       -sum(amount) filter (where effective_kind = 'expense') as spent,
       sum(amount) filter (where effective_kind = 'income') as received,
       sum(amount) filter (where effective_kind in ('expense', 'income')) as saved
from public.v_transactions
group by household_id, month;

create view public.v_uncategorised with (security_invoker = true) as
select id, household_id, account_id, booked_at, amount, description_raw, merchant, note
from public.transactions
where category_id is null;

create view public.v_budget_status with (security_invoker = true) as
select b.id as budget_id, b.household_id, b.scope, b.category_id, b.area_id, b.amount as budget,
       date_trunc('month', (now() at time zone 'Europe/Lisbon'))::date as month,
       coalesce(sum(-v.amount), 0) as spent,
       round(coalesce(sum(-v.amount), 0) / b.amount, 4) as ratio
from public.budgets b
left join public.v_transactions v
  on v.household_id = b.household_id
 and v.effective_kind = 'expense'
 and v.month = date_trunc('month', (now() at time zone 'Europe/Lisbon'))::date
 and ((b.scope = 'category' and v.root_category_id = b.category_id) or (b.scope = 'area' and v.area_id = b.area_id))
group by b.id;

create view public.v_recurring with (security_invoker = true) as
select id, household_id, merchant, avg_amount, last_amount, interval, next_expected, status
from public.recurring;

create view public.v_goals with (security_invoker = true) as
select id, household_id, name, target_amount, current_amount, target_date, area_id,
       case when target_amount > 0 then round(current_amount / target_amount, 4) end as progress
from public.goals;

create view public.v_loans with (security_invoker = true) as
select l.id, l.household_id, l.name, l.principal, l.outstanding, l.rate, l.spread, l.euribor_index,
       l.installment, l.start_date, l.end_date, l.area_id,
       (select count(*) from public.transactions t
         where t.household_id = l.household_id and l.match_pattern is not null
           and t.merchant ilike '%' || l.match_pattern || '%') as installments_paid
from public.loans l;

revoke all on public.v_transactions, public.v_monthly_by_category, public.v_monthly_by_area,
  public.v_monthly_totals, public.v_uncategorised, public.v_budget_status, public.v_recurring,
  public.v_goals, public.v_loans from anon;
