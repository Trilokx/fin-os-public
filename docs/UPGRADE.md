# Upgrading and rolling back

How to update Actual and the custom frontend patch, and how to go back if
something breaks. Everything that is pinned is listed here. Run commands on the
host in `~/finos`, using the Python from `.venv`.

## What is pinned

| Component | Pinned to | Where |
|---|---|---|
| Actual server | `sha256:552beab3dec8c93d46b8b9245612d63c3f123b8a45063a474f53e229b17621d3` (26.9.0) | `actual/docker-compose.yml` |
| nginx proxy | `sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10` | `actual/docker-compose.yml` |
| Actual fork | commit `59fe126f637d858c061e1eeedbef5436c8f2225a` (v26.9.0) | `actual-upstream.lock.json` |
| Translations | commit `8b723f99b6b219f5dbca1eb800b8ee1960bccf28` | `actual-upstream.lock.json` |
| Custom frontend changes | 20 files | `patches/actual-v26.9.0/financieel-os.patch` |

Never leave a tag such as `latest` in place: it changes silently and can break a
working deployment without warning.

## Before every upgrade

1. `python tools/herstelpunt.py --naam voor-upgrade` — frozen restore point of
   budget, app-data, configuration and `.env`.
2. `docker tag finos-app-server:lokaal finos-app-server:voor-upgrade-<date>`.
3. Record the current numbers: `python tools/rekening_sommen.py` and
   `python tools/dagstaat.py`.

## Upgrade Actual server

1. Pull the new version: `docker pull actualbudget/actual-server:<version>`.
2. Read the digest: `docker image inspect actualbudget/actual-server:<version> --format '{{index .RepoDigests 0}}'`.
3. Set that digest in `actual/docker-compose.yml` under `actual_server.image`,
   with the tag in a comment above.
4. `docker compose -f actual/docker-compose.yml up -d`.
5. Verify: the container is `healthy`, `https://localhost:5006` returns 200, and
   `python tools/rekening_sommen.py` returns the same balances as before.
6. Run `bash mac/finos.sh sync` and check that the chain succeeds
   (`_audit/mac-keten.log`).

Note: a new server version may migrate the budget file. An upgrade is therefore
not simply reversible; restore points under `_audit/herstelpunt-*` are your only
way back.

## Upgrade frontend

1. Set the new fork commit in `actual-upstream.lock.json` (`commit`) and, if
   needed, the new `version`.
2. Update the checkout: `git -C _audit/actual-upstream fetch`, then
   `git -C _audit/actual-upstream checkout <commit>`.
3. Apply the patch:
   `git -C _audit/actual-upstream apply patches/actual-v26.9.0/financieel-os.patch`
   and resolve conflicts.
4. Update the patch to the new reality and keep the reverse check green:
   `git -C _audit/actual-upstream apply --check -R patches/actual-v26.9.0/financieel-os.patch`.
5. Prove reproducibility: `python tools/frontend_bouw.py`. It performs a clean
   checkout, patch, translations, `yarn install --immutable`, typecheck, the
   frontend test and the build.
6. Build and deploy:
   `corepack yarn workspace @actual-app/web build:browser` in
   `_audit/actual-upstream`, then `python tools/frontend_uitrollen.py`.
7. Verify: `https://localhost:5006` returns 200, the bundle and the bundled
   translation chunk exist, and the budget loads in the browser.

## Update translations

The `packages/desktop-client/locale` directory is in the fork's `.gitignore`.
Without the pin in `actual-upstream.lock.json`, a clean checkout builds a
frontend without the bundled interface translations. Update the `commit` to the desired state of
`github.com/actualbudget/translations` and run `python tools/frontend_bouw.py`.

## Roll back

Three levels, from light to heavy:

1. **Frontend only.** The previous version lives under `_audit/webroot-oud-*`.
   Rename it back to `actual/webroot`.
2. **The budget.** Stop the server, copy the budget file from the desired
   `_audit/herstelpunt-*/actual/actual-data/user-files/` back to
   `actual/actual-data/user-files/`, remove `.sqlite-wal` and `.sqlite-shm`
   next to it, and start the server.
3. **Everything.** Restore the digests and commit pins to the values in this
   document and rerun the relevant `up -d` and frontend steps.

After every restore: fresh client cache. An old cache can push the wrong change
back to the server. Move `actual/.actual-api-cache` aside and let a script
download again.

## Verify after every upgrade

```bash
.venv/bin/python -m pytest -q
.venv/bin/python tools/rekening_sommen.py
.venv/bin/python tools/dagstaat.py
bash mac/finos.sh sync
```

## Known limitations

- A frontend build from a clean checkout has the same size as the deployed
  bundle, but not the same hash: the worker chunk in the long-lived fork checkout
  points to a different dependency version through hoisting. Functionally
  identical.
- A small number of historical transfers have a link on only one side. Every
  balance is correct; only the label is missing. The daily check knows the count
  and reports a change.
- A new Actual version may migrate the budget file. Going back is then only
  possible through a restore point.
