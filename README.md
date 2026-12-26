<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dashboard-dark.png">
    <img src="docs/assets/dashboard-light.png" alt="Fin OS dashboard mockup with account balances, net worth, spending and cash flow; fictional data" width="100%">
  </picture>
</p>

<h1 align="center">Fin OS</h1>

<p align="center"><strong>Self-hosted personal finance app on Actual Budget with bank sync and daily checks.</strong></p>

<p align="center">
  <a href="https://github.com/Trilokx/fin-os-public/actions/workflows/finos.yml"><img src="https://github.com/Trilokx/fin-os-public/actions/workflows/finos.yml/badge.svg" alt="CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Trilokx/fin-os-public" alt="MIT License"></a>
  <a href="https://github.com/Trilokx/fin-os-public/releases"><img src="https://img.shields.io/github/v/release/Trilokx/fin-os-public" alt="Latest release"></a>
  <a href="https://github.com/Trilokx/fin-os-public/commits/main"><img src="https://img.shields.io/github/last-commit/Trilokx/fin-os-public" alt="Last commit"></a>
  <a href="app/package.json"><img src="https://img.shields.io/badge/Node.js-%E2%89%A522.12-5fa04e?logo=nodedotjs&logoColor=white" alt="Node.js 22.12 or newer"></a>
</p>

Most budgeting tools show whatever the bank reported and hope the totals match. Fin OS sits on top of Actual Budget, keeps every calculation in whole cents on the server, and runs an independent daily reconciliation that turns any gap into a visible warning. It is for one household that wants to self-host its finances — not a multi-user SaaS.

<p align="center">
  <a href="#demo">Demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#documentation">Docs</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

> **Demo data and visuals.** The demo uses fictional data only. Visuals in this README are illustrative mockups with fictional data and do not show real accounts or personal information. Personal configuration, exports, databases and secrets are not included in this repository.

## Why Fin OS

Most budgeting apps show what the bank reported and hope it adds up. Fin OS starts
from the opposite principle: **a number you cannot trust is worse than no number.**

- **Accurate to the cent.** All calculation rules live in one place on the server,
  in whole cents. Every day an independent script recalculates everything and
  compares it with what the app shows and what the bank reports. A difference
  becomes a warning, never a silent error.
- **Unknown stays unknown.** Missing data is shown as missing. Fin OS never shows
  a zero or a guess as if it were a fact.
- **Every change is reversible.** Categorising, rules, merging and imports all go
  through one write path with a durable change log and verification afterwards.
- **Your data stays yours.** Fin OS runs on your own machine, is reachable only on
  your private network, and fetches nothing from third parties while you use it —
  not even logos or fonts.
- **Boring on purpose.** Syncing, linking, checking and backing up happen
  automatically. You open the app and the numbers are right.

## Features

<table>
  <tr>
    <td width="50%"><img src="docs/assets/transactions.png" alt="Transactions mockup with merchant logos, categories and search; fictional data"></td>
    <td width="50%"><img src="docs/assets/calendar.png" alt="Calendar mockup with daily balance projection; fictional data"></td>
  </tr>
  <tr>
    <td><b>Transactions.</b> A ledger with clean merchant names, bundled merchant
    and bank logos, inline categories, filters, bulk actions and a detail panel
    that explains why a transaction looks the way it does.</td>
    <td><b>Calendar.</b> Daily inflows and outflows and where your balance is
    heading, with a warning when payment accounts are projected to go below zero.</td>
  </tr>
  <tr>
    <td><img src="docs/assets/cash-flow.png" alt="Cash flow mockup with income, spending, savings rate and outlook; fictional data"></td>
    <td><img src="docs/assets/recurring.png" alt="Recurring payments and subscriptions mockup with merchant logos; fictional data"></td>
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
    <td><img src="docs/assets/budget.png" alt="Flexible budget mockup in three layers with a proposal; fictional data"></td>
    <td><img src="docs/assets/accounts.png" alt="Accounts mockup with bank reconciliation and net worth; fictional data"></td>
  </tr>
  <tr>
    <td><b>Flexible budget.</b> Fixed costs, non-monthly costs and a free
    portion, with a proposal based on your own averages. One-off expenses are
    excluded from averages.</td>
    <td><b>Accounts and net worth.</b> Balances per group, net worth with assets
    and debts, and a check per account when Fin OS matches what the bank reports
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

