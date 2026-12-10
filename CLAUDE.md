# Finanças da Casa — CLAUDE.md

Especificação do projeto para o Claude Code. Lê este ficheiro inteiro antes de começar e segue a ordem da secção 14.

---

## 1. Visão geral

PWA privada para gerir as finanças da casa. Dois utilizadores (Duarte e mulher), **tudo partilhado**: ambos veem todas as contas e todos os movimentos.

**Regras base**
- Acesso aos bancos **só de leitura**. Sem pagamentos nem transferências.
- **Sem API de IA dentro da app.** Toda a análise com IA corre no Claude, através de tarefas agendadas na subscrição do Duarte (secção 9).
- Dados alojados na UE. Registo público desligado.
- UI em **pt-PT**. Código, tabelas e variáveis em inglês.

---

## 2. Stack e alojamento

| Camada | Escolha |
|---|---|
| Framework | Next.js (App Router), TypeScript |
| UI | Tailwind CSS, GSAP para micro-animações |
| Base de dados / Auth | Supabase (Postgres, Auth, Vault, Edge Functions, pg_cron) |
| Alojamento | Vercel (região `fra1`), deploy via GitHub |
| Região Supabase | `eu-central-1` (Frankfurt) |
| Gráficos | Recharts |
| Push | Web Push (VAPID), pacote `web-push` |
| Banco (fase 2) | Enable Banking (PSD2, AIS) |

---

## 3. Arquitetura

```
Santander ──► Enable Banking ──► sync diário (Edge Function + pg_cron) ──► Supabase
NetBanco CSV ─────────────────► importação na app ─────────────────────────► Supabase
                                                                               ▲   │
PWA (Next.js, Vercel) ◄──────────── leitura/escrita com RLS ───────────────────┘   │
                                                                                   │
Claude (tarefas agendadas + chat) ── role claude_agent: lê views, escreve insights/suggestions
                                                                                   │
alerts / insights inseridos ──► Database Webhook ──► Edge Function ──► Web Push (2 telemóveis)
```

- A sincronização bancária **não depende do Claude**. Corre sozinha.
- Categorias, orçamentos e alertas são calculados em SQL/código, sem IA.

---

## 4. Modelo de dados

Todas as tabelas têm `id uuid pk`, `household_id uuid` (exceto `households`), `created_at`, `updated_at`.

| Tabela | Campos principais | Notas |
|---|---|---|
| `households` | `name` | Uma única casa |
| `members` | `user_id → auth.users`, `display_name`, `notify bool` | Duarte e mulher |
| `bank_connections` | `provider` (`enable_banking`/`csv`), `aspsp_name`, `session_id`, `valid_until`, `status`, `vault_secret_id` | Token no Vault, nunca em texto |
| `accounts` | `connection_id`, `name`, `iban_last4`, `type`, `currency`, `balance`, `balance_at` | |
| `transactions` | `account_id`, `booked_at date`, `amount numeric(12,2)` (negativo = saída), `description_raw`, `merchant` (normalizado), `category_id`, `area_id`, `categorised_by` (`rule`/`user`/`claude`), `external_id`, `hash`, `import_batch_id`, `note` | `unique(account_id, hash)` |
| `import_batches` | `account_id`, `source`, `file_name`, `rows_total`, `rows_new`, `rows_dup` | |
| `categories` | `name`, `parent_id`, `kind` (`expense`/`income`/`transfer`), `icon`, `color` | Transferências entre contas próprias ficam fora dos totais |
| `areas` | `name`, `icon`, `color`, `sort` | Casa, Carro, Benedita, Beatriz, Geral |
| `category_rules` | `match_field`, `match_type` (`contains`/`regex`/`equals`), `pattern`, `category_id`, `area_id`, `priority`, `source` (`user`/`claude_approved`) | |
| `budgets` | `scope` (`category`/`area`), `category_id`, `area_id`, `amount`, `period` (`month`) | Alerta aos 80% e 100% |
| `recurring` | `merchant`, `avg_amount`, `last_amount`, `interval` (`monthly`/`yearly`/…), `next_expected`, `status` (`active`/`cancelled`/`ignored`) | Subscrições detetadas |
| `goals` | `name`, `target_amount`, `current_amount`, `target_date`, `area_id` | Atualização manual em v2 |
| `loans` | `name`, `principal`, `outstanding`, `rate`, `spread`, `euribor_index`, `installment`, `start_date`, `end_date`, `area_id`, `match_pattern` | Crédito habitação; prestações ligadas por `match_pattern` |
| `alerts` | `type` (`unusual`/`duplicate`/`budget`/`price_increase`), `transaction_id`, `payload jsonb`, `seen_at` | |
| `insights` | `kind` (`weekly`/`monthly`), `period_start`, `period_end`, `title`, `body_md`, `highlights jsonb` | Escritas pelo Claude |
| `merchant_hints` | `pattern`, `title`, `body`, `category_id`, `area_id`, `confidence` (`high`/`medium`/`low`), `source` | Pistas do Claude para nomes pouco claros; mostradas ao categorizar, nunca aplicadas sozinhas |
| `suggestions` | `transaction_id`, `category_id`, `area_id`, `rule_pattern`, `reason`, `status` (`pending`/`approved`/`rejected`) | Escritas pelo Claude |
| `push_subscriptions` | `member_id`, `endpoint`, `p256dh`, `auth`, `user_agent` | |

