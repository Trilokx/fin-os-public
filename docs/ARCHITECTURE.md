# Architecture

How Fin OS is put together, why, and which decisions sit behind it.

## Overview

```mermaid
flowchart TB
  subgraph external["Outside"]
    eb["Enable Banking (PSD2)<br/>bank and PayPal"]
  end
  subgraph host["Your own host (Docker, e.g. macOS server)"]
    proxy["nginx (TLS)<br/>:5006 Actual · :5010 Fin OS"]
    actual[("actual-server<br/>the accounting source")]
    app["finos-app-server<br/>Fastify, Node 22"]
    appdata[("app-data<br/>change log, goals, judgments")]
    chain["mac/finos.sh sync<br/>launchd: 07, 12, 17, 22"]
    check["tools/overzicht_controle.py"]
  end
  browser["Fin OS app (React, PWA)"]

  eb --> actual
  chain --> actual
  chain --> check
  check --> app
  proxy --> actual
  proxy --> app
  app <--> actual
  app <--> appdata
  browser --> proxy
```

| Component | Role |
|---|---|
| **Actual Budget** | Accounting source: accounts, transactions, categories, rules, budgets, recurring items. Bank sync via Enable Banking. Pinned to an image digest. |
| **Fin OS server** (`app/server`) | Reads live from Actual through `@actual-app/api`, calculates everything and serves a validated API. It is the app's only write path into Actual. |
| **Contract** (`app/shared`) | zod schemas and types. The server validates every response before sending; the frontend validates it again on receipt. |
| **Fin OS app** (`app/frontend`) | React 19. Displays and formats; does not calculate. Installable as a PWA. |
| **nginx** | TLS for both services, serves the built app and forwards `/api` to the server. |
| **The chain** (`mac/finos.sh`) | Bank sync, transfer and savings-pot linking, export, workbook, backup, checks and notifications. |
| **The independent check** (`tools/`) | Recalculates alongside the app, Actual and the bank, and reports differences. |
| **The workbook** (`src/finos`) | A second, independent processing of bank exports into an Excel workbook; informational next to the app. |

## Principles

1. **Numbers always add up.** All calculation rules live on the server as pure
   functions over a ledger (`app/server/src/domein`). Amounts are whole cents.
   The frontend only formats.
2. **Unknown is `null`.** Never 0 or an estimate without saying so.
3. **One source per fact.** Transactions, rules and budgets in Actual; app-owned
   data (goals, judgments about recurring series, saved views, change log) in
   `actual/app-data`.
4. **Reading is calculating.** No precomputed balances are stored: every read
   calculates from transactions, so an intermediate value cannot drift.
5. **Writing is auditable and reversible.** See the write path below.
6. **Never test against real accounts.** Tests and the demo use fictional data
   (`bron/fixture.ts`); the write drill uses a disconnected copy.

## The server

```
app/server/src/
  domein/      calculation rules as pure functions (ledger, balances, budget, cash flow, recurring, logos, ...)
  bron/        where data comes from: Actual (live or copy) or the demo
  routes/      HTTP routes with validated input and output
  gegevens.ts  holds the latest snapshot, refreshes it and serialises reads and writes
  schrijven.ts the write path (Schrijver)
  wijzigingslog.ts durable log with before and after values
```

`Boek` (`domein/boek.ts`) is the heart: per transaction it decides what it is
(income, expense, internal transfer, still to categorise), which account counts,
and derives resulting entries such as estimated loan repayments after the last
manual balance.

### The write path

All write operations live in `schrijven.ts` and run in one queue: two changes, or
a change and a refresh, never interleave.

1. **Fresh snapshot.** If the loaded snapshot is older than 30 seconds, read again
   first so a change made directly in Actual is not silently overwritten.
2. **Plan.** Pure functions determine what changes and what is rejected (transfer,
   opening balance, off-budget account, parent of a split). One invalid
   transaction rejects the whole batch: nothing rather than half.
3. **Log before writing.** Before/after values per group as JSONL with `fsync`. A
   logging failure blocks the write.
