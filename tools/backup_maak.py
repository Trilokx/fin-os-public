"""Maakt een lokale backup van budget, app-data, configuratie en .env.

SQLite-bestanden worden met de online backup-API gekopieerd, zodat ook
openstaande WAL-writes consistent in het herstelpunt belanden.
App-data wordt gewoon gekopieerd; pauzeer writes voor een samenhangend herstelpunt.
"""

from __future__ import annotations

import shutil
import sqlite3
import time
from datetime import datetime
from pathlib import Path

from backup_retentie import verwijder_map

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"

# Windows kan een map even vergrendelen (indexeerder, virusscanner). Zonder
# herhaling stopt de hele dagelijkse keten op een momentopname die verder klaar
# is: de map staat er dan als .tmp en de rest van de keten wordt overgeslagen.
POGINGEN = 6
WACHTTIJD = 1.5


def kopieer_sqlite(bron: Path, doel: Path) -> None:
    doel.parent.mkdir(parents=True, exist_ok=True)
    bron_db = sqlite3.connect(f"file:{bron}?mode=ro", uri=True)
    doel_db = sqlite3.connect(doel)
    try:
        bron_db.backup(doel_db)
    finally:
        doel_db.close()
        bron_db.close()


def hernoem(bron: Path, doel: Path) -> None:
    for poging in range(POGINGEN):
        try:
            bron.rename(doel)
            return
        except PermissionError:
            if poging == POGINGEN - 1:
                verwijder_map(bron)
                raise
            time.sleep(WACHTTIJD)


def main() -> int:
    AUDIT.mkdir(exist_ok=True)
    naam = datetime.now().strftime("backup-%Y%m%d-%H%M%S")
    doel = AUDIT / naam
    tijdelijk = AUDIT / f".{naam}.tmp"

    if doel.exists() or tijdelijk.exists():
        raise SystemExit(f"Bestaat al: {naam}")

    def negeer(_map: str, namen: list[str]) -> set[str]:
        return {naam for naam in namen if naam.endswith((".sqlite", ".sqlite-wal", ".sqlite-shm"))}

    shutil.copytree(
        ROOT / "actual" / "actual-data",
        tijdelijk / "actual-data",
        ignore=negeer,
    )
    for bron in (ROOT / "actual" / "actual-data").rglob("*.sqlite"):
        rel = bron.relative_to(ROOT / "actual" / "actual-data")
        kopieer_sqlite(bron, tijdelijk / "actual-data" / rel)

    shutil.copytree(ROOT / "config", tijdelijk / "config")
    app_data = ROOT / "actual" / "app-data"
    if app_data.exists():
        shutil.copytree(app_data, tijdelijk / "actual" / "app-data")
    env = ROOT / "actual" / ".env"
    if env.exists():
        (tijdelijk / "actual").mkdir(exist_ok=True)
        shutil.copy2(env, tijdelijk / "actual" / ".env")

    hernoem(tijdelijk, doel)
    print(f"Backup gemaakt: {doel}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