**Views para análise** (usadas pela app e pelo Claude):
`v_transactions`, `v_monthly_by_category`, `v_monthly_by_area`, `v_budget_status`, `v_recurring`, `v_goals`, `v_loans`, `v_uncategorised`.

---

## 5. Auth e segurança

- **Supabase Auth**: passkey ou magic link, com **2FA (TOTP) obrigatório**.
- Registo público desligado. Lista de emails autorizados (`ALLOWED_EMAILS`), verificada num hook de auth.
- **RLS em todas as tabelas**. Política base:
  ```sql
  create policy household_rw on transactions
    for all using (household_id in (select household_id from members where user_id = auth.uid()))
    with check (household_id in (select household_id from members where user_id = auth.uid()));
  ```
- Chave privada da Enable Banking e tokens de sessão no **Vault** ou em secrets das Edge Functions. Nunca chegam ao browser.
- **Role `claude_agent`**: `select` só nas views da secção 4. `insert` só em `insights`, `suggestions` e `merchant_hints`. Sem acesso a `bank_connections` nem ao Vault.
- Cabeçalhos de segurança (CSP, HSTS), cookies `httpOnly`, logout automático após 30 dias sem uso.

---

## 6. Ligação ao banco

### Fase 1 — importação CSV (NetBanco)
- Upload na app (`/movimentos/importar`).
- Parser configurável: separador `;`, datas `dd-mm-aaaa`, decimais com vírgula, `€`, encoding latin1 ou UTF-8. **Confirmar com um ficheiro real antes de fixar o formato.**
- Hash por linha: `account_id + booked_at + amount + description_raw normalizada` → sem duplicados ao reimportar.
- Resumo no fim: novas, duplicadas, com erro.

### Fase 2 — Enable Banking (sync diário)
- Autenticação da app com JWT assinado (RS256) pela chave privada.
- Fluxo: escolher banco → `POST /auth` → redirect para o banco → callback `/api/bank/callback` → `POST /sessions` → guardar sessão no Vault.
- Sync diário às 06:00 (pg_cron → Edge Function): saldos + movimentos desde o último `booked_at` menos 5 dias (para apanhar movimentos pendentes).
- Mesma lógica de hash/`external_id` que a importação.
- Consentimento expira (até 180 dias, conforme o banco). Avisar por push 7 dias antes e mostrar botão "Renovar ligação".

---

## 7. Categorias e áreas

Cada movimento tem **categoria** (o quê) e **área** (para quem/onde). Ex.: Combustível · Carro; Escola · Beatriz.

**Áreas iniciais**: Casa, Carro, Benedita, Beatriz, Geral.

**Categorias iniciais**: Supermercado, Restauração, Combustível, Transportes, Casa (Luz, Água, Gás, Internet/TV), Crédito habitação, Seguros, Saúde, Educação, Vestuário, Lazer, Viagens, Subscrições, Impostos e taxas, Outros. Receitas: Salário, Outros rendimentos. Transferências: Entre contas.

**Atribuição** (por esta ordem):
1. Categoria definida à mão pelo utilizador
2. Regras (`category_rules`, por prioridade)
3. Sem categoria → aparece em `v_uncategorised` para o Claude sugerir

**Aprender com correções**: quando o utilizador muda a categoria/área de um movimento, a app pergunta "Aplicar sempre a «MERCHANT»?" e cria a regra.

**Sugestões do Claude**: lista em Início com aprovar/rejeitar num toque. Aprovar aplica ao movimento e cria regra (`source = claude_approved`).

---

## 8. Funcionalidades por versão

