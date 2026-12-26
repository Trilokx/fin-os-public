# Development

How to build and test Fin OS, the API, and the rules for code. How it fits
together is in [ARCHITECTURE.md](ARCHITECTURE.md); deploying and operations in
[OPERATIONS.md](OPERATIONS.md).

## Layout

```
app/
  shared/     the contract between server and frontend: zod schemas and types
  server/     the app server (Fastify, zod), reads live from Actual
  frontend/   the browser app (React, TypeScript, Vite, Tailwind, ECharts)
```

One npm workspace (`app/package.json`), one lockfile. Node 22.12 or newer.

**Server** (`app/server/src`):

| Directory | What |
|---|---|
| `domein/` | All calculation rules as pure functions over a ledger. `boek.ts` decides what counts; plus balances and history, bank reconciliation, budget, cash flow, calendar and outlook, recurring, goals, review, insights, clean merchant names (`winkel.ts`) and logos (`logo.ts`) |
| `bron/` | Where data comes from: Actual (`actual.ts`) or fictional data (`fixture.ts`) |
| `routes/` | HTTP routes with validated input and output |
| `omgeving.ts` | Config and status files next to Actual (`/config`, `/audit`) |
| `gegevens.ts` | Holds the latest snapshot, refreshes every five minutes, serialises reads and writes |
| `schrijven.ts`, `wijzigingslog.ts` | The write path to Actual and the durable log (see Architecture) |

**Frontend** (`app/frontend/src`): `components/ui` (building blocks),
`components/shell` (menu, header, search), `components/charts` (charts), `pages`
(screens), `lib` (formatting, API client, preferences), `styles` (design tokens).

## API

Everything under `/api/`, validated against `@finos/shared`. Read routes include:

| Route | What |
|---|---|
| `GET /api/dashboard` | All Dashboard numbers, including categories and “to review” |
| `GET /api/rekeningen` | Groups, balances, bank-balance check, net worth history and money in accounts |
| `GET /api/rekeningen/:id` | One account with its balance history |
| `GET /api/transacties` | Search and filter (`q`, `rekening`, `categorie`, `soort`, `van`, `tot`, `min`, `max`), paginated with `cursor` |
| `GET /api/transacties/:id` | One transaction |
| `GET /api/opties` | Accounts and categories for filters and pickers, and the server day |
| `GET /api/wijzigingen` | Recent change groups and their restore status; `limit` 1–100 |
| `GET /api/kasstroom` | Inflow, outflow, transfers and savings rate by month/quarter/year (`per`, `van`, `tot`), distribution, top counterparties and sankey |
| `GET /api/rapport` | Expenses, income, cash flow or net worth (`soort`, `periode`, `van`, `tot`, `per`, `groepeer`, `rekening`, `categorie`, `winkel`) |
| `GET /api/rapport.csv` | The same report as CSV (semicolon, decimal comma, UTF-8 with BOM) |
| `GET /api/rapporten/weergaven` | Saved report views |
| `GET /api/budget` | Budget months from Actual (`van`, `maanden` 1–5) with Fixed / Non-monthly / Flexible layers |
| `GET /api/budget/voorstel` | Budget proposal and your draft (app-data) |
| `GET /api/terugkerend` | Recognised fixed costs, subscriptions and income, with the next 30 days |
| `GET /api/kalender?maand=YYYY-MM` | Per day of a month inflow, outflow and payment-account balance; after today the outlook projection |
| `GET /api/vooruitblik` | The next 30 days on payment accounts and a normal month; estimate |
| `GET /api/gezondheid` | Data health: every check (data, bank, backup, app) with status `goed`/`let-op`/`fout`/`onbekend` |
| `GET /api/indeling` | Account layout: every open account with its role (pay, save, card, hidden, automatic), in order |
| `GET /api/regels` | All Actual rules in plain words, with what they affect |
| `GET /api/doelen` | Savings and repayment goals with progress, required monthly amount, average contribution and expected month |
| `GET /api/nakijken` | Transactions without a category or marked for review, newest 300, with a suggestion from earlier transactions of the same counterparty |
| `GET /api/inzicht` | Last 12 full months next to the 12 before, per group and category, with large/increased/new/decreased/unknown signals |

`GET /api/transacties` counts income and expenses per type exactly as the
Dashboard does: an amount there is traceable here (the tests verify this).

Write routes (JSON and the configured `Origin` required, also for rule
previews) include:

