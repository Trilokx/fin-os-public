<p align="center">
  <img src="docs/assets/banner.png" alt="FinOS: personal finances, accurate down to the cent" width="100%">
</p>

<p align="center">
  <a href="https://github.com/Trilokx/finos/actions/workflows/finos.yml"><img alt="CI" src="https://github.com/Trilokx/finos/actions/workflows/finos.yml/badge.svg"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white">
  <img alt="Node 22" src="https://img.shields.io/badge/Node-22-5fa04e?logo=nodedotjs&logoColor=white">
  <img alt="WCAG 2.2 AA" src="https://img.shields.io/badge/WCAG-2.2%20AA-17130e">
  <img alt="License" src="https://img.shields.io/badge/license-MIT-2ea44f">
</p>

<p align="center">
  <b>FinOS</b> is a self-hosted personal finance operating system built on top of
  <a href="https://actualbudget.org">Actual Budget</a>.<br>
  Bank sync, smart categorisation, budgeting, cash flow and net worth in one
  calm app, with an independent daily reconciliation that checks every number.<br>
  Private by design, running on your own hardware.
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#production">Production</a> ·
  <a href="#documentation">Documentation</a>
</p>

---

> **Showcase edition.** The application interface and source comments are
> currently in Dutch; the documentation is in English. The demo uses fictional
> data only. Personal configurations, exports, databases and secrets are never
> included in this repository.

<p align="center">
  <img src="docs/assets/dashboard-licht.png" alt="FinOS dashboard: account balances, net worth, monthly spending and cash flow" width="100%">
</p>

## Why FinOS

Most budgeting apps show what the bank reported and hope it adds up. FinOS starts
from the opposite principle: **a number you cannot trust is worse than no number.**

- **Accurate to the cent.** All calculation rules live in one place on the server,
  in whole cents. Every day an independent script recalculates everything and
  compares it with what the app shows and what the bank reports. A difference
  becomes a warning, never a silent error.
- **Unknown stays unknown.** Missing data is shown as missing. FinOS never shows
  a zero or a guess as if it were a fact.
- **Every change is reversible.** Categorising, rules, merging and imports all go
  through one write path with a durable change log and verification afterwards.
- **Your data stays yours.** FinOS runs on your own machine, is reachable only on
  your private network, and fetches nothing from third parties while you use it —
  not even logos or fonts.
- **Boring on purpose.** Syncing, linking, checking and backing up happen
  automatically. You open the app and the numbers are right.

## Features

<table>
  <tr>
    <td width="50%"><img src="docs/assets/transacties.png" alt="Transactions with merchant logos, categories and search"></td>
    <td width="50%"><img src="docs/assets/kalender.png" alt="Calendar with daily balance projection"></td>
  </tr>
  <tr>
    <td><b>Transactions.</b> A ledger with clean merchant names, bundled merchant
    and bank logos, inline categories, filters, bulk actions and a detail panel
    that explains why a transaction looks the way it does.</td>
    <td><b>Calendar.</b> Daily inflows and outflows and where your balance is
    heading, with a warning when payment accounts are projected to go below zero.</td>
  </tr>
  <tr>
    <td><img src="docs/assets/kasstroom.png" alt="Cash flow with income, spending and sankey"></td>
    <td><img src="docs/assets/terugkerend.png" alt="Recurring payments and subscriptions with logos"></td>
  </tr>
  <tr>
    <td><b>Cash flow and reports.</b> Inflow, outflow and savings rate by month,
    quarter or year; a sankey of where the money goes; reports with saved views
    and CSV export.</td>
    <td><b>Recurring.</b> Fixed costs, subscriptions and income are recognised
    automatically, including amount ranges, price increases and “expected but
    not seen”.</td>
  </tr>
  <tr>
    <td><img src="docs/assets/budget.png" alt="Flexible budget in three layers"></td>
    <td><img src="docs/assets/rekeningen.png" alt="Accounts with bank reconciliation and net worth"></td>
  </tr>
  <tr>
    <td><b>Flexible budget.</b> Fixed costs, non-monthly costs and a free
    portion, with a proposal based on your own averages. One-off expenses are
    excluded from averages.</td>
    <td><b>Accounts and net worth.</b> Balances per group, net worth with assets
    and debts, and a check per account when FinOS matches what the bank reports
    exactly.</td>
  </tr>
</table>

**And more**

| | |
|---|---|
| **Review** | Uncategorised transactions with a suggestion from your own history; optionally judged by an AI decision model. |
| **Insights** | Twelve months next to the previous twelve, with signals for large, increased, new and decreased spending. |
| **Goals** | Savings and repayment goals with progress, required monthly contribution and expected completion month. |
| **Rules** | Rules in plain language, with a preview of what they affect before you save them. |
| **Data health** | Every check visible: bank sync, bank consent, backups, bank balance, numbers. |
| **Ctrl K** | Search pages, actions, accounts, categories and goals from anywhere. |
| **Everywhere** | Light and dark themes, hide amounts with one click, installable as an app on phone and desktop. |

<p align="center">
  <img src="docs/assets/telefoon-licht.png" alt="FinOS on a phone, light theme" width="260">
  &nbsp;&nbsp;
  <img src="docs/assets/telefoon-donker.png" alt="FinOS on a phone, dark theme" width="260">
</p>

## How it works