## Demo

The demo runs entirely locally with deterministic fictional data. It needs no Actual server, bank login or API key. Visuals in this README are illustrative mockups with fictional data and do not depict a real household.

<p align="center">
  <img src="docs/assets/banner.png" alt="Fin OS banner mockup: personal finances, accurate down to the cent; fictional data" width="100%">
</p>

<p align="center">
  <img src="docs/assets/phone-light.png" alt="Fin OS mobile dashboard mockup in light theme with balances and spending chart; fictional data" width="260">
  &nbsp;&nbsp;
  <img src="docs/assets/phone-dark.png" alt="Fin OS mobile transaction list mockup in dark theme; fictional data" width="260">
</p>

The phone views illustrate the same fictional household on a narrow screen. Start the demo with the commands in [Quick start](#quick-start) and open `http://localhost:5173`.

## Quick start

**Prerequisites:** Node.js 22.12+ with npm (included), and Git. Python 3.13+ is only needed for the Python checks, chain and workbook. Actual Budget is not required for the demo.

```bash
git clone https://github.com/Trilokx/fin-os-public.git
cd fin-os-public/app
npm ci
```

Start the API and the frontend in two separate terminals from `fin-os-public/app`:

```bash
npm run dev --workspace @finos/server     # terminal 1: API on http://127.0.0.1:8080 with demo data
```

```bash
npm run dev --workspace @finos/frontend   # terminal 2: app on http://localhost:5173
```

The frontend prints:

```text
  VITE v8.4.4  ready in 320 ms

  ➜  Local:   http://localhost:5173/
```

Open `http://localhost:5173` to see the dashboard for the fictional “Demo” household. The server listens on `http://127.0.0.1:8080` and serves the same fictional data through `/api`.

Time to first result: about 2 minutes on a normal connection (mostly `npm ci`).

## How it works

```mermaid
flowchart LR
  bank["Bank and PayPal<br/>(Enable Banking, PSD2)"]
  card["Credit card<br/>(CSV import in the app)"]
  subgraph host["Your own host (e.g. macOS server)"]
    chain["Daily chain<br/>4× per day via launchd"]
    actual[("Actual Budget<br/>the accounting source")]
    app["Fin OS server<br/>Fastify + zod"]
    check["Independent<br/>reconciliation"]
    backup["Encrypted<br/>backup"]
  end
  web["Fin OS app<br/>React, PWA"]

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
   rules and budgets live in Actual. Fin OS does not replace Actual; it turns it
   into a product.
2. **The daily chain** (`mac/finos.sh sync`, at 07:00, 12:00, 17:00 and 22:00 in
   the default macOS setup) fetches new transactions, links transfers and savings
   pots, exports a copy, takes a backup and runs the checks.
3. **The Fin OS server** reads live from Actual, calculates everything in cents
   and exposes a validated API contract. Writes pass through one queue: plan,
   log, write, read back, verify.
4. **The app** displays and formats, but never calculates. Every response is
   validated against the same schema on both sides.
5. **The independent check** recalculates and compares app, Actual and bank.
   Differences appear as a warning on the Dashboard.

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Configuration

Copy the example environment file for the production stack and chain scripts:

```bash
cp actual/.env.example actual/.env
```

Fill in real values locally; `actual/.env` is ignored by Git. The demo needs no `.env` file.

| Variable | Required | Default | Description |
|---|---|---|---|
| `ACTUAL_SERVER_URL` | live mode | `https://localhost:5006` | Actual Budget server URL for the chain scripts. Docker Compose overrides it to `https://actual_server:5006` inside the app container. |
| `ACTUAL_BUDGET_ID` | yes (live + chain) | — | Actual budget id to download and read. No default is stored in the repository. |
| `ACTUAL_SESSION_TOKEN` | yes (live server) | — | Actual API session token. Chain scripts can fall back to `ACTUAL_PASSWORD` when no token is set. |
| `ACTUAL_PASSWORD` | if no session token | — | Actual account password for manual script runs such as `actual/sync.mjs`. |
| `ACTUAL_ENCRYPTION_PASSWORD` | if budget is encrypted | — | Password used to download an encrypted Actual budget. |
| `ACTUAL_DATA_DIR` | no | `actual/.actual-api-cache` (scripts) / `/cache` (container) | Local Actual API cache directory. |
| `FINOS_APP_ORIGIN` | recommended for writes | `http://localhost:5173` (demo) / `https://localhost:5010` (live) | Comma-separated origins allowed to call write routes. Add your Tailscale origin if you use one. |
| `FINOS_PSU_IP_ADDRESS` | no | fetched at container start | Public IP forwarded to banks that require `psu-ip-address`. |
| `FINOS_NAAM` | no | — | First name for the dashboard greeting. |
| `OPENROUTER_API_KEY` | no | — | Only for the optional AI review script `tools/jev_indelen.py`. |
| `PORT`, `HOST` | no | `8080`, `0.0.0.0` | Fin OS server listen address; set by the container defaults. |
| `FINOS_BRON` | no | `live` | Data source; `fixture` uses the offline fictional demo. The dev script passes `--fixture` explicitly. |
| `FINOS_CONFIG_DIR`, `FINOS_AUDIT_DIR`, `FINOS_DATA_DIR` | no | `/config`, `/audit`, `/data` | Directories for configuration, chain output and app-owned data inside the container (set in `actual/docker-compose.yml`). |
| `FINOS_VERVERS_SECONDEN` | no | `300` | How often the server reloads its snapshot from Actual. |
| `FINOS_CSV`, `FINOS_GRENS`, `FINOS_OPENINGSALDO` | one-time history import | — | CSV path, import boundary date and opening balance for `actual/importeer_historie.mjs`. |
| `FINOS_CSV_EINDE` | no | `2026-09-14` | Last date covered by the savings CSV export; later transfers may be linked to pot accounts. |
| `FINOS_CC_CSV`, `FINOS_CC_NAAM` | one-time card import | — | CSV path and target account name for `actual/importeer_creditcard.mjs`. |
| `FINOS_OPENINGSDOEL` | no | — | Optional opening-balance target for `tools/actual_plan.py`; when unset, `actual/apply.mjs` leaves the opening balance unchanged. |
| `FINOS_SCHRIJVEN`, `ACTUAL_DRY_RUN` | no | report-only | Safety switches for maintenance scripts: allow writes (`FINOS_SCHRIJVEN=1`) or preview without writing (`ACTUAL_DRY_RUN=1`). |

The CSV files in `config/` are documented in [config/README.md](config/README.md). The savings linker reads the physical pot account numbers from `config/potten.csv` (`fysieke_rekening`) and the payment account names from `config/rekeningen.csv`; both files live outside Git. Copy the fictional examples first:

```bash
cp config/voorbeeld/* config/
```

## Usage

Query the running demo API:

```bash
curl -s http://127.0.0.1:8080/api/gezondheid | python3 -m json.tool | head
```

```bash
curl -s 'http://127.0.0.1:8080/api/transacties?limit=5' | python3 -m json.tool | head
```

The API contract is defined in `app/shared/src/api.ts` and documented in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Production host commands are listed under [Production](#production); installing the host, renewing bank consent, rolling back and restoring backups are covered step by step in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Testing & quality

App checks (from `app/`):

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run e2e
```

Python checks, chain and workbook (from the repository root, Python 3.13+):

```bash
python -m venv .venv && .venv/bin/pip install -e . pytest
.venv/bin/python -m pytest -q
.venv/bin/python tools/secretscan.py
```

The suite covers 500+ server tests, 288 frontend unit and component tests, 265 Playwright browser tests at desktop and phone widths in light and dark themes, an accessibility check against WCAG 2.2 AA with axe, and Python regression tests. GitHub Actions runs the privacy scan, Python regressions, app lint/typecheck/tests/build/e2e, the server image build and the Actual frontend patch build on every push and pull request. More detail is in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Security & privacy

- Fin OS runs on your own hardware. In the reference deployment no port is exposed to the public internet; access is through the local network or Tailscale.
- Write routes require JSON and a configured `Origin`; requests from other origins are rejected.
- Amounts, account numbers, exports, databases, keys, private `config/` files and the change log are never committed. `tools/secretscan.py` checks the committed tree before commits and in CI, including real IBANs.
- Logos and fonts are bundled in the app; using the app fetches nothing from third parties.
- Backups are encrypted and periodically restored as a proof that recovery works.
- AI features are opt-in and show exactly what would be sent. The demo uses deterministic fictional data only.
- Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## Limitations

- Bank sync is tested in the reference deployment with ING payment accounts via Enable Banking and with PayPal. Other banks or providers supported by Enable Banking or Actual may work but are not verified here. Credit card spending comes from a CSV export (ING format).
- Enable Banking consent expires every 90 days. Renewing it requires a manual bank login through `https://localhost:5006`, plus a browser or SSH tunnel to that address.
- The production scripts target one always-on macOS host with Docker, `launchd` and optional Tailscale. Fin OS is designed for one household and one currency; there is no multi-user support or double-entry bookkeeping.
- Accounts without a bank-reported balance (credit cards via CSV, savings pots, manual accounts) cannot be reconciled against the bank and are labelled as such. Correctness depends on the bank data and on the one-time CSV history import.
- The checks run against deterministic fixture data; they do not prove correctness for every bank export format.

## Roadmap

Fin OS is a single-maintainer project without a dated public roadmap. Planned work and bug reports are tracked in [GitHub Issues](https://github.com/Trilokx/fin-os-public/issues); no unreleased feature is promised in this README.

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, coding standards and the pull-request process, and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations. Security reports go through [SECURITY.md](SECURITY.md).

## Documentation

| Document | For |
|---|---|
| [Architecture](docs/ARCHITECTURE.md) | How it fits together, the principles and design decisions |
| [Development](docs/DEVELOPMENT.md) | Building, testing, the API and code rules |
| [Operations](docs/OPERATIONS.md) | Installing, deploying, rolling back, backups, bank consent |
| [Connections](docs/CONNECTIONS.md) | What the bank, PayPal and credit card do and do not provide |
| [Upgrading](docs/UPGRADE.md) | Updating Actual and the custom frontend patch, and rolling back |
| [Configuration](config/README.md) | The files in `config/` |
| [Assets and attribution](docs/assets/README.md) | Mockup inventory, sources, licenses and rebuild recipe |
| [Third-party notices](NOTICE) | Dependencies, fonts, icons and trademark information |
| [Changelog](CHANGELOG.md) | Notable changes by release |

## Technology

| Layer | Choice |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, TanStack Query and Router, Tailwind 4, Radix, ECharts |
| Server | Fastify 5, zod 4 with shared schemas, `@actual-app/api`, Node 22 |
| Accounting | Actual Budget 26.9 (pinned by digest), with a small frontend patch |
| Chain and checks | Bash, Node scripts, Python 3.13 |
| Quality | Biome, Vitest, Testing Library, Playwright with axe, GitHub Actions |
| Hosting | Docker, nginx (TLS), launchd, Tailscale (optional), encrypted external backup |

## Project structure

```text
app/
  shared/       the contract: zod schemas and types for server and frontend
  server/       the Fin OS server: domain rules, data sources, routes, write path
  frontend/     the app: screens, components, charts, design tokens
actual/         Actual Budget compose file, nginx config and chain scripts
mac/            start, deploy, chain and watchdog scripts for macOS; launchd setup
tools/          checks, backups and restore, bank status and admin scripts (Python)
src/finos/      the workbook: an independent processing of bank exports
config/         your own configuration (outside Git); config/voorbeeld/ shows the format
patches/        the local patch on the Actual frontend
docs/           architecture, development, operations, connections, upgrading, assets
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

## License & credits

Fin OS is released under the [MIT License](LICENSE).

Third-party components, fonts, icons and bundled brand marks are listed in
[NOTICE](NOTICE). Visual asset sources, licenses and rebuild instructions are in
[docs/assets/README.md](docs/assets/README.md).

Fin OS builds on [Actual Budget](https://github.com/actualbudget/actual) (MIT).
The Geist font is under the SIL Open Font License and category icons come from
[Lucide](https://lucide.dev) (ISC). All product names, logos and brands are property of their respective owners. Use of these names, logos and brands does not imply endorsement.
