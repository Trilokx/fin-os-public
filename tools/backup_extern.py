"""Versleutelde back-up naar een plek buiten deze machine, met bewezen herstel.

Op de macOS-server is dit de opvolger van
`backup_mac.py`: die stuurde vanaf Windows naar de Mac. Nu maakt de Mac zelf het
archief en zet het in een map die ergens anders terechtkomt, bijvoorbeeld een
Syncthing-map die naar de pc gaat of een externe schijf.

- Het archief is hetzelfde als bij `backup_mac.py`: het nieuwste herstelpunt
  (`_audit/backup-*`), ingepakt en versleuteld met AES-256 (openssl, pbkdf2,
  600.000 rondes) met de sleutel uit `~/.finos/backup-sleutel.txt`.
- De doelmap staat in `FINOS_BACKUP_DOEL` of in `~/.finos/backup-doel.txt`. Zonder
  doelmap faalt de stap: een stille keten zonder externe back-up is erger dan een
  zichtbare fout.
- Na het wegschrijven wordt het archief uit de doelmap ontsleuteld en vergeleken
  met het herstelpunt: alleen een terug te halen back-up telt.
- Bewaard: de nieuwste 14 archieven in de doelmap.

  python tools/backup_extern.py           maak, versleutel, schrijf weg, verifieer
  python tools/backup_extern.py --lijst   toon wat er in de doelmap staat
"""
from __future__ import annotations

import hashlib
import os
import shutil
import sys
import tarfile
import tempfile
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from backup_mac import AUDIT, maak_archief, nieuwste_herstelpunt, ontsleutel  # noqa: E402

BEWAAR = 14
DOEL_BESTAND = Path.home() / ".finos" / "backup-doel.txt"
LOG = AUDIT / "backup-extern.log"


def doelmap() -> Path:
    tekst = os.environ.get("FINOS_BACKUP_DOEL") or (
        DOEL_BESTAND.read_text(encoding="utf-8").strip() if DOEL_BESTAND.exists() else ""
    )
    if not tekst:
        raise SystemExit(
            f"Geen doelmap voor de externe back-up: zet hem in {DOEL_BESTAND} of in FINOS_BACKUP_DOEL."
        )
    doel = Path(tekst).expanduser()
    if not doel.is_dir():
        raise SystemExit(f"De doelmap voor de externe back-up bestaat niet (of is niet aangesloten): {doel}")
    return doel


def bestanden_van(map_: Path) -> dict[str, str]:
    """Relatief pad -> sha256 van elk bestand in een map."""
    return {
        str(p.relative_to(map_)).replace("\\", "/"): hashlib.sha256(p.read_bytes()).hexdigest()
        for p in sorted(map_.rglob("*"))
        if p.is_file()
    }


def verifieer(enc: Path, herstelpunt: Path) -> tuple[bool, str]:
    """Ontsleutel en pak uit in een tijdelijke map; elk bestand moet gelijk zijn aan het herstelpunt."""
    with tempfile.TemporaryDirectory() as tmp:
        tar_pad = Path(tmp) / "herstel.tar.gz"
        ontsleutel(enc, tar_pad)
        with tarfile.open(tar_pad, "r:gz") as archief:
            archief.extractall(Path(tmp) / "uit", filter="data")
        terug = Path(tmp) / "uit" / herstelpunt.name
        verwacht, gevonden = bestanden_van(herstelpunt), bestanden_van(terug)
        if verwacht != gevonden:
            return False, f"{len(verwacht)} verwacht, {len(gevonden)} teruggevonden of inhoud anders"
        return True, f"{len(gevonden)} bestanden terug te halen"


def retentie(doel: Path) -> int:
    archieven = sorted(doel.glob("finos-backup-*.tar.gz.enc"), key=lambda p: p.stat().st_mtime, reverse=True)
    for oud in archieven[BEWAAR:]:
        oud.unlink()
    return min(len(archieven), BEWAAR)


def maak() -> int:
    doel = doelmap()
    herstelpunt = nieuwste_herstelpunt()
    enc_pad, digest = maak_archief(herstelpunt)
    bestemming = doel / enc_pad.name
    shutil.copy2(enc_pad, bestemming)
    enc_pad.unlink(missing_ok=True)
    goed, detail = verifieer(bestemming, herstelpunt)
    aantal = retentie(doel)
    regel = (
        f"{datetime.now().isoformat(timespec='seconds')} | {herstelpunt.name} | {bestemming.name} "
        f"| sha256 {digest[:16]} | {'OK' if goed else 'FOUT'}: {detail} | {aantal} bewaard"
    )
    with LOG.open("a", encoding="utf-8") as greep:
        greep.write(regel + "\n")
    print(regel)
    return 0 if goed else 1


def lijst() -> int:
    doel = doelmap()
    for p in sorted(doel.glob("finos-backup-*.tar.gz.enc")):
        print(f"{p.name}  {p.stat().st_size / 1_048_576:.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(lijst() if "--lijst" in sys.argv[1:] else maak())