```mermaid
flowchart LR
  bank["Bank and PayPal<br/>(Enable Banking, PSD2)"]
  card["Credit card<br/>(CSV import in the app)"]
  subgraph host["Your own host (e.g. macOS server)"]
    chain["Daily chain<br/>4× per day via launchd"]
    actual[("Actual Budget<br/>the accounting source")]
    app["FinOS server<br/>Fastify + zod"]
    check["Independent<br/>reconciliation"]
    backup["Encrypted<br/>backup"]
  end
  web["FinOS app<br/>React, PWA"]

  bank --> chain --> actual
  card --> app
  actual <--> app
  app --> web
  check --> app
  check --> actual
  chain --> backup
  web -. "Tailscale (HTTPS, private devices only)" .- app
```

1. **Actual Budget is the accounting source.** Accounts, transactions, categories,
   rules and budgets live in Actual. FinOS does not replace Actual; it turns it
   into a product.
2. **The daily chain** (`mac/finos.sh sync`, at 07:00, 12:00, 17:00 and 22:00 in
   the default macOS setup) fetches new transactions, links transfers and savings
   pots, exports a copy, takes a backup and runs the checks.
3. **The FinOS server** reads live from Actual, calculates everything in cents
   and exposes a validated API contract. Writes pass through one queue: plan,
   log, write, read back, verify.
4. **The app** displays and formats, but never calculates. Every response is
   validated against the same schema on both sides.
5. **The independent check** recalculates and compares app, Actual and bank.
   Differences appear as a warning on the Dashboard.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

The demo runs entirely locally with fictional data. Actual is not required.

```bash
cd app
npm ci
npm run dev --workspace @finos/server     # API on :8080 with demo data
npm run dev --workspace @finos/frontend   # app on http://localhost:5173
```

Requirements: Node 22.12 or newer. For the Python checks and workbook chain,
Python 3.13 as well.

```bash
npm run lint && npm run typecheck && npm test   # from app/
npm run e2e                                     # browser tests incl. accessibility (axe)
```

## Production

The reference deployment runs on one always-on host with Docker, a process
manager (launchd on macOS) for scheduling, and optionally Tailscale for private
access. No port is exposed to the public internet.

```bash
bash mac/finos.sh bouw     # test, build and deploy
bash mac/finos.sh status   # is everything running?
bash mac/finos.sh sync     # run the chain now
```

Installing, deploying, rolling back, restoring backups and renewing bank consent
are covered step by step in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Technology

| Layer | Choice |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, TanStack Query and Router, Tailwind 4, Radix, ECharts |
| Server | Fastify 5, zod 4 with shared schemas, `@actual-app/api`, Node 22 |
| Accounting | Actual Budget 26.9 (pinned by digest), with a small frontend patch |
| Chain and checks | Bash, Node scripts, Python 3.13 |
| Quality | Biome, Vitest, Testing Library, Playwright with axe, GitHub Actions |
| Hosting | Docker, nginx (TLS), launchd, Tailscale (optional), encrypted external backup |

**Quality in numbers:** 500+ server tests, almost 300 frontend tests and 265
browser tests at desktop and phone widths, in light and dark themes, with an
accessibility check against WCAG 2.2 AA. Every push runs the full suite in CI,
plus a scan for secrets and personal data.

## Project structure

```
app/
  shared/       the contract: zod schemas and types for server and frontend
  server/       the FinOS server: domain rules, data sources, routes, write path
  frontend/     the app: screens, components, charts, design tokens
actual/
  Actual Budget compose file, nginx config and chain scripts
mac/            start, deploy, chain and watchdog scripts for macOS; launchd setup
tools/          checks, backups and restore, bank status and admin scripts (Python)
src/finos/      the workbook: an independent processing of bank exports
config/         your own configuration (outside Git); config/voorbeeld/ shows the format
patches/        the local patch on the Actual frontend
docs/           architecture, development, operations, connections, upgrading
```

## Documentation

| Document | For |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How it fits together, the principles and design decisions |
| [Development](docs/DEVELOPMENT.md) | Building, testing, the API and code rules |
| [Operations](docs/OPERATIONS.md) | Installing, deploying, rolling back, backups, bank consent |
| [Connections](docs/CONNECTIONS.md) | What the bank, PayPal and credit card do and do not provide |
| [Upgrading](docs/UPGRADE.md) | Updating Actual and the custom frontend patch, and rolling back |
| [Configuration](config/README.md) | The files in `config/` |
| [Third-party notices](NOTICE) | Attribution and trademark information |

## Privacy and security

- No port is exposed to the internet; the reference setup is reachable only via
  the private network / Tailscale.
- Write routes require JSON and the configured `Origin`; everything else is
  rejected.
- Amounts, account numbers, exports, databases, keys and the change log are never
  committed. `tools/secretscan.py` checks this before every commit and in CI,
  including real IBANs.
- Logos and fonts are bundled in the app; using the app fetches nothing from
  third parties.
- Backups are encrypted and periodically restored as a proof that recovery works.
- AI features are opt-in and show exactly what would be sent.

## License

FinOS is released under the [MIT License](LICENSE).

FinOS builds on [Actual Budget](https://github.com/actualbudget/actual) (MIT).
The Geist font is under the SIL Open Font License and category icons come from
[Lucide](https://lucide.dev) (ISC). Brand names and logos belong to their
respective owners and are used only to make transactions recognisable. See
[NOTICE](NOTICE) for details.
