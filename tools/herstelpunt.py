# -*- coding: utf-8 -*-
"""Legt een bevroren herstelpunt vast met een controleerbaar manifest.

Waarom naast backup_maak.py: die draait dagelijks zonder manifest of API-cache.
Een herstelpunt voor een herstelactie moet ook de API-cache, de configuratie,
de secrets en een manifest met hashes en rekeningtotalen bevatten. Zonder dat
manifest is achteraf niet te bewijzen welke versie is hersteld.

Gebruik: py tools/herstelpunt.py [--naam LABEL]

SQLite-bestanden worden via de online backup-API gekopieerd, zodat
openstaande WAL-writes consistent in het herstelpunt belanden.
App-data wordt gewoon gekopieerd; pauzeer writes voor een samenhangend herstelpunt.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
BUDGET_GLOB = "*group-*.sqlite"

# Wat een herstelpunt moet bevatten. Paden zijn relatief aan de repo-root.
BRONNEN = (
    "actual/actual-data",
    "actual/app-data",
    "actual/.actual-api-cache",
    "config",
    "actual/.env",
)


def sha256(pad: Path) -> str:
    digest = hashlib.sha256()
    with pad.open("rb") as greep:
        for blok in iter(lambda: greep.read(1024 * 1024), b""):
            digest.update(blok)
    return digest.hexdigest()


def kopieer_sqlite(bron: Path, doel: Path) -> None:
    doel.parent.mkdir(parents=True, exist_ok=True)
    bron_db = sqlite3.connect(f"file:{bron.as_posix()}?mode=ro", uri=True)
    doel_db = sqlite3.connect(doel)
    try:
        bron_db.backup(doel_db)
    finally:
        doel_db.close()
        bron_db.close()


def kopieer(bron: Path, doel: Path) -> int:
    """Kopieert een bestand of map. Geeft het aantal gekopieerde bestanden."""
    if not bron.exists():
        return 0
    if bron.is_file():
        doel.parent.mkdir(parents=True, exist_ok=True)
        if bron.suffix == ".sqlite":
            kopieer_sqlite(bron, doel)
        else:
            doel.write_bytes(bron.read_bytes())
        return 1

    aantal = 0
    for pad in sorted(bron.rglob("*")):
        if not pad.is_file():
            continue
        # WAL en SHM zitten al in de online backup; los meenemen geeft een
        # half-afgemaakte transactie in het herstelpunt.
        if pad.suffix in (".sqlite-wal", ".sqlite-shm"):
            continue
        doel_pad = doel / pad.relative_to(bron)
        if pad.suffix == ".sqlite":
            kopieer_sqlite(pad, doel_pad)
        else:
            doel_pad.parent.mkdir(parents=True, exist_ok=True)
            doel_pad.write_bytes(pad.read_bytes())
        aantal += 1
    return aantal


def budget_pad(grondslag: Path) -> Path | None:
    gevonden = sorted(grondslag.glob(BUDGET_GLOB))
    return gevonden[0] if gevonden else None


def bouw_manifest(doel: Path, bron_budget: Path | None) -> dict:
    bestanden = []
    for pad in sorted(doel.rglob("*")):
        if pad.is_file():
            bestanden.append({
                "pad": pad.relative_to(doel).as_posix(),
                "bytes": pad.stat().st_size,
                "sha256": sha256(pad),
            })

    manifest: dict = {
        "gemaakt": datetime.now().astimezone().isoformat(),
        "bestanden": bestanden,
        "aantal_bestanden": len(bestanden),
    }

    if bron_budget is None:
        manifest["budget"] = {"fout": "geen group-*.sqlite gevonden"}
        return manifest

    db = doel / bron_budget.relative_to(ROOT)
    verbinding = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True)
    try:
        manifest["budget"] = {
            "bestand": db.name,
            "integriteit": verbinding.execute("PRAGMA integrity_check").fetchone()[0],
            "berichten": verbinding.execute(
                "select count(*) from messages_binary").fetchone()[0],
        }
    finally:
        verbinding.close()

    # Rekeningtotalen via de bestaande CRDT-reconstructie: een tweede
    # implementatie zou een tweede waarheid opleveren.
    uitkomst = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "rekening_sommen.py"), str(db)],
        capture_output=True, text=True, check=False,
    )
    manifest["rekening_sommen"] = uitkomst.stdout.strip().splitlines()
    if uitkomst.returncode != 0:
        manifest["rekening_sommen_fout"] = uitkomst.stderr.strip()
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--naam", default=None, help="label voor het herstelpunt")
    args = parser.parse_args()

    label = args.naam or datetime.now().strftime("%Y%m%d-%H%M%S")
    doel = AUDIT / f"herstelpunt-{label}"
    if doel.exists():
        raise SystemExit(f"Bestaat al: {doel}")

    bron_budget = budget_pad(ROOT / "actual" / "actual-data" / "user-files")
    gekopieerd = 0
    for rel in BRONNEN:
        gekopieerd += kopieer(ROOT / rel, doel / rel)

    manifest = bouw_manifest(doel, bron_budget)
    (doel / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"Herstelpunt: {doel}")
    print(f"bestanden: {manifest['aantal_bestanden']}")
    budget = manifest.get("budget", {})
    print(f"budget: {budget.get('bestand')} integriteit={budget.get('integriteit')}"
          f" berichten={budget.get('berichten')}")
    for regel in manifest.get("rekening_sommen", []):
        print(f"  {regel}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
