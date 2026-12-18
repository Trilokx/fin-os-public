# -*- coding: utf-8 -*-
"""Rolt de gebouwde frontend uit naar actual/webroot.

Waarom een eigen script: uitrollen is vier handelingen die je in de juiste
volgorde moet doen (oude webroot bewaren, nieuwe neerzetten, de gegenereerde
configuratie opnieuw schrijven, controleren dat het serveert). Handmatig gaat
dat een keer mis.

Bron is de build van de werkende fork (`_audit/actual-upstream`), niet de schone
reproduceerbare build. Reden: die twee verwijzen naar een verschillende
worker-chunk, en de uitgerolde omgeving draait de worker uit de fork.

Gebruik: py tools/frontend_uitrollen.py
Wijzigt alleen `actual/webroot`; de vorige versie blijft bewaard onder `_audit`.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
BUILD = AUDIT / "actual-upstream" / "packages" / "desktop-client" / "build"
WEBROOT = ROOT / "actual" / "webroot"


def main() -> int:
    if not BUILD.is_dir():
        raise SystemExit(f"Geen build gevonden in {BUILD}. Bouw eerst de frontend.")
    if not (BUILD / "index.html").is_file():
        raise SystemExit("De build heeft geen index.html; niets uitgerold.")

    if WEBROOT.exists():
        oud = AUDIT / f"webroot-oud-{datetime.now():%Y%m%d-%H%M%S}"
        shutil.move(str(WEBROOT), str(oud))
        print(f"vorige webroot bewaard: {oud.name}")

    shutil.copytree(BUILD, WEBROOT)
    print(f"nieuwe webroot geplaatst ({sum(1 for _ in WEBROOT.rglob('*'))} items)")

    # Sinds 30-09-2026 is Actual weer (bijna) standaard: geen eigen schermen,
    # thema of gegenereerde JSON meer in de webroot. De app staat op poort 5010.

    bundels = sorted((WEBROOT / "static" / "js").glob("index.*.js"))
    werkers = sorted((WEBROOT / "kcab").glob("kcab.worker.*.js"))
    if not bundels or not werkers:
        raise SystemExit("Bundel of worker ontbreekt; controleer de build.")
    print(f"bundel : {bundels[0].name}")
    print(f"worker : {werkers[0].name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