4. **Write in one batch** (`transactions-batch-update` with `runTransfers: false`),
   awaited.
5. **Verify.** Read again and check every change was applied; otherwise return
   502 and leave the attempt visible in the log.
6. **Rollback** restores only entries that still have exactly the after-value.
   Later user changes remain and are reported as `overgeslagen` (skipped).

Actual does not accept a caller-chosen id for a new account. The write path
therefore records an intention first, then stores the id Actual returns before
writing the opening balance.

## The chain

`mac/finos.sh sync` runs at 07:00, 12:00, 17:00 and 22:00 via launchd and writes
to `_audit/mac-keten.log`. Steps without `altijd` (always) are skipped after an
earlier failure; the checks always run.

| Step | What |
|---|---|
| `actual-start` | Start Docker and the containers when needed |
| `bank-sync` | Fetch new transactions via Enable Banking |
| `eigen-overboekingen` | Link money between own accounts as a real transfer |
| `spaarpotten` | Route savings transfers to the matching pot account |
| `export` | Export the accounting data for the checks (`_audit/`) |
| `paypal` | Determine recurring PayPal expenses |
| `werkboek` | Update the independent workbook |
| `backup`, `retentie` | Local backup; keep 7 daily and 4 weekly |
| `bronstatus`, `web-controle`, `dagstaat` | Per-source status, check data, daily statement |
| `overzicht-controle` | Recalculate independently against app, Actual and bank |
| `backup-extern` | Encrypted off-site backup with a restore test |
| `vervalmeldingen` | Warn before bank consent expires |

`mac/finos.sh bewaak` restarts the stack when the app stops responding (every 5
minutes).

## Verification

- **Matches the bank.** Actual stores the balance the bank reports on every sync.
  The app compares it with the sum of transactions: a check mark on an exact
  match, a warning on a difference. Accounts without a bank balance are honestly
  labelled “cannot verify”.
- **Independent check.** `tools/overzicht_controle.py` recalculates net worth,
  balances and monthly income and expenses and compares them with the API. It
  asks the app to reload from Actual first.
- **Data health.** `GET /api/gezondheid` bundles all checks: sync, bank consent,
  backup, bank balance, categorisation, numbers. The Dashboard shows what needs
  attention.

## Design decisions

| Decision | Why |
|---|---|
| Actual remains the accounting source | Mature bank sync, rules and budgets; Fin OS adds to it instead of replacing it. |
| Flexible budget (fixed, non-monthly, flexible) on Actual's *tracking* budget | Strict envelope budgeting rolled deficits forward and made the budget unreliable. |
| `#eenmalig` (one-off) excluded from averages | A move or trip should not skew the proposal; actual totals remain unchanged. |
| `#nietmeetellen` (do not count) removes a transaction from income and expenses | For money that is not income or expense, such as a reimbursement between people. |
| Rules in Actual, managed from the app | One source; rules preview what they affect and by default only touch items without a category. |
| Goals in app-data | Progress comes from the linked account balance; repayment goals do not invent interest. |
| Logos bundled in the app | Fetching logos live would leak every merchant you view to third parties. |
| No double-entry bookkeeping, multi-currency or multi-user | Complexity that adds nothing for one household. |

## Design system

- **Colour.** Warm neutral; light and dark are equivalent. Ink is the brand
  colour, orange is reserved for expenses and the logo. Income green, expense
  orange, balance blue; validated for contrast and colour blindness. Text uses
  text tokens, never the data colour.
- **Typography.** Geist (variable, self-hosted), tabular figures in tables.
- **Shape.** 4 px grid, cards with 20 px radius, hairline borders, shadow only on
  hover and overlays.
- **Charts.** One axis, thin marks, a legend at two or more series and always a
  table view.
- **Accessibility.** Semantic HTML, visible focus, fully keyboard operable,
  `prefers-reduced-motion`. Browser tests check WCAG 2.2 AA with axe.
- **Responsive.** From 820 px a bottom bar with five items; cards stack.

Tokens live in `app/frontend/src/styles/tokens.css`.
