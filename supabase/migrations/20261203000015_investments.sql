-- Investments: money moved to investment accounts (e.g. the German Giro used
-- for investing, Santander Aforro). Not spending: shown apart in the summary.

alter table public.categories drop constraint if exists categories_kind_check;
alter table public.categories add constraint categories_kind_check check (kind in ('expense', 'income', 'transfer', 'investment'));

insert into public.categories (household_id, slug, name, kind, icon, color)
select h.id, 'investimentos', 'Investimentos', 'investment', '📈', '#0aac23'
from public.households h
on conflict (household_id, slug) do nothing;

-- Transfers from Conta Duarte to Duarte's own other (German) account, and Santander Aforro.
insert into public.category_rules (household_id, match_field, match_type, pattern, category_id, area_id, priority, source)
select h.id, 'merchant', 'contains', 'TRF P/ DUARTE NUNO FARINHA', c.id, a.id, 40, 'seed'
from public.households h
join public.categories c on c.household_id = h.id and c.slug = 'investimentos'
join public.areas a on a.household_id = h.id and a.slug = 'geral';

update public.category_rules r
set category_id = (select id from public.categories c where c.slug = 'investimentos' and c.household_id = r.household_id)
where r.pattern = 'SANTANDER AFORRO' and r.source = 'seed';

-- Monthly totals with invested money apart.
create or replace view public.v_monthly_totals with (security_invoker = true) as
select household_id, month,
       -sum(amount) filter (where effective_kind = 'expense') as spent,
       sum(amount) filter (where effective_kind = 'income') as received,
       sum(amount) filter (where effective_kind in ('expense', 'income')) as saved,
       -sum(amount) filter (where effective_kind = 'investment') as invested
from public.v_transactions
group by household_id, month;
