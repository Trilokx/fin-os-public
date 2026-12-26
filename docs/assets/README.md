# Assets

All visuals in this repository are **illustrative mockups with fictional demo
data**. They are not screenshots of real accounts and contain no real personal
information. All visible text is English; merchants, accounts, balances and names
are invented (Northwind Market, Cloudline, Metro Transit, Sample Bank, “Sam”).
No real accounts and no third-party logos are shown.

## Inventory and attribution

| File | Dimensions | Description | Type | Source / author | License | Modifications |
|---|---|---|---|---|---|---|
| `banner.png` | 2560×880 | Dark README banner: “Personal finances, accurate down to the cent.” | Illustrative mockup | Creative Studio, rendered from `src/html/banner.html` via `src/build.py` | Same as repository | None |
| `dashboard-light.png` | 2880×1800 | Dashboard in light theme | Illustrative mockup | Creative Studio, rendered from `src/html/dashboard-light.html` via `src/build.py` | Same as repository | None |
| `dashboard-dark.png` | 2880×1800 | Dashboard in dark theme | Illustrative mockup | Creative Studio, rendered from `src/html/dashboard-dark.html` via `src/build.py` | Same as repository | None |
| `transactions.png` | 2880×1800 | Ledger with categories (light) | Illustrative mockup | Creative Studio, rendered from `src/html/transactions.html` via `src/build.py` | Same as repository | None |
| `calendar.png` | 2880×1800 | Daily balance projection (dark) | Illustrative mockup | Creative Studio, rendered from `src/html/calendar.html` via `src/build.py` | Same as repository | None |
| `cash-flow.png` | 2880×1800 | In/out, sankey and 30-day outlook (light) | Illustrative mockup | Creative Studio, rendered from `src/html/cash-flow.html` via `src/build.py` | Same as repository | None |
| `recurring.png` | 2880×1800 | Fixed costs, subscriptions and flags (dark) | Illustrative mockup | Creative Studio, rendered from `src/html/recurring.html` via `src/build.py` | Same as repository | None |
| `budget.png` | 2880×1800 | Three-layer flexible budget (light) | Illustrative mockup | Creative Studio, rendered from `src/html/budget.html` via `src/build.py` | Same as repository | None |
| `accounts.png` | 2880×1800 | Accounts, net worth and reconciliation (light) | Illustrative mockup | Creative Studio, rendered from `src/html/accounts.html` via `src/build.py` | Same as repository | None |
| `phone-light.png` | 780×1688 | Mobile dashboard, light theme | Illustrative mockup | Creative Studio, rendered from `src/html/phone-light.html` via `src/build.py` | Same as repository | None |
| `phone-dark.png` | 780×1688 | Mobile dashboard, dark theme | Illustrative mockup | Creative Studio, rendered from `src/html/phone-dark.html` via `src/build.py` | Same as repository | None |
| `social-preview.png` | 1280×640 | Repository social preview | Illustrative mockup | Creative Studio, rendered from `src/html/social-preview.html` via `src/build.py` | Same as repository | None |
| `src/` | — | Generator (`build.py`), HTML/CSS/SVG mockup sources (`html/`), Geist font (`fonts/`) and brand source files (`brand/`) | Source files | Creative Studio / Fin OS maintainers | Same as repository; Geist font under SIL OFL 1.1 (`src/fonts/LICENSE-Geist.txt`) | None |

All mockups use fictional demo data only. The `social-preview.png` is intended
for the repository's GitHub social preview setting; the other images are
referenced from the README or product documentation.

## Brand attribution

- **Fin OS mark:** `src/brand/favicon.svg` and `src/brand/icon-512.png` are the
  existing Fin OS project mark from `app/frontend/public/`; the in-app logo uses
  the same geometry as inline SVG.
- **Typeface:** Geist (SIL Open Font License 1.1; license text in
  `src/fonts/LICENSE-Geist.txt`).
- **Layout and visual identity:** follow the existing Fin OS app design tokens.
  No company logos or endorsements are shown.

## Rebuilding

The mockup sources are reproducible:

```bash
python3 docs/assets/src/build.py
```

The script regenerates `docs/assets/src/html/*.html` and renders every PNG with
headless Google Chrome (viewport 1440×900 at 2×; phones 390×844 at 2×). The
`CHROME` constant at the top of `build.py` points to the local Chrome binary;
adjust it if Chrome is installed elsewhere.

## Trademarks

All product names, logos and brands are property of their respective owners. Use of these names, logos and brands does not imply endorsement.
