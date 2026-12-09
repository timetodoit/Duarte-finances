-- 1. One area per adult, like the girls have: personal spending (nails, hair,
--    clothes, gym…) can be told apart. Geral moves to the end.
update public.areas set sort = 7 where slug = 'geral';

insert into public.areas (household_id, slug, name, icon, color, sort)
select h.id, v.slug, v.name, v.icon, v.color, v.sort from public.households h, (values
  ('duarte', 'Duarte', '👨', '#0f8b8d', 5),
  ('sara', 'Sara', '👩', '#e24d8b', 6)
) as v(slug, name, icon, color, sort)
on conflict (household_id, slug) do nothing;

-- 2. Personal care: nails, waxing, hairdresser, barber, beauty.
insert into public.categories (household_id, slug, name, kind, icon, color)
select h.id, 'cuidados-pessoais', 'Cuidados pessoais', 'expense', '💅', '#c86fd1'
from public.households h
on conflict (household_id, slug) do nothing;

-- 3. Cash: money earned or spent in notes never reaches the bank, so it is
--    entered by hand into a "Dinheiro" account. No balance is tracked for it.
alter table public.accounts drop constraint if exists accounts_type_check;
alter table public.accounts add constraint accounts_type_check
  check (type in ('checking', 'savings', 'card', 'cash', 'other'));

insert into public.accounts (household_id, name, type, currency)
select h.id, 'Dinheiro', 'cash', 'EUR'
from public.households h
where not exists (select 1 from public.accounts a where a.household_id = h.id and a.type = 'cash');
