# Operations

Everything needed to run Fin OS in production: installing, deploying, rolling
back, backups and bank consent. Fin OS runs on one always-on host (the reference
setup is a macOS server with Docker and launchd). Development and tests happen
elsewhere, using the demo.

> **One machine at a time.** Two installations syncing with the same bank will
> diverge. Stop the old one before activating the new one.

## Overview

| What | Where |
|---|---|
| Code | `~/finos` (branch `main`) |
| App | `https://localhost:5010` on the host; via Tailscale `https://<server>.<tailnet>.ts.net/` |
| Actual | `https://localhost:5006`; via Tailscale on port `8443` |
| Configuration | `actual/.env` (keys), `config/` (own data), both outside Git |
| Accounting data | `actual/actual-data/` (Actual), `actual/app-data/` (Fin OS) |
| Logs | `_audit/mac-keten.log`, `_audit/keten-fouten.log`, `_audit/launchd-*.log` |
| Schedule | launchd: `nl.finos.start`, `nl.finos.bewaak` (every 5 min), `nl.finos.sync` (07, 12, 17, 22) |

## Install

Requirements: Docker Desktop (starts at login), Node 22, Python 3.13, Git, auto
login enabled, FileVault optional (with FileVault the stack starts only after
unlocking).

```bash
git clone https://github.com/Trilokx/fin-os-public.git ~/finos
cd ~/finos
cp actual/.env.example actual/.env          # fill in keys
cp config/voorbeeld/*.csv config/voorbeeld/planning.json config/   # then fill in your own data
bash mac/installeer.sh                      # Python environment, Node dependencies, launchd files
bash mac/finos.sh bouw                      # test, build, start
bash mac/installeer.sh --activeer           # enable scheduling
```

Set `ACTUAL_BUDGET_ID` in `actual/.env`; no budget id has a default in the
repository. The savings linker reads the physical savings account number per
pot from `fysieke_rekening` in `config/potten.csv` and the payment account names
from `config/rekeningen.csv`. Fill in your own configuration before running the
chain.

For private access from your own devices with Tailscale:

```bash
tailscale serve --bg --https=443 https+insecure://localhost:5010
tailscale serve --bg --https=8443 https+insecure://localhost:5006
```

Add the Tailscale origin to `FINOS_APP_ORIGIN` in `actual/.env` (comma-separated
for multiple values), otherwise the server rejects writes from that address.

## Deploy

Always create a rollback image first, then update and build:

```bash
cd ~/finos
docker tag finos-app-server:lokaal finos-app-server:voor-<what>-<date>
git pull
bash mac/finos.sh bouw
```

`bouw` installs dependencies, runs lint, typecheck and all tests, builds the
frontend and the server image, and restarts. It stops at the first failure and
keeps the old version running. Do not interrupt it halfway, also not by
redirecting its output.

After deploying:

```bash
bash mac/finos.sh status
curl -sk https://localhost:5010/api/gezondheid | python3 -m json.tool | head
```

## Roll back

| Level | How |
|---|---|
| **One app change** | In the app, use the undo action, or open Settings → Changes. |
| **The app version** | `docker tag finos-app-server:voor-<what>-<date> finos-app-server:lokaal`, then `docker compose -f actual/docker-compose.yml up -d app_server`, and `git checkout` the same version for the frontend, followed by `bash mac/finos.sh bouw`. |
| **The accounting data** | Restore a restore point (see below). |

## Backups and restore

| Type | When | Where |
|---|---|---|
| Local backup | Every sync; 7 daily and 4 weekly kept | `_audit/backup-*` |
| Restore point | Before every major change: `python3 tools/herstelpunt.py --naam voor-<what>` | `_audit/herstelpunt-*` |
| Off-site backup | Every sync; encrypted, with a restore test | destination configured in `~/.finos/backup-doel.txt`, optionally synced with Syncthing |

The off-site backup key lives in `~/.finos/backup-sleutel.txt`. **Keep a copy
somewhere else**: without that key no off-site backup can be opened.

**Restore the accounting data:**

1. `bash mac/finos.sh stop`
2. Copy the budget file from `_audit/herstelpunt-*/actual/actual-data/user-files/`
   to `actual/actual-data/user-files/` and remove the `.sqlite-wal` and
   `.sqlite-shm` files next to it.
3. Move `actual/.actual-api-cache` aside (an old cache pushes the wrong snapshot
   back).
4. `bash mac/finos.sh start` and verify with `bash mac/finos.sh sync`.

## Renewing bank consent

Consent for bank and PayPal connections through Enable Banking expires after 90
days. Fin OS warns from 14 days before (Dashboard, Data health). Renewal takes
about fifteen minutes: you log in to the bank yourself; the checks around it are
scripted. You are responsible for completing the bank's login and confirmation;
never store or ask for bank credentials in a script or agent.

