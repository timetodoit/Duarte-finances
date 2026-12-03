-- Credit card (Cartão 1|2|3): purchases come in through the card account, so
-- the monthly card payment is a transfer (not spending), on both sides.
-- The bank only exposes the card's current statement (from 2026-11-18), so the
-- payments made before that stay as spending ("Cartão de crédito") — their
-- purchases are not in the app.

insert into public.categories (household_id, slug, name, kind, icon, color)
select h.id, 'cartao-credito', 'Cartão de crédito', 'expense', '💳', '#6a4ce2'
from public.households h
on conflict (household_id, slug) do nothing;

insert into public.category_rules (household_id, match_field, match_type, pattern, category_id, area_id, priority, source)
select h.id, 'merchant', 'contains', v.pattern, c.id, a.id, 40, 'seed'
from public.households h
cross join (values ('PAG.CTA.CART'), ('PAGAMENTO CTA CARTAO')) as v(pattern)
join public.categories c on c.household_id = h.id and c.slug = 'entre-contas'
join public.areas a on a.household_id = h.id and a.slug = 'geral';

update public.transactions t
set category_id = (select id from public.categories c where c.slug = 'cartao-credito' and c.household_id = t.household_id),
    area_id = (select id from public.areas a where a.slug = 'geral' and a.household_id = t.household_id),
    categorised_by = 'user',
    note = case when t.note = '' then 'Pagamento de cartão anterior aos movimentos do cartão na app' else t.note end
where t.description_raw like 'PAG.CTA.CART.%' and t.booked_at < '2026-12-01';

-- The card-side credit's merchant loses the word "PAGAMENTO"; match the full description.
update public.category_rules set match_field = 'description_raw' where pattern = 'PAGAMENTO CTA CARTAO' and source = 'seed';
