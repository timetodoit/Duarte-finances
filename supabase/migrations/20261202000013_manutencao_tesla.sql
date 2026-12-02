-- Electric car: Tesla charges are maintenance (charging happens at home, inside
-- the electricity bill). New category "Manutenção"; the Tesla rule points to it.

insert into public.categories (household_id, slug, name, kind, icon, color)
select h.id, 'manutencao', 'Manutenção', 'expense', '🔧', '#8a6d3b'
from public.households h
on conflict (household_id, slug) do nothing;

update public.category_rules r
set category_id = (select id from public.categories c where c.slug = 'manutencao' and c.household_id = r.household_id),
    area_id = (select id from public.areas a where a.slug = 'carro' and a.household_id = r.household_id)
where r.pattern = 'TESLA' and r.source = 'seed';