**Why `https://localhost:5006`.** Enable Banking redirects back to the
application's redirect URL, typically
`https://localhost:5006/enablebanking/auth_callback`. Using the Tailscale address
gives *Redirect URI not allowed*. From another computer, forward local port 5006
to Actual on the host over SSH.

### From Windows in one go

```powershell
powershell -ExecutionPolicy Bypass -File tools\bank-vernieuwen.ps1 -Server <user>@<host>
```

`-Server` defaults to `$env:FINOS_SERVER`, or `mac` from your `~/.ssh/config`.
The script checks connectivity and local port 5006, takes a snapshot, opens the
tunnel and Actual, waits while you re-link, then verifies and records the new
expiry date.

### Manually (or on the host itself)

1. `bash mac/finos.sh bankkoppeling voor` on the host: snapshot of the accounts.
2. From another computer: `ssh -L 5006:127.0.0.1:5006 <server>` and keep it open.
   Use `127.0.0.1`, not `localhost`: on the host `localhost` may resolve to IPv6
   and reach another process.
3. Open `https://localhost:5006/bank-sync`, accept the certificate and log in. A
   browser that does not have the budget yet downloads and processes all changes
   first; that can take minutes.
4. Card **Enable Banking** → *Link bank account* → country, bank, *personal* →
   *Link bank in browser*. Log in at the bank and confirm.
5. In **Connect accounts**: for each row choose *Set up bank sync*, select the
   **existing** account, then *Link accounts*. Never choose *Create new account*
   and never click *Unlink accounts*. If two accounts share a name, the balance
   in the *Balance* column matches the last bank balance of the corresponding
   Actual account.
6. Repeat steps 4 and 5 for each bank or provider.
7. `bash mac/finos.sh bankkoppeling na --schrijf` on the host. It verifies that no
   account appeared or disappeared, there are no duplicate names, and every link
   is renewed and synced; then records the expiry date in
   `config/enablebanking-sessies.csv` (the previous version moves to `_audit/`).
   On any error it records nothing.

**Expiry date.** Actual does not keep Enable Banking's session id, so
`tools/eb_verval.py` stops working after re-linking. `bankkoppeling.py` derives
the date: Actual requests consent for 90 days from *Link bank account*, and the
link time is in the CRDT messages. The snapshot (or without a snapshot: the link
time minus one day) is the safe lower bound, so Fin OS warns early and never late.

**Without a tunnel (optional, untested).** If you add
`https://<server>.<tailnet>.ts.net:8443/enablebanking/auth_callback` as an extra
redirect URL to the application in the Enable Banking Control Panel, you can link
through Tailscale. Actual always uses `<browser address>/enablebanking/auth_callback`.
Check first that the application permits multiple redirect URLs.

## Certificate

nginx uses a self-signed certificate (`actual/actual-data/localhost.crt`). If it
expires or hostnames are added: `bash actual/cert-regenerate.sh` followed by
`docker restart finos-actual-proxy`. Scripts that talk to Actual need
`NODE_EXTRA_CA_CERTS=actual/actual-data/localhost.crt`; `mac/finos.sh` sets it.

## Manual daily check

```bash
cd ~/finos
set -a; . actual/.env; set +a
export NODE_EXTRA_CA_CERTS="$PWD/actual/actual-data/localhost.crt"
node actual/export.mjs
.venv/bin/python -X utf8 tools/overzicht_controle.py
```

Always run the check after a fresh export; on an old export it reports false
differences.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Data health: *sync too old* | Check `_audit/keten-fouten.log`. Often expired consent or no public IP address (needed for bank linking). |
| *Authentication failed: server offline* in a script | `NODE_EXTRA_CA_CERTS` is missing. |
| *Redirect URI not allowed* at Enable Banking | Linked via the Tailscale address. Use `https://localhost:5006` with a tunnel (see Renewing bank consent). |
| Tunnel is up, but `https://localhost:5006` shows no page | Another local program occupies port 5006 (`Get-NetTCPConnection -LocalPort 5006`), or the tunnel points to `localhost` and reaches another process via IPv6 on the host (`lsof -nP -iTCP:5006 -sTCP:LISTEN`, e.g. a forgotten `ssh -L` on the host itself). Tunnel to `127.0.0.1:5006`. |
| Bank consent: *expiry unknown* after re-linking | The link received new ids. Run `bash mac/finos.sh bankkoppeling na --schrijf`. |
| App does not load after deploying | `bash mac/finos.sh status`; restore the previous image if needed (see Roll back). |
| Writes rejected over Tailscale | The origin is missing from `FINOS_APP_ORIGIN`. |
| Duplicate or partial transfers | `actual/koppel_eigen_overboekingen.mjs` (report, `--kopie`, `FINOS_SCHRIJVEN=1`). |