### v1 — base
- [x] Projeto, Supabase, auth (palavra-passe/link + TOTP), schema + RLS
- [x] Importação CSV (falta confirmar com ficheiro real do NetBanco)
- [x] **Movimentos**: lista com pesquisa e filtros (conta, categoria, área, intervalo, valor, tipo)
- [x] Categorias + áreas + regras + aprender com correções
- [x] **Resumo mensal**: gastos por categoria e por área, vs mês anterior e média de 6 meses; Investido à parte

*Feito quando*: importamos 3 meses de CSV, ≥80% dos movimentos ficam categorizados e o resumo mensal bate certo com o extrato.

### v2 — planeamento e alertas
- [x] **Orçamentos** por categoria ou área, com alerta aos 80% e 100% — alertas gerados em SQL (`check_budget_alerts`, trigger em `transactions`/`budgets`); o push fica com as notificações
- [x] **Subscrições**: deteção (mesmo comerciante, valor ±10%, intervalo regular, ≥3 ocorrências) e alerta de aumento de preço (>5%) — no ecrã e no Início; o que tiver a categoria Subscrições aparece sempre (um por preço, a partir de 2 cobranças; com menos, em "Por confirmar", fora do total); push fica com as notificações
- [x] **Investimentos** (Mais → Investimentos): categoria `investment`, total acumulado, mês a mês e por destino; não conta como gasto nem orçamento, mas sai do "Sobrou" no Resumo (recebido − gasto − investido). Total = o que foi posto, não o valor de mercado
- [ ] **Objetivos de poupança** com progresso
- [ ] **Crédito habitação**: capital em dívida, prestação, taxa, prestações pagas ligadas aos movimentos
- [ ] **Alertas**:
  - Movimento invulgar: >3× a mediana do comerciante nos últimos 6 meses, ou acima do percentil 95 da categoria; mínimo 50 €
  - Cobrança duplicada: mesmo valor e comerciante em ≤48 h
- [ ] PWA instalável + push para os dois telemóveis

*Feito quando*: os dois recebem push de um alerta de teste e um orçamento ultrapassado gera alerta.

### v3 — banco em direto e Claude
- [x] Enable Banking + sync diário (06:00 UTC) — renovação de consentimento: botão "Renovar"; aviso 7 dias antes fica com o push
- [ ] Role `claude_agent` + views
- [ ] Ecrã de insights e sugestões
- [ ] Tarefas agendadas do Claude (secção 9)

*Feito quando*: o sync corre 7 dias seguidos sem erros e o primeiro relatório semanal aparece na app.

**Fora de âmbito (decidido)**: saldo total em destaque, contas privadas, divisão de despesas entre os dois, fotos de recibos, previsão de fim de mês, calendário de contas a pagar, ajuda IRS/e-Fatura, despesas do estúdio, património líquido, exportação, alertas de comissões e de saldo baixo.

---

## 9. Camada Claude (subscrição, sem API)

O Claude acede ao Supabase pelo conector MCP, **limitado a este projeto** (`project_ref`). Cada consulta corre dentro de uma transação com `set local role claude_agent;`.

> Nota: o `set local role` é uma convenção que as tarefas seguem, não uma barreira técnica, porque o conector tem acesso de administrador. Ver decisões em aberto (secção 13).

### Check-up semanal — segunda-feira, 08:12
Lê a semana anterior e escreve em `insights` (`kind = weekly`):
- Estado dos orçamentos (em risco ou ultrapassados)
- Movimentos invulgares e alertas da semana
- Subscrições novas ou mais caras
- Sugestões de categoria para tudo o que está em `v_uncategorised` → `suggestions`
- Nomes de comerciante pouco claros e novos → `merchant_hints` (só nomes de empresas; nunca pesquisar nomes de pessoas)

### Relatório mensal — dia 1, 08:23
Lê o mês anterior e escreve em `insights` (`kind = monthly`):
- Total gasto e recebido, investido no mês e total investido, o que sobrou
- Top 5 categorias e as 5 áreas, vs mês anterior e média de 6 meses
- Orçamentos cumpridos/falhados
- Progresso dos objetivos e do crédito habitação
- 2–3 observações concretas (sem conselhos de investimento)

### Formato do insight
- `title`: uma linha (ex.: "Novembro: 2 340 €, −8% vs outubro")
- `body_md`: até 12 linhas, pt-PT, tom direto
- `highlights`: `[{ "label": "...", "value": "...", "trend": "up|down|flat" }]`

Cada insight inserido dispara push para os dois.

### Perguntas no chat
Perguntas livres no Claude ("quanto gastámos no Carro este ano?"). O Claude consulta as views com o mesmo role.

---

## 10. PWA e notificações