| Route | What |
|---|---|
| `POST /api/categoriseer` | Categorise one or up to 500 transactions; one invalid transaction rejects the whole selection |
| `POST /api/meetellen` | Exclude transactions from income and expenses (`#nietmeetellen` in the note) or include them again; reversible |
| `POST /api/eenmalig` | Mark transactions as one-off (`#eenmalig` in the note) or remove it; excluded from averages |
| `POST /api/regels/voorbeeld` | Read-only: which existing transactions a text rule affects and whether such a rule exists |
| `POST /api/regels` | Create a rule and optionally categorise existing transactions: `geen`, `zonder-categorie` or `alles` |
| `POST /api/rekeningen` | Add a manual account; opening balance in cents, on or off budget, with date |
| `PATCH /api/rekeningen/:id/naam` | Rename a manual account when the fixed layout does not change |
| `POST /api/rekeningen/:id/stand` | Update an off-budget manual account with a correcting entry on the chosen date |
| `POST /api/rekeningen/:id/sluiten` | Close a manual account at zero balance with no future entries |
| `POST /api/rapporten/weergaven` | Save a view (name + query); same name updates; in `actual/app-data/rapport-weergaven.json` |
| `POST /api/rapporten/weergaven/:id/verwijderen` | Delete a view |
| `POST /api/terugkerend/status` | Confirm or ignore a series (`null` removes the judgment); in `actual/app-data/terugkerend.json` |
| `POST /api/indeling` | Save the whole account layout (by id) in `actual/app-data/indeling.json` |
| `POST /api/creditcard/voorbeeld` | Read-only: what a credit-card CSV export would do (Actual import as a trial): new, linked, already present, and a key |
| `POST /api/creditcard/importeren` | Import the export as previewed with that key; reversible |
| `POST /api/regels/proef` | Read-only: what an edited text or pattern rule would affect, and which rules already affect those transactions |
| `POST /api/regels/:id/wijzigen` | Change text/pattern and category of a rule; phase and amount conditions remain; reversible |
| `POST /api/regels/:id/verwijderen` | Delete a category rule; rollback recreates the same rule (new id) |
| `POST /api/terugkerend/schema` | Turn a confirmed series into an Actual schedule; books nothing; reversible via the change log |
| `POST /api/categorieen` | Add an expense category (`naam`, `groep`: existing or new group); reversible while empty |
| `GET /api/categorieen/:id/gebruik` | What hangs on a category: transactions, rules and budgeted months |
| `POST /api/categorieen/:id/samenvoegen` | Merge a category into `naar` (same type): transactions and rules move, old one hides; reversible |
| `POST /api/doelen` | Add a goal (without `id`) or change one; in `actual/app-data/doelen.json` |
| `POST /api/doelen/:id/verwijderen` | Delete a goal |
| `POST /api/wijzigingen/:id/terugdraaien` | Restore only changes that still match the logged result |

The server decides which account actions are allowed via `rekening.beheer`.
Bank-linked accounts are not changed through these admin actions. New accounts
follow the account layout (Settings, `POST /api/indeling`). A historical balance
change uses the balance **on the chosen date**, so later entries are preserved.

## Rules

- **Numbers always add up.** All calculation rules live on the server; the
  frontend calculates nothing, it only formats. Amounts are whole cents. Unknown
  is `null`, never 0.
- **The contract is the truth.** Every server response is validated against
  `@finos/shared` before it leaves, and the frontend validates it again on
  arrival.
- **Writes only from the app.** Every non-read request must have the correct
  `Origin` and JSON (`beveiligSchrijfroute` in `context.ts`, enforced centrally in
  `app.ts`). Writing to Actual goes through
  `client.send('transactions-batch-update', { ..., runTransfers: false })` and is
  awaited. Account and rule actions use the same `Schrijver` queue.
- **Never test against real accounts.** Tests and end-to-end tests use fictional
  data (`bron/fixture.ts`).
- **No personal data in Git.** Run `python tools/secretscan.py` before every
  commit.

## Running and testing

From `app/`:

```bash
npm ci                    # dependencies
npm run lint              # Biome: formatting and errors
npm run typecheck         # TypeScript (all three packages)
npm test                  # unit and component tests (server and frontend)
npm run build             # build server and frontend
npm run e2e               # end-to-end against the demo, incl. accessibility (axe)
npm run schrijfproef --workspace @finos/server  # real Actual API on a disconnected copy
```

On Windows use `npm.cmd` in PowerShell. The write e2e runs serially in project
`schrijven`, after `desktop` and `telefoon` finish; every change is rolled back.
Browser checks build into `dist-e2e` so the live frontend is untouched. The
write drill removes the sync identity from the copied cache and verifies all
original transactions and accounts after rollback. The script starts no bank
sync.

Develop with fictional data, without Actual:

```bash
npm run dev --workspace @finos/server     # server on :8080 with demo data
npm run dev --workspace @finos/frontend   # Vite on :5173, proxies /api to :8080
```

Develop against your real data (read-only): start the server with
`npm run dev:live --workspace @finos/server` using the variables from
`actual/.env` (`ACTUAL_SERVER_URL`, `ACTUAL_SESSION_TOKEN`, `ACTUAL_BUDGET_ID`,
`ACTUAL_ENCRYPTION_PASSWORD`), a separate `ACTUAL_DATA_DIR`, and
`NODE_EXTRA_CA_CERTS=actual/actual-data/localhost.crt`. `ACTUAL_BUDGET_ID` is
required and has no default in the repository.

