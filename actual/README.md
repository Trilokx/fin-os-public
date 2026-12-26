# actual/

Actual Budget and the scripts of the daily chain.

| File | What |
|---|---|
| `docker-compose.yml` | The stack: `actual_server`, `proxy` (nginx, TLS) and `app_server` (Fin OS). Images pinned by digest. |
| `nginx/default.conf.template` | `:5006` to Actual, `:5010` for the app and `/api` to the Fin OS server. |
| `.env.example` | All settings; copy to `.env` (outside Git). |
| `config.mjs`, `verbinding.mjs` | Connection to Actual for scripts: live, or on a disconnected copy. |
| `sync.mjs` | Bank sync via Enable Banking (step `bank-sync`). |
| `koppel_eigen_overboekingen.mjs` | Link money between own accounts as a real transfer. Reads `config/eigen-rekeningen.csv`. |
| `koppel_spaarpotten.mjs` | Route savings transfers to the matching pot account. |
| `export.mjs` | Export accounting data for the checks (`_audit/actual-tx.json`). |
| `paypal_abonnementen.mjs` | Determine recurring PayPal expenses. |
| `bronstatus.mjs` | Honest status line per source, including bank-consent expiry. |
| `apply.mjs`, `categorie_indeling.mjs`, `categorieboom.mjs` | Setup: apply structure and category tree in Actual. |
| `importeer_historie.mjs`, `importeer_creditcard.mjs` | One-time imports from bank exports (`FINOS_CSV`, `FINOS_CC_CSV`). |
| `cert-regenerate.sh` | Regenerate the local TLS certificate. |

`config.mjs` loads `actual/.env` and requires `ACTUAL_BUDGET_ID`; the repository
contains no default budget id. `koppel_spaarpotten.mjs` reads the pot-to-account
mapping from `config/potten.csv` (`fysieke_rekening`) and the payment account
names from `config/rekeningen.csv`. `paypal_abonnementen.mjs` also reads the
payment account names from `config/rekeningen.csv`. These files contain
personal configuration and stay outside Git; `config/voorbeeld/` shows the
format with fictional values.

Maintenance scripts through `verbinding.mjs` only report by default; writing
requires `FINOS_SCHRIJVEN=1`, and `--kopie` tries on a disconnected copy first.
Setup and import scripts support `ACTUAL_DRY_RUN=1`. Usage and order are in
[docs/OPERATIONS.md](../docs/OPERATIONS.md).
