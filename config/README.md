# config/

Your own configuration: amounts, accounts, pots, goals and fixed costs. These
files contain personal data and are **outside Git**. Only
[`voorbeeld/`](voorbeeld/) is committed, with fictional data in exactly the same
format.

Fresh install: copy the example and fill in your own data.

```bash
cp config/voorbeeld/* config/
```

Without local files (CI, a fresh clone), the workbook and tests automatically
use `voorbeeld`. `FINOS_CONFIG_DIR` selects an explicit directory.

| File | Contents | Used by |
|---|---|---|
| `instellingen.csv` | Salary, salary day, buffers, spending money | workbook |
| `rekeningen.csv` | Own accounts with type and role; rows with `soort=betaal` are used as payment accounts by the savings linker and PayPal matcher | workbook, checks, savings linking |
| `eigen-rekeningen.csv` | Name and IBAN of own payment accounts | linking transfers |
| `saldi.csv` | Confirmed balances (e.g. from the banking app) | workbook, check page |
| `potten.csv`, `doelen.csv`, `allocaties.csv` | Savings pots, goals and starting balances; `potten.csv` maps each pot name to its physical savings account number in `fysieke_rekening` | savings pots, app (goal starting balance), workbook, savings linking |
| `vaste-lasten.csv`, `verplichtingen.csv` | Fixed costs and when they fall due | workbook, setup |
| `budgetten.csv`, `salarisverdeling.csv` | Budget and salary distribution | workbook |
| `vermogen.csv` | Assets and liabilities without bank connection | setup, app |
| `categorie-regels.csv` | Rules for the workbook (the app uses Actual's rules) | workbook |
| `correcties.csv` | Manual corrections per transaction | workbook |
| `planning.json` | Which planning sections are complete | workbook |

Files written by the chain (`enablebanking-sessies.csv`) and keys
(`enablebanking/`) live here too and are also outside Git.
