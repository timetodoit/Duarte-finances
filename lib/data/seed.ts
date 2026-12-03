import type { Account, Area, Category, CategoryRule } from "../types";

// Seed data (CLAUDE.md §7). Ids are readable slugs in the prototype;
// they become uuids in Supabase (supabase/migrations seed).

export const AREAS: Area[] = [
  { id: "area-casa", name: "Casa", icon: "🏠", color: "#257de0", sort: 1 },
  { id: "area-carro", name: "Carro", icon: "🚗", color: "#f47230", sort: 2 },
  { id: "area-benedita", name: "Benedita", icon: "🌼", color: "#00b894", sort: 3 },
  { id: "area-beatriz", name: "Beatriz", icon: "🎒", color: "#6a4ce2", sort: 4 },
  { id: "area-geral", name: "Geral", icon: "🧺", color: "#8a8a8a", sort: 5 },
];

const c = (
  id: string,
  name: string,
  icon: string,
  color: string,
  kind: Category["kind"] = "expense",
  parentId: string | null = null,
): Category => ({ id: `cat-${id}`, name, icon, color, kind, parentId });

export const CATEGORIES: Category[] = [
  c("supermercado", "Supermercado", "🛒", "#00b894"),
  c("restauracao", "Restauração", "🍽️", "#f47230"),
  c("combustivel", "Combustível", "⛽", "#ec4647"),
  c("transportes", "Transportes", "🚆", "#6a4ce2"),
  c("casa", "Casa", "🏠", "#257de0"),
  c("casa-luz", "Luz", "💡", "#257de0", "expense", "cat-casa"),
  c("casa-agua", "Água", "💧", "#257de0", "expense", "cat-casa"),
  c("casa-gas", "Gás", "🔥", "#257de0", "expense", "cat-casa"),
  c("casa-internet", "Internet/TV", "📡", "#257de0", "expense", "cat-casa"),
  c("credito-habitacao", "Crédito habitação", "🏦", "#1757ac"),
  c("seguros", "Seguros", "🛡️", "#008a17"),
  c("saude", "Saúde", "🩺", "#ee7fac"),
  c("educacao", "Educação", "📚", "#9887ef"),
  c("vestuario", "Vestuário", "👕", "#f2a600"),
  c("lazer", "Lazer", "🎭", "#e24d8b"),
  c("viagens", "Viagens", "✈️", "#338ced"),
  c("subscricoes", "Subscrições", "🔁", "#d28e05"),
  c("impostos", "Impostos e taxas", "🧾", "#666666"),
  c("manutencao", "Manutenção", "🔧", "#8a6d3b"),
  c("outros", "Outros", "📦", "#9c9c9c"),
  c("devolucoes", "Devoluções", "↩️", "#53c556"),
  c("salario", "Salário", "💼", "#0aac23", "income"),
  c("outros-rendimentos", "Outros rendimentos", "➕", "#53c556", "income"),
  c("entre-contas", "Entre contas", "🔄", "#9c9c9c", "transfer"),
];

export const ACCOUNTS: Account[] = [
  {
    id: "acc-santander",
    name: "Conta à ordem",
    bankName: "Santander",
    ibanLast4: "4821",
    type: "checking",
    currency: "EUR",
    balanceCents: 0,
    balanceAt: "2026-12-01",
    provider: "csv",
  },
  {
    id: "acc-poupanca",
    name: "Poupança",
    bankName: "Santander",
    ibanLast4: "9032",
    type: "savings",
    currency: "EUR",
    balanceCents: 0,
    balanceAt: "2026-12-01",
    provider: "csv",
  },
];

const r = (
  pattern: string,
  categoryId: string | null,
  areaId: string | null,
  priority = 10,
  matchType: CategoryRule["matchType"] = "contains",
): CategoryRule => ({
  id: `rule-seed-${pattern.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  matchField: "merchant",
  matchType,
  pattern,
  categoryId,
  areaId,
  priority,
  source: "seed",
  createdAt: "2026-05-01T00:00:00Z",
});

/** Starter rules. Patterns match the normalised merchant (uppercase, no accents). */
export const SEED_RULES: CategoryRule[] = [
  r("CONTINENTE", "cat-supermercado", "area-casa"),
  r("PINGO DOCE", "cat-supermercado", "area-casa"),
  r("LIDL", "cat-supermercado", "area-casa"),
  r("MERCADONA", "cat-supermercado", "area-casa"),
  r("AUCHAN", "cat-supermercado", "area-casa"),
  r("GALP", "cat-combustivel", "area-carro"),
  r("REPSOL", "cat-combustivel", "area-carro"),
  r("^BP\\b", "cat-combustivel", "area-carro", 10, "regex"),
  r("VIA VERDE", "cat-transportes", "area-carro"),
  r("CP COMBOIOS", "cat-transportes", "area-geral"),
  r("UBER", "cat-transportes", "area-geral"),
  r("EDP", "cat-casa-luz", "area-casa"),
  r("EPAL", "cat-casa-agua", "area-casa"),
  r("GOLDENERGY", "cat-casa-gas", "area-casa"),
  r("MEO", "cat-casa-internet", "area-casa"),
  r("PRESTACAO EMPRESTIMO", "cat-credito-habitacao", "area-casa", 20),
  r("FIDELIDADE", "cat-seguros", "area-casa"),
  r("TRANQUILIDADE", "cat-seguros", "area-carro"),
  r("FARMACIA", "cat-saude", "area-geral"),
  r("CUF", "cat-saude", "area-geral"),
  r("COLEGIO", "cat-educacao", "area-beatriz"),
  r("ZARA", "cat-vestuario", "area-geral"),
  r("PRIMARK", "cat-vestuario", "area-geral"),
  r("NETFLIX", "cat-subscricoes", "area-geral"),
  r("SPOTIFY", "cat-subscricoes", "area-geral"),
  r("ICLOUD", "cat-subscricoes", "area-geral"),
  r("AT AUTORIDADE TRIBUTARIA", "cat-impostos", "area-geral"),
  r("TRF P/ POUPANCA", "cat-entre-contas", "area-geral", 30),
  r("TRF DE CONTA ORDEM", "cat-entre-contas", "area-geral", 30),
  r("VENCIMENTO", "cat-salario", "area-geral", 30),
  r("UBER EATS", "cat-restauracao", "area-geral", 15),
  r("GLOVO", "cat-restauracao", "area-geral"),
  r("TELEPIZZA", "cat-restauracao", "area-geral"),
];