**README visuals** are illustrative mockups with fictional demo data, generated
by `python3 docs/assets/src/build.py` from the HTML sources in
`docs/assets/src/html/` (see [assets/README.md](assets/README.md)). Any new
visual must use fictional data only and be added to the attribution log.

## Python: checks, chain and workbook

From the repository root, with Python 3.13:

```bash
python -m venv .venv && .venv/bin/pip install -e . pytest
.venv/bin/python -m pytest -q          # tests; without own config/ uses config/voorbeeld/
python tools/secretscan.py             # required before every commit
python tools/secretscan.py --zelftest  # proves the scan catches real values
```

Tests that need real bank exports skip themselves without `input/*.csv` and own
configuration. The scan rejects files in `config/` outside `voorbeeld/` and real
IBANs.

When `tools/actual_plan.py` runs during one-time setup, set
`FINOS_OPENINGSDOEL` if you want `actual/apply.mjs` to correct the opening
balance; without it the plan leaves the opening balance unchanged.

## Change log and recovery

`actual/app-data/wijzigingen.jsonl` lives outside Git and contains personal data.
Compose mounts this directory at `/data` (`FINOS_DATA_DIR`); the server runs as
`node`. Both backup paths (`backup_maak.py` and `herstelpunt.py`) include it. The
Mac backup archives that complete backup. Pause writes for a consistent restore
point; the JSONL file is copied as-is.

The write order is: fresh snapshot, validated plan, durable log, awaited Actual
write, read back and verify. Rollback compares again with Actual; later user
changes remain and are reported as `overgeslagen`. An unreadable or non-writable
log blocks new writes. An error after a write means the attempt must be checked
in the log before repeating the same action.

## Deploying

Deploying happens on the server with `bash mac/finos.sh bouw`: dependencies,
lint, typecheck, tests, frontend build, server image build (tests also run inside
it) and restart. See [OPERATIONS.md](OPERATIONS.md) for the full procedure with
rollback image.

nginx serves `app/frontend/dist` read-only at the root
(`actual/nginx/default.conf.template`); the old `/nieuw/…` path redirects
permanently. Files in `assets/` carry a fingerprint in their name and may be
cached forever.

**Note:** `dist` is what is live. The end-to-end tests therefore build in their
own `dist-e2e` directory. If the screen stays empty anyway, the page explains
after eight seconds what went wrong.

## Pitfalls

- **Scripts talking to Actual** need `NODE_EXTRA_CA_CERTS` (self-signed
  certificate) and read `actual/.env` through `actual/config.mjs`.
- **jsdom tests:** `getByText` normalises the non-breaking space in amounts
  (`€ 1,00`), `getByRole` with `name` does not: use a regex with `\s` or `.*`.
- **Actual's data model:** old transactions often have only `imported_payee`
  (long uppercase strings with place and country); bank-sync transactions have a
  counterparty and the full bank text in `notes`. Merchant-name cleaning is
  therefore heuristic and tested.
- **PowerShell 5.1** has no `&&`, and `2>&1` on native programs produces a
  `NativeCommandError`.
- **Personal data:** research scripts print only counts and percentages, never
  names or amounts.

## Verification

**Matches the bank.** Actual stores the balance reported by the bank on every
bank sync (`balance_current`). The app compares it on every load with the sum of
transactions (`domein/bankcontrole.ts`): a check mark on the account when it
matches exactly, a Dashboard warning when it does not. Accounts without a bank
balance (credit card via export, savings pots, manual accounts) cannot be
verified and are not shown as “in order”. This costs no extra bank calls.

`tools/overzicht_controle.py` runs daily in the chain and recalculates
independently: net worth, money in accounts and monthly income and expenses from
`/api/dashboard`, `/api/rekeningen`, `/api/transacties`, `/api/kasstroom`,
`/api/rapport` and `/api/budget`. A difference goes to
`_audit/aandacht.log` and appears as a Dashboard warning. Before comparing, the
check asks the app to reload from Actual (`POST /api/vernieuw`), otherwise it
would compare a stale snapshot shortly after a sync.

## Design

- Tokens (colour, typography, shape) live in `frontend/src/styles/tokens.css`;
  light and dark are equivalent. Chart colours are validated for colour blindness
  and contrast.
- Geist font, self-hosted (`src/assets/fonts`, license included).
- Charts: one axis, thin marks, always a legend at two or more series and always
  a table view.
- Accessibility: semantic HTML, visible focus, keyboard operation,
  `prefers-reduced-motion`; end-to-end tests check WCAG AA with axe, in light and
  dark and at 1440 and 390 px.
