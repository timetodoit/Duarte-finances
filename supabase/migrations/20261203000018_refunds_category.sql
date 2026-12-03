-- Generic "Devoluções" (refunds) category: money back that reduces spending,
-- when the user doesn't pick the original expense category.
insert into public.categories (household_id, slug, name, kind, icon, color)
select h.id, 'devolucoes', 'Devoluções', 'expense', '↩️', '#53c556'
from public.households h
on conflict (household_id, slug) do nothing;
