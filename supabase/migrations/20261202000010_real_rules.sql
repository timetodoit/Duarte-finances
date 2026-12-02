-- Starter rules for the merchants seen in the real Santander data (2026-12-02).
-- They can be changed or deleted in Definições → Regras.

delete from public.category_rules where source = 'seed' and pattern in ('TRF P/ POUPANCA', 'TRF DE CONTA ORDEM');

insert into public.category_rules (household_id, match_field, match_type, pattern, category_id, area_id, priority, source)
select h.id, 'merchant', v.match_type, v.pattern, c.id, a.id, v.priority, 'seed'
from public.households h cross join (values
  ('contains', 'TESLA', 'combustivel', 'carro', 10),
  ('contains', 'LUSOPONTE', 'transportes', 'carro', 10),
  ('contains', 'VODAFONE', 'casa-internet', 'casa', 10),
  ('contains', 'ALDRO ENERGIA', 'casa-luz', 'casa', 10),
  ('contains', 'AEGON', 'seguros', 'casa', 10),
  ('regex', '^APRIL\b', 'seguros', 'geral', 10),
  ('contains', 'MUNICIPIO', 'impostos', 'casa', 10),
  ('contains', 'IMPOSTO DO SELO', 'impostos', 'geral', 10),
  ('contains', 'MANUTENCAO DE CONTA', 'impostos', 'geral', 10),
  ('regex', '^COMISS', 'impostos', 'geral', 10),
  ('contains', 'SANTANDER AFORRO', 'entre-contas', 'geral', 30),
  ('contains', 'ORDENADO', 'salario', 'geral', 30),
  ('contains', 'MCDONALDS', 'restauracao', 'geral', 10),
  ('contains', 'CHURRASQUEIRA', 'restauracao', 'geral', 10),
  ('contains', 'PIZZA', 'restauracao', 'geral', 10),
  ('regex', '\bREST(AURANTE)?\b', 'restauracao', 'geral', 10),
  ('contains', 'OAKBERRY', 'restauracao', 'geral', 10),
  ('contains', 'PASTELARIA', 'restauracao', 'geral', 10),
  ('regex', '^FARM\b', 'saude', 'geral', 10),
  ('contains', 'LEROY MERLIN', 'casa', 'casa', 10),
  ('contains', 'APPLE.COM', 'subscricoes', 'geral', 10),
  ('contains', 'LEGO', 'lazer', 'geral', 10),
  ('contains', 'MODELISMO', 'lazer', 'geral', 10),
  ('contains', 'DIVERTELANDIA', 'lazer', 'geral', 10),
  ('regex', '^ATIV EXT.*BEATRIZ', 'educacao', 'beatriz', 20),
  ('regex', '^ATIV EXT.*BENEDITA', 'educacao', 'benedita', 20),
  ('contains', 'JARDIM INF', 'educacao', null, 20)
) as v(match_type, pattern, category_slug, area_slug, priority)
left join public.categories c on c.slug = v.category_slug and c.household_id = h.id
left join public.areas a on a.slug = v.area_slug and a.household_id = h.id;

-- Bank-linked accounts come named after the holder; show "Conta <primeiro nome>".
update public.accounts
set name = 'Conta ' || initcap(split_part(name, ' ', 1))
where external_id is not null and name ~ '^[A-ZÀ-Ü ]+$' and position(' ' in name) > 0;