- `manifest.webmanifest` (nome "Finanças", ícones 192/512, `display: standalone`, cor de tema).
- Service worker: cache dos assets e da última leitura de Início (para abrir offline).
- iOS: push só com a app adicionada ao ecrã principal (iOS 16.4+). Mostrar instruções em Definições.
- Push enviado por uma Edge Function chamada por Database Webhook em `insert` de `alerts` e `insights`.
- Tipos de push: alerta invulgar, cobrança duplicada, orçamento a 80%/100%, aumento de subscrição, novo relatório, ligação ao banco a expirar.

---

## 11. Ecrãs

| Ecrã | Conteúdo |
|---|---|
| **Início** | Último insight do Claude, orçamentos do mês, alertas por ver, sugestões pendentes |
| **Movimentos** | Lista, pesquisa, filtros, editar categoria/área/nota, importar CSV |
| **Resumo** | Mês por categoria e por área, comparação com mês anterior e média |
| **Orçamentos** | Lista com barras de progresso, criar/editar |
| **Investimentos** | Total investido, investido por mês, por destino |
| **Subscrições** | Recorrentes detetadas, próxima cobrança, histórico de preço, marcar como cancelada |
| **Objetivos** | Objetivos de poupança e crédito habitação |
| **Relatórios** | Histórico de insights semanais e mensais |
| **Definições** | Contas e ligações, categorias, áreas, regras, notificações, membros |

Navegação mobile: barra inferior com Início, Movimentos, Resumo, Orçamentos, Mais.

---

## 12. Variáveis de ambiente

| Variável | Onde |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Público |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Público |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Público |
| `SUPABASE_SERVICE_ROLE_KEY` | Servidor |
| `VAPID_PRIVATE_KEY` | Servidor / Edge Function |
| `VAPID_SUBJECT` | Servidor |
| `ALLOWED_EMAILS` | Servidor |
| `ENABLE_BANKING_APP_ID` | Edge Function |
| `ENABLE_BANKING_PRIVATE_KEY` | Edge Function (secret) |
| `ENABLE_BANKING_REDIRECT_URL` | Servidor |
| `CRON_SECRET` | Servidor / Edge Function |

---

## 13. Decisões em aberto

- [x] Enable Banking: modo **restricted** (grátis, só contas próprias ligadas no Control Panel), suporta o Santander Totta. App "Finanças da Casa", ambiente PRODUCTION, Application ID `3f9ce028-7318-4b8d-9f6e-ec823adabb4d`, redirect `https://financas-casa-wheat-tau.vercel.app/api/bank/callback`. A chave privada (`.pem`) fica com o Duarte, nunca no repositório.
- [ ] Banco da mulher: qual é, e se é suportado.
- [ ] Formato exato do CSV do NetBanco (precisa de um ficheiro real).
- [ ] Acesso do Claude: (a) conector com escrita + `set local role` por convenção, ou (b) conector em modo só de leitura e os insights escritos por outra via.
- [ ] Vercel Hobby (uso pessoal) vs Pro.
- [ ] Supabase Free (pausa após 7 dias sem uso; o cron diário evita) vs Pro.
- [ ] Domínio.

---

## 14. Primeiros passos (Claude Code)

1. Criar projeto Next.js + TypeScript + Tailwind; ligar ao GitHub.
2. Criar projeto Supabase em Frankfurt; migrações em `supabase/migrations`.
3. Schema da secção 4 + RLS + seed (household, categorias, áreas).
4. Auth: passkey/magic link, 2FA, lista de emails autorizados.
5. Importação CSV com hash e resumo.
6. Ecrã Movimentos com filtros e edição.
7. Regras + "aplicar sempre".
8. Resumo mensal.
9. Parar, rever com o Duarte, depois v2.

**Estrutura de pastas**
```
/app
  /(auth)/login
  /(app)/inicio
  /(app)/movimentos
  /(app)/resumo
  /(app)/orcamentos
  /(app)/subscricoes
  /(app)/objetivos
  /(app)/relatorios
  /(app)/definicoes
  /api/bank/callback
  /api/push/subscribe
/components
/lib
  /supabase
  /import        # parser CSV, hash
  /rules         # motor de categorização
  /detect        # invulgares, duplicados, recorrentes
/supabase
  /migrations
  /functions
    /bank-sync
    /push-send
    /detect-run
/public
  manifest.webmanifest
  sw.js
```

**Convenções**
- Valores sempre em `numeric`, nunca `float`. Formatar com `Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' })`.
- Datas em `date` (dia contábil), fuso `Europe/Lisbon`.
- Textos da UI num único ficheiro `lib/i18n/pt.ts`.
- Commits pequenos, uma funcionalidade de cada vez.
