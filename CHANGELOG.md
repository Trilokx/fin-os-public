# Changelog

Notable changes by release. Dates are the day of deployment.

## 2026-12-26 — Name: Fin OS

- The product name is now written "Fin OS" everywhere it is shown (app, tab title, PWA name, docs,
  mockups). The workbook is now `Fin OS.xlsx`. Package names, containers, ports, environment variables and
  the repository name are unchanged.

## Unreleased — Showcase refresh

- README refreshed with a light/dark hero layout, live badges, quick links,
  demo, verified quick start, configuration table, usage, testing, security,
  limitations and license/credits sections. Visuals are labelled illustrative
  mockups with fictional data.
- Integrated the English mockup visual set under `docs/assets/`
  (`banner.png`, `dashboard-light.png`, `dashboard-dark.png`, `transactions.png`,
  `calendar.png`, `cash-flow.png`, `recurring.png`, `budget.png`,
  `accounts.png`, `phone-light.png`, `phone-dark.png` and
  `social-preview.png`) with reproducible sources in `docs/assets/src/` and an
  attribution log in `docs/assets/README.md`.
- Added `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue and pull
  request templates, and Dependabot configuration.
- Removed hardcoded personal identifiers from the public tree: Actual budget id
  fallbacks, savings account numbers, card digit snippets and personal balances
  in scripts and comments. The savings linker now reads `config/potten.csv` and
  `config/rekeningen.csv`; `ACTUAL_BUDGET_ID` is required and has no default.
- CI workflow actions are pinned to full commit SHAs; `.env.example` comments
  are refreshed and `ACTUAL_BUDGET_ID` is documented as required.
- Two Playwright accessibility checks now wait for the popover entrance
  animation before running axe, removing contrast flakes on fast machines.

## 2026-12-18 — Public showcase

- First public release under the MIT License, with English documentation,
  third-party notices and a cleaned single-commit history (no personal data).
- Fictional demo configuration, reproducible demo screenshots and a privacy scan
  in CI.
- Latest bank-consent renewal workflow, cash-flow click-through test fix and
  operational documentation.

## 2026-10-04 — Clean-up

- Repository cleaned to production level: old Windows scripts, one-off repair
  and research scripts, archive and log books removed.
- Own configuration moved out of Git; `config/voorbeeld/` shows the format with
  fictional data. Tests and CI run on the example automatically.
- No account numbers, names or amounts in code and tests. `tools/secretscan.py`
  now detects real IBANs and rejects private configuration; the scan runs in CI.
- New documentation: README, architecture, development, operations, connections,
  upgrading.
- Screenshots and banner reproducibly generated from the demo:
  `npm run schermafbeeldingen`.

## 2026-10-03 — Logos and final sprint

- Merchant and bank logos on transactions, in the calendar and on recurring
  payments; bundled in the app, nothing fetched at runtime. Transfers between own
  accounts show the bank; person-to-person transfers show the bank from the IBAN.
  Without a logo, a category icon.
- Ctrl K also finds accounts, categories and goals.
- Drill-down from the Dashboard to the underlying transactions.
- Calendar: daily inflow, outflow and balance, with a projection and a
  below-zero warning.
- Safe category merging: transactions and rules move along, reversible.
- `tools/jev_indelen.py`: let an AI decision model judge old borderline cases,
  with a measurement first and only confident outcomes applied.

## 2026-10-02 — Own server

- FinOS runs on an always-on macOS server: launchd for start, watchdog and the
  chain (4× per day), Tailscale for access, encrypted off-site backup with a
  restore test.
- PayPal merchant names through mutual-best matching, with an explanation per
  transaction.
- *Do not count* per transaction (`#nietmeetellen`).
- Loans updated from repayments; filter on fixed costs; calmer bank check.
- Review (with suggestions from your own history) and Insights (twelve months
  next to twelve).
- Balance sheet in Insights, calendar on the Dashboard, add category from
  Settings.
- The name becomes FinOS.

## 2026-10-01 — Settings, recurring and goals

- Settings with data health, bank connections, account layout, rules and credit
  card import.
- Categories cleaned from 73 to 45 in 14 groups, with evidence on a copy first.
- Recurring payments detected, with amount ranges and price increases; confirmed
  series become recurring schedules in Actual.
- Savings and repayment goals with progress and pace.
- Flexible budget in three layers with a proposal; the plan in Actual, logged and
  reversible.
- Outlook for the next 30 days.

## 2026-09-30 — Cash flow, reports and writing

- Cash flow with periods and sankey; reports with filters, saved views and CSV.
- `#eenmalig` excluded from averages.
- The write path: categorising, rules and account management with a durable
  change log and undo.
- Dashboard, Accounts and Transactions in the new app.
