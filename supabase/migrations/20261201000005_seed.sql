-- Seed (CLAUDE.md §7): one household, starter categories, areas and rules.
-- Generated from lib/data/seed.ts — keep both in sync.

insert into public.households (name) values ('Casa');

insert into public.areas (household_id, slug, name, icon, color, sort)
select h.id, v.slug, v.name, v.icon, v.color, v.sort from public.households h, (values
  ('casa', 'Casa', '🏠', '#257de0', 1),
  ('carro', 'Carro', '🚗', '#f47230', 2),
  ('benedita', 'Benedita', '🌼', '#00b894', 3),
  ('beatriz', 'Beatriz', '🎒', '#6a4ce2', 4),
  ('geral', 'Geral', '🧺', '#8a8a8a', 5)
) as v(slug, name, icon, color, sort);

insert into public.categories (household_id, slug, name, kind, icon, color)
select h.id, v.slug, v.name, v.kind, v.icon, v.color from public.households h, (values
  ('supermercado', 'Supermercado', 'expense', '🛒', '#00b894'),
  ('restauracao', 'Restauração', 'expense', '🍽️', '#f47230'),
  ('combustivel', 'Combustível', 'expense', '⛽', '#ec4647'),
  ('transportes', 'Transportes', 'expense', '🚆', '#6a4ce2'),
  ('casa', 'Casa', 'expense', '🏠', '#257de0'),
  ('credito-habitacao', 'Crédito habitação', 'expense', '🏦', '#1757ac'),
  ('seguros', 'Seguros', 'expense', '🛡️', '#008a17'),
  ('saude', 'Saúde', 'expense', '🩺', '#ee7fac'),
  ('educacao', 'Educação', 'expense', '📚', '#9887ef'),
  ('vestuario', 'Vestuário', 'expense', '👕', '#f2a600'),
  ('lazer', 'Lazer', 'expense', '🎭', '#e24d8b'),
  ('viagens', 'Viagens', 'expense', '✈️', '#338ced'),
  ('subscricoes', 'Subscrições', 'expense', '🔁', '#d28e05'),
  ('impostos', 'Impostos e taxas', 'expense', '🧾', '#666666'),
  ('outros', 'Outros', 'expense', '📦', '#9c9c9c'),
  ('salario', 'Salário', 'income', '💼', '#0aac23'),
  ('outros-rendimentos', 'Outros rendimentos', 'income', '➕', '#53c556'),
  ('entre-contas', 'Entre contas', 'transfer', '🔄', '#9c9c9c')
) as v(slug, name, kind, icon, color);

insert into public.categories (household_id, slug, name, kind, icon, color, parent_id)
select h.id, v.slug, v.name, v.kind, v.icon, v.color, p.id
from public.households h, (values
  ('casa-luz', 'Luz', 'expense', '💡', '#257de0', 'casa'),
  ('casa-agua', 'Água', 'expense', '💧', '#257de0', 'casa'),
  ('casa-gas', 'Gás', 'expense', '🔥', '#257de0', 'casa'),
  ('casa-internet', 'Internet/TV', 'expense', '📡', '#257de0', 'casa')
) as v(slug, name, kind, icon, color, parent_slug)
join public.categories p on p.slug = v.parent_slug;

insert into public.category_rules (household_id, match_field, match_type, pattern, category_id, area_id, priority, source)
select h.id, 'merchant', v.match_type, v.pattern, c.id, a.id, v.priority, 'seed'
from public.households h, (values
  ('contains', 'CONTINENTE', 'supermercado', 'casa', 10),
  ('contains', 'PINGO DOCE', 'supermercado', 'casa', 10),
  ('contains', 'LIDL', 'supermercado', 'casa', 10),
  ('contains', 'MERCADONA', 'supermercado', 'casa', 10),
  ('contains', 'AUCHAN', 'supermercado', 'casa', 10),
  ('contains', 'GALP', 'combustivel', 'carro', 10),
  ('contains', 'REPSOL', 'combustivel', 'carro', 10),
  ('regex', '^BP\b', 'combustivel', 'carro', 10),
  ('contains', 'VIA VERDE', 'transportes', 'carro', 10),
  ('contains', 'CP COMBOIOS', 'transportes', 'geral', 10),
  ('contains', 'UBER', 'transportes', 'geral', 10),
  ('contains', 'EDP', 'casa-luz', 'casa', 10),
  ('contains', 'EPAL', 'casa-agua', 'casa', 10),
  ('contains', 'GOLDENERGY', 'casa-gas', 'casa', 10),
  ('contains', 'MEO', 'casa-internet', 'casa', 10),
  ('contains', 'PRESTACAO EMPRESTIMO', 'credito-habitacao', 'casa', 20),
  ('contains', 'FIDELIDADE', 'seguros', 'casa', 10),
  ('contains', 'TRANQUILIDADE', 'seguros', 'carro', 10),
  ('contains', 'FARMACIA', 'saude', 'geral', 10),
  ('contains', 'CUF', 'saude', 'geral', 10),
  ('contains', 'COLEGIO', 'educacao', 'beatriz', 10),
  ('contains', 'ZARA', 'vestuario', 'geral', 10),
  ('contains', 'PRIMARK', 'vestuario', 'geral', 10),
  ('contains', 'NETFLIX', 'subscricoes', 'geral', 10),
  ('contains', 'SPOTIFY', 'subscricoes', 'geral', 10),
  ('contains', 'ICLOUD', 'subscricoes', 'geral', 10),
  ('contains', 'AT AUTORIDADE TRIBUTARIA', 'impostos', 'geral', 10),
  ('contains', 'TRF P/ POUPANCA', 'entre-contas', 'geral', 30),
  ('contains', 'TRF DE CONTA ORDEM', 'entre-contas', 'geral', 30),
  ('contains', 'VENCIMENTO', 'salario', 'geral', 30),
  ('contains', 'UBER EATS', 'restauracao', 'geral', 15),
  ('contains', 'GLOVO', 'restauracao', 'geral', 10),
  ('contains', 'TELEPIZZA', 'restauracao', 'geral', 10)
) as v(match_type, pattern, category_slug, area_slug, priority)
left join public.categories c on c.slug = v.category_slug
left join public.areas a on a.slug = v.area_slug;
