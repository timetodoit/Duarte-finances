-- Municipio do Seixal direct debit is the water bill.
update public.category_rules r
set category_id = (select id from public.categories c where c.slug = 'casa-agua' and c.household_id = r.household_id)
where r.pattern = 'MUNICIPIO' and r.source = 'seed';
