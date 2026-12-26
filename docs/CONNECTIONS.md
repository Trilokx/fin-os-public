# Connections

What each data source does and does not provide. Everything here was tested or
checked in provider documentation; there are no assumptions about coverage.

The reference setup has been tested with ING payment accounts via Enable Banking
(PSD2), a credit card via CSV export, and PayPal via Enable Banking. Other banks
and providers supported by Enable Banking or Actual may work but are not covered
by this showcase.

## Summary

| Source | Route | Coverage | In Fin OS |
|---|---|---|---|
| Payment accounts (PSD2 bank) | Enable Banking (PSD2) | last 90 days, 4× per day | automatic |
| Older bank history | CSV export | as far back as the bank provides | imported once |
| Savings accounts | not via PSD2 | — | via transfers on the payment account |
| Credit card | CSV export | per export | import in the app (Settings → Credit card) |
| PayPal | Enable Banking (PSD2) | last 90 days | automatic; merchant names for bank debits |
| Pensions and investments without PSD2 | no connection | — | manual balance per account |

## Enable Banking and banks

**History: 90 days.** Some banks reject requests beyond 90 days (tested: day 90
works, day 93 returns `INVALID_INPUT`). Actual never asks more than 89 days back.
Older history therefore comes once from a CSV export
(`actual/importeer_historie.mjs`).

**Consent.** Authorisation expires after 90 days (Actual records that; some banks
allow up to 180). Actual does not store Enable Banking's session id; Fin OS
derives the expiry after re-linking from the link time (`tools/bankkoppeling.py`,
via `mac/finos.sh bankkoppeling`) and warns from 14 days before. Re-linking gives
each account a new `account_id`. Renewal is documented in
[OPERATIONS.md](OPERATIONS.md#renewing-bank-consent).

**What comes through and what does not.** Useful: counterparty (almost always),
counter-account (usually), transaction type, and a description with fixed parts
such as direct-debit mandate ids (the key for Recurring) and terminal/time for
card payments. Sometimes empty: `merchant_category_code`,
`balance_after_transaction` and `value_date`. Batched payments arrive as one
amount; that is a general PSD2 limitation.

**Public IP address.** Some banks require the user's IP address on every call
(`psu-ip-address`). The proxy forwards it; `mac/finos.sh` fetches it at startup
or uses `FINOS_PSU_IP_ADDRESS`.

**Bank balance.** Actual stores the balance reported by the bank on every sync.
Fin OS compares it with the sum of transactions: per account it shows whether the
numbers match to the cent.

## Savings accounts

The PSD2 scope for payment accounts is typically only balances and transactions
of payment accounts: savings accounts fall outside it at every provider. Every
transfer to or from a savings account does appear on the payment account, with
the account number in the description. The chain
(`actual/koppel_spaarpotten.mjs`) routes those transfers to the matching pot
account in Actual, using the physical account numbers from `config/potten.csv`
(outside Git). Interest exists only on the savings account and is added as a
manual balance.

## Credit card

The credit card falls outside the bank's PSD2 authorisation. Card spending does
not appear on the payment account, only the monthly repayment. The card is
therefore its own account in Actual, filled from the CSV export.

- **Import** happens in the app: Settings → Credit card. First a preview (new,
  linked, already present), then import; reversible.
- **Balance.** The export has no balance column. The card is settled to zero
  monthly; the balance is the sum since the last zero point.
- **Repayments** appear on both sides (payment account and card) and are linked
  as a transfer so they are not counted as expenses.
- **Tip:** pay with the debit card where possible (including Apple Pay or Google
  Pay) or with PayPal funded from the payment account. Then everything arrives
  automatically and an export is only needed after periods in which the card was
  used.

## PayPal

PayPal is a full provider in Enable Banking and is linked like a bank. Its
balance is usually zero: PayPal is the payment route, funding runs through the
bank.

Fin OS uses PayPal as a source for merchant names. A bank debit “PayPal Europe” is
matched to the PayPal transaction with the same amount within a seven-day
window, using a mutual-best-candidate algorithm (`domein/koppelen.ts`). Doubts
are not linked; the detail panel explains why a name is what it is. The bank
remains the source of the money; PayPal only says where it went.

**Linking pitfall.** If the Enable Banking application is in *restricted mode*, a
new authorisation returns an empty account list until each account is explicitly
linked to the application in the Enable Banking Control Panel (*Link accounts*).

## Sources without a connection

Pensions at providers without PSD2, investments, real estate and private loans
have no connection. They are off-budget accounts in Actual with a dated manual
balance (Accounts → *Update balance*, a correcting entry that keeps history
intact). Contributions are visible through the debit on the payment account; the
value comes from the provider.

Loans with a fixed repayment (such as a student loan or personal loan) are
estimated by Fin OS from the last known balance and the repayments; the account
is shown as estimated in the app.

## Sources

- Enable Banking FAQ: 90-day history limit and empty account list in restricted
  mode.
- Actual Budget, `app-enablebanking` and `getAccountSyncStartDate` in the source
  (v26.9.0); `startAuth` (`DEFAULT_CONSENT_DAYS`, `valid_until`) and the redirect
  `<origin>/enablebanking/auth_callback` checked in v26.12.0.
- Actual Budget documentation, *Enable Banking Setup*: redirect URL and the
  *Reauthorize* steps.
- Enable Banking ASPSP metadata for ING and PayPal (`maximum_consent_validity`,
  `required_psu_headers`).
