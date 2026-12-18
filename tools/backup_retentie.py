"""Beheert de backupretentie: 7 dagelijkse en 4 wekelijkse herstelpunten.

Waarom: een backup op dezelfde schijf beschermt niet tegen schijfverlies,
maar wel tegen een verkeerde wijziging of een mislukte import. Zonder
retentie loopt de map vol of verdwijnen juist de oudere herstelpunten.

Regels:
- dagelijkse punten: de nieuwste 7 back-ups blijven;
- wekelijkse punten: van de rest blijft de oudste per week bewaard, tot 4 weken;
- de rest wordt verwijderd.

Draai: py tools/backup_retentie.py            (alleen tonen)
       py tools/backup_retentie.py --opruimen (ook verwijderen)
"""

from __future__ import annotations

import argparse
import shutil
import stat
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
DAGELIJKS = 7
WEKEN = 4


def lees_backups() -> list[Path]:
    return sorted(
        (p for p in AUDIT.glob("backup-*") if p.is_dir()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )


def map_grootte(pad: Path) -> int:
    return sum(f.stat().st_size for f in pad.rglob("*") if f.is_file())


def verwijder_map(pad: Path) -> None:
    """Verwijder een map, ook als er alleen-lezen bestanden in zitten.

    Waarom: Windows weigert een alleen-lezen bestand te verwijderen en geeft dan
    WinError 5. Een back-up bevat een kopie van `actual/.env`, en zo'n kopie kan
    de alleen-lezen vlag dragen. Zonder deze stap stopt de dagelijkse keten bij
    het opruimen en loopt de map met herstelpunten vol.
    """

    def herstel(functie, doel, fout):  # noqa: ANN001
        try:
            Path(doel).chmod(stat.S_IWRITE | stat.S_IREAD)
            functie(doel)
        except OSError:
            raise fout

    if sys.version_info >= (3, 12):
        shutil.rmtree(pad, onexc=herstel)
    else:  # pragma: no cover - alleen voor Python 3.11
        shutil.rmtree(pad, onerror=lambda f, d, e: herstel(f, d, e[1]))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--opruimen", action="store_true", help="ook verwijderen")
    args = parser.parse_args()

    backups = lees_backups()
    if not backups:
        print("Geen back-ups gevonden onder _audit/backup-*")
        return 0

    print(f"back-ups gevonden: {len(backups)}")
    print()
    print(f"  {'bewaren':<9}{'datum':<18}{'grootte':>10}  reden")

    bewaren: set[Path] = set()
    gedekte_weken: set[tuple[int, int]] = set()

    for index, pad in enumerate(backups):
        moment = datetime.fromtimestamp(pad.stat().st_mtime)
        week = moment.isocalendar()[:2]
        if index < DAGELIJKS:
            bewaren.add(pad)
            gedekte_weken.add(week)
            reden = "dagelijks"
        else:
            weken_terug = (datetime.now() - moment).days // 7
            if weken_terug < WEKEN and week not in gedekte_weken:
                bewaren.add(pad)
                gedekte_weken.add(week)
                reden = f"weekpunt (-{weken_terug}w)"
            elif weken_terug >= WEKEN:
                reden = "vervallen (ouder dan 4 weken)"
            else:
                reden = "vervallen (week al gedekt)"

        print(
            f"  {'ja' if pad in bewaren else 'nee':<9}"
            f"{moment.strftime('%Y-%m-%d %H:%M'):<18}"
            f"{map_grootte(pad) / 1024 / 1024:>9.2f}M  {reden}"
        )

    verwijderen = [p for p in backups if p not in bewaren]
    print()
    print(f"bewaren: {len(bewaren)} | verwijderen: {len(verwijderen)}")

    if not args.opruimen:
        print("\nDroge run. Voeg --opruimen toe om echt te verwijderen.")
        return 0

    verwijderd = 0
    for pad in verwijderen:
        resolved = pad.resolve()
        # Veiligheidsgrens: nooit buiten _audit verwijderen.
        if not str(resolved).startswith(str(AUDIT.resolve())):
            print(f"  OVERGESLAGEN buiten _audit: {pad}")
            continue
        verwijder_map(resolved)
        verwijderd += 1
        print(f"  verwijderd: {pad.name}")
    print(f"\nverwijderd: {verwijderd}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
