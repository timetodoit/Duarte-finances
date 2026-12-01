# Finanças da Casa

PWA privada para as finanças da casa. A especificação completa está em [`CLAUDE.md`](./CLAUDE.md).

## Estado atual: protótipo da v1

Os ecrãs da v1 funcionam com **dados de teste** (maio a dezembro de 2026, fictícios) guardados no
`localStorage` do dispositivo. Ainda não há Supabase, autenticação nem ligação ao banco.

| Ecrã | O que já faz |
|---|---|
| Início | Gasto do mês até hoje vs mês anterior, movimentos por categorizar, últimos movimentos |
| Movimentos | Lista por dia, pesquisa, filtros (conta, categoria, área, datas, valor), editar categoria/área/nota, «Aplicar sempre a…» cria regra |
| Importar CSV | Parser NetBanco (`;`, `dd-mm-aaaa`, vírgula decimal, UTF-8/Latin-1), deteção de repetidos por hash, resumo novas/repetidas/com erro |
| Resumo | Gasto/recebido/poupança, gráfico de 7 meses, por categoria e por área vs mês anterior e média de 6 meses |
| Definições | Contas, regras (apagar), categorias, áreas, repor dados de teste |

Orçamentos, Subscrições, Objetivos e Relatórios aparecem como «Chega na v2/v3».

Há um ficheiro de exemplo em `public/exemplo-netbanco.csv` (Latin-1) para experimentar a importação.

## Desenvolvimento

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # testes (parser CSV, hash, regras, resumo)
npm run build
```

## Estrutura

```
app/(app)/…          ecrãs (inicio, movimentos, resumo, …)
components/          UI partilhada
lib/i18n/pt.ts       todos os textos da UI
lib/import/          parser CSV, normalização, hash
lib/rules/           motor de categorização
lib/summary.ts       cálculos do resumo mensal
lib/data/            seed (categorias, áreas, regras) e dados de teste
lib/store/           camada de dados do protótipo → substituída pelo Supabase
```

## Próximos passos

1. Rever o protótipo.
2. Confirmar o formato real do CSV do NetBanco.
3. Supabase (Frankfurt): schema + RLS + seed, auth com 2FA, trocar `lib/store` pela base de dados.
