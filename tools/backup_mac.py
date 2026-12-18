# -*- coding: utf-8 -*-
"""Versleutelde back-up naar de macOS-server, met bewezen herstel.

Waarom: het herstelpunt staat nu op dezelfde schijf als de administratie. Dat
beschermt tegen een verkeerde wijziging, niet tegen schijfverlies. Deze stap
maakt een versleutelde kopie buiten Git en buiten Syncthing, en bewijst dat die
kopie terug te halen is.

Afwijking van het plan: daar staat GPG, maar GPG is op geen van beide machines
geinstalleerd. OpenSSL is dat wel (Git op Windows, Homebrew op de Mac), dus
wordt AES-256-CBC met PBKDF2 gebruikt: even sterk voor dit doel en het werkt
met wat er is.

Beveiliging:
- de sleutel staat buiten de repository in `~/.finos/backup-sleutel.txt`;
- alleen de huidige gebruiker en SYSTEM mogen erbij;
- de sleutel gaat nooit naar de Mac en nooit in de repository (voor de controle op
  de Mac gaat hij alleen over de versleutelde ssh-verbinding, via stdin).

Wachtwoord: de sleutel zelf, zonder regeleinde. Het sleutelbestand is op Windows met
een CRLF-einde geschreven; OpenSSL nam dat CR bij `-pass file:` mee in het wachtwoord
en de Mac sinds OpenSSL 3.6 niet meer (bij `-pass stdin`). Daardoor mislukte op
30-09-2026 het controleren op de Mac, terwijl de back-up zelf in orde was. Nieuwe
back-ups gebruiken daarom het wachtwoord zonder regeleinde, via een omgevingsvariabele
(geen regeleinde-gedrag om op te vertrouwen). Oudere back-ups (met CR) blijven te
herstellen: `ontsleutel` probeert beide.

Gebruik:
  py tools/backup_mac.py --maak             maak, versleutel, stuur, verifieer
  py tools/backup_mac.py --lijst            toon wat er op de Mac staat
  py tools/backup_mac.py --herstel <naam>   haal terug en controleer op Windows
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import os
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tarfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
SLEUTEL = Path.home() / ".finos" / "backup-sleutel.txt"
MAC = "mac"
MAC_MAP = "~/finos-backup"
LOG = AUDIT / "backup-mac.log"

DAGELIJKS = 7
WEKEN = 4


def vind_openssl() -> str:
    gevonden = shutil.which("openssl")
    if gevonden:
        return gevonden
    for kandidaat in (
        r"C:\Program Files\Git\usr\bin\openssl.exe",
        r"C:\Program Files\Git\mingw64\bin\openssl.exe",
    ):
        if Path(kandidaat).exists():
            return kandidaat
    raise SystemExit("openssl niet gevonden; installeer Git for Windows of openssl.")


def zorg_voor_sleutel() -> Path:
    """Maak de sleutel aan en beperk de rechten. Nooit in de repository."""
    if SLEUTEL.exists():
        return SLEUTEL
    SLEUTEL.parent.mkdir(parents=True, exist_ok=True)
    SLEUTEL.write_text(
        base64.urlsafe_b64encode(secrets.token_bytes(32)).decode() + "\n",
        encoding="utf-8",
        newline="\n",
    )
    gebruiker = os.environ.get("USERNAME", "")
    rechten = ["icacls", str(SLEUTEL), "/inheritance:r"]
    if gebruiker:
        rechten += ["/grant:r", f"{gebruiker}:(F)"]
    rechten += ["/grant:r", "SYSTEM:(F)"]
    subprocess.run(rechten, capture_output=True, check=False)
    print(f"Nieuwe sleutel gemaakt: {SLEUTEL}")
    print("LET OP: maak hier een aparte herstelkopie van. Zonder deze sleutel is "
          "geen enkele back-up op de Mac terug te zetten.")
    return SLEUTEL


def nieuwste_herstelpunt() -> Path:
    punten = sorted(
        (p for p in AUDIT.glob("backup-*") if p.is_dir()),
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if not punten:
        raise SystemExit("Geen herstelpunt gevonden; draai eerst tools/backup_maak.py.")
    return punten[0]


def draai(commando: list[str], **kwargs) -> subprocess.CompletedProcess:
    return subprocess.run(commando, capture_output=True, text=True, check=False, **kwargs)


def lees_sleutel() -> str:
    """De sleutel zonder regeleinde: dit is het wachtwoord (zie de uitleg bovenaan)."""
    sleutel = SLEUTEL.read_text(encoding="utf-8").strip()
    if not sleutel:
        raise SystemExit(f"Het sleutelbestand is leeg: {SLEUTEL}")
    return sleutel


def openssl(argumenten: list[str], wachtwoord: str, **kwargs) -> subprocess.CompletedProcess:
    """OpenSSL met het wachtwoord uit een omgevingsvariabele: geen regels en geen regeleindes om mis te lopen."""
    return subprocess.run(
        [vind_openssl(), *argumenten, "-pass", "env:FINOS_BACKUP_SLEUTEL"],
        env={**os.environ, "FINOS_BACKUP_SLEUTEL": wachtwoord},
        check=False,
        **kwargs,
    )


def ontsleutel(enc: Path, uit: Path) -> str:
    """Ontsleutel naar `uit` en zeg welk wachtwoord paste: `huidig`, of `oud` (met CR, voor back-ups van vóór 30-09-2026)."""
    sleutel = lees_sleutel()
    laatste_fout = ""
    for naam, wachtwoord in (("huidig", sleutel), ("oud", sleutel + "\r")):
        r = openssl(
            ["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-in", str(enc), "-out", str(uit)],
            wachtwoord,
            capture_output=True,
        )
        # Met een verkeerd wachtwoord slaagt het uitpakken soms toevallig (1 op 256); het resultaat moet gzip zijn.
        if r.returncode == 0 and uit.is_file() and uit.read_bytes()[:2] == b"\x1f\x8b":
            return naam
        laatste_fout = r.stderr.decode(errors="replace").strip()[:200]
        uit.unlink(missing_ok=True)
    raise SystemExit(f"Ontsleutelen mislukt: {laatste_fout}")


def maak_archief(herstelpunt: Path) -> tuple[Path, str]:
    """Pak het herstelpunt in en versleutel het met de sleutel."""
    stempel = datetime.now().strftime("%Y%m%d-%H%M%S")
    tar_pad = AUDIT / f".backup-mac-{stempel}.tar.gz"
    enc_pad = AUDIT / f"finos-backup-{stempel}.tar.gz.enc"

    with tarfile.open(tar_pad, "w:gz") as archief:
        archief.add(herstelpunt, arcname=herstelpunt.name)

    uitkomst = openssl(
        ["enc", "-aes-256-cbc", "-salt", "-pbkdf2", "-iter", "600000", "-in", str(tar_pad), "-out", str(enc_pad)],
        lees_sleutel(),
        capture_output=True,
        text=True,
    )
    tar_pad.unlink(missing_ok=True)
    if uitkomst.returncode != 0:
        raise SystemExit(f"Versleutelen mislukt: {uitkomst.stderr.strip()}")

    return enc_pad, hashlib.sha256(enc_pad.read_bytes()).hexdigest()


def verstuur(enc_pad: Path) -> None:
    draai(["ssh", MAC, f"mkdir -p {MAC_MAP}"])
    uitkomst = draai(["scp", "-q", str(enc_pad), f"{MAC}:{MAC_MAP}/{enc_pad.name}"])
    if uitkomst.returncode != 0:
        raise SystemExit(f"Versturen mislukt: {uitkomst.stderr.strip()}")


def verifieer_op_mac(naam: str, digest: str) -> tuple[bool, str]:
    """Bewijs op de Mac dat het archief te openen is en het budget heel is."""
    script = (
        f"set -e; cd {MAC_MAP}; "
        f"test \"$(shasum -a 256 {naam} | cut -d' ' -f1)\" = \"{digest}\"; "
        "tmp=$(mktemp -d); "
        f"openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -in {naam} "
        "-pass stdin | tar -xzf - -C \"$tmp\"; "
        "db=$(find \"$tmp\" -name '*group-*.sqlite' -print -quit); test -n \"$db\"; "
        "sqlite3 \"$db\" 'pragma integrity_check;' ; "
        "sqlite3 \"$db\" 'select count(*) from messages_binary;' ; "
        "rm -rf \"$tmp\""
    )
    # Als bytes, met een gewoon LF-einde: tekstmodus maakt er op Windows een CRLF van en
    # dat CR wordt, afhankelijk van de OpenSSL-versie op de Mac, wel of niet meegeteld.
    uitkomst = subprocess.run(
        ["ssh", MAC, script],
        input=(lees_sleutel() + "\n").encode("utf-8"),
        capture_output=True, check=False,
    )
    stdout = uitkomst.stdout.decode("utf-8", errors="replace")
    regels = [r for r in stdout.strip().splitlines() if r.strip()]
    if uitkomst.returncode != 0 or not regels:
        return False, (uitkomst.stderr.decode("utf-8", errors="replace").strip()[:200] or "geen uitvoer")
    if regels[0].strip() != "ok":
        return False, f"integriteit op de Mac is {regels[0].strip()}"
    berichten = regels[1].strip() if len(regels) > 1 else "?"
    return True, f"integriteit ok, {berichten} berichten"


def retentie_op_mac() -> str:
    """Zeven dagpunten en vier weekpunten, zoals het plan vraagt.

    Latex-vrij ontworpen: eerst de nieuwste zeven laten staan, daarna per week
    het nieuwste punt houden en de rest wegdoen.
    """
    script = (
        f"cd {MAC_MAP} 2>/dev/null || exit 0; "
        f"ls -1t finos-backup-*.tar.gz.enc 2>/dev/null | tail -n +{DAGELIJKS + 1} "
        "> /tmp/finos-oud.txt; "
        ": > /tmp/finos-bewaar.txt; "
        "while read -r f; do "
        "d=$(echo \"$f\" | sed 's/finos-backup-\\([0-9]\\{8\\}\\)-.*/\\1/'); "
        "w=$(date -j -f '%Y%m%d' \"$d\" '+%G-%V' 2>/dev/null); "
        "if ! grep -qx \"$w\" /tmp/finos-bewaar.txt; then echo \"$w\" >> /tmp/finos-bewaar.txt; "
        "echo \"$f\" >> /tmp/finos-hou.txt; fi; done < /tmp/finos-oud.txt; "
        f"head -n {WEKEN} /tmp/finos-hou.txt > /tmp/finos-hou2.txt 2>/dev/null; "
        "comm -23 <(sort /tmp/finos-oud.txt) <(sort /tmp/finos-hou2.txt 2>/dev/null || true) "
        "| xargs -r rm -f; rm -f /tmp/finos-oud.txt /tmp/finos-bewaar.txt "
        "/tmp/finos-hou.txt /tmp/finos-hou2.txt; "
        "ls -1 finos-backup-*.tar.gz.enc 2>/dev/null | wc -l"
    )
    uitkomst = draai(["ssh", MAC, script])
    return uitkomst.stdout.strip().splitlines()[-1] if uitkomst.stdout.strip() else "?"


def schrijf_log(regel: str) -> None:
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as greep:
        greep.write(regel + "\n")


def maak() -> int:
    zorg_voor_sleutel()
    herstelpunt = nieuwste_herstelpunt()
    enc_pad, digest = maak_archief(herstelpunt)
    verstuur(enc_pad)
    goed, detail = verifieer_op_mac(enc_pad.name, digest)
    aantal = retentie_op_mac()
    enc_pad.unlink(missing_ok=True)

    regel = (
        f"{datetime.now().isoformat(timespec='seconds')} | {herstelpunt.name} "
        f"| {enc_pad.name} | sha256 {digest[:16]} | "
        f"{'geverifieerd' if goed else 'MISLUKT'} ({detail}) | op de Mac: {aantal}"
    )
    schrijf_log(regel)
    print(regel)
    if not goed:
        return 1
    print(f"Herstel bewezen op de Mac: {detail}")
    return 0


def lijst() -> int:
    uitkomst = draai(["ssh", MAC, f"ls -lh {MAC_MAP}/finos-backup-*.tar.gz.enc 2>/dev/null"])
    print(uitkomst.stdout.strip() or "geen back-ups op de Mac")
    return 0


def herstel(naam: str) -> int:
    """Haal een back-up terug naar Windows en controleer hem daar."""
    doelmap = AUDIT / "herstel-test"
    doelmap.mkdir(parents=True, exist_ok=True)
    enc = doelmap / naam
    uitkomst = draai(["scp", "-q", f"{MAC}:{MAC_MAP}/{naam}", str(enc)])
    if uitkomst.returncode != 0:
        raise SystemExit(f"Terughalen mislukt: {uitkomst.stderr.strip()}")

    tar_pad = doelmap / naam.replace(".enc", "")
    wachtwoord = ontsleutel(enc, tar_pad)

    uitpakmap = doelmap / "uitgepakt"
    if uitpakmap.exists():
        shutil.rmtree(uitpakmap)
    with tarfile.open(tar_pad, "r:gz") as archief:
        archief.extractall(uitpakmap, filter="data")

    budget = sorted(uitpakmap.rglob("*group-*.sqlite"))
    if not budget:
        raise SystemExit("Geen budgetbestand in de teruggehaalde back-up.")

    verbinding = sqlite3.connect(f"file:{budget[0].as_posix()}?mode=ro", uri=True)
    try:
        integriteit = verbinding.execute("PRAGMA integrity_check").fetchone()[0]
        berichten = verbinding.execute(
            "select count(*) from messages_binary"
        ).fetchone()[0]
    finally:
        verbinding.close()

    stand = draai([
        sys.executable, str(ROOT / "tools" / "rekening_sommen.py"), str(budget[0]),
    ])
    kop = [
        r for r in stand.stdout.splitlines()
        if r.startswith("Creditcard") or r.startswith("Hoofdrekening")
    ]

    goed = integriteit == "ok"
    schrijf_log(
        f"{datetime.now().isoformat(timespec='seconds')} | herstel {naam} | "
        f"integriteit {integriteit} | {berichten} berichten | "
        f"{'ok' if goed else 'MISLUKT'}"
    )
    print(f"Teruggehaald: {naam}")
    print(f"  wachtwoord : {wachtwoord}")
    print(f"  integriteit: {integriteit}")
    print(f"  berichten  : {berichten}")
    for regel in kop:
        print(f"  {regel}")
    return 0 if goed else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    groep = parser.add_mutually_exclusive_group(required=True)
    groep.add_argument("--maak", action="store_true")
    groep.add_argument("--lijst", action="store_true")
    groep.add_argument("--herstel", metavar="NAAM")
    groep.add_argument("--retentie", action="store_true",
                       help="alleen de retentie op de Mac toepassen en tonen")
    args = parser.parse_args()

    if args.maak:
        return maak()
    if args.lijst:
        return lijst()
    if args.retentie:
        print(f"bestanden op de Mac na retentie: {retentie_op_mac()}")
        return 0
    return herstel(args.herstel)


if __name__ == "__main__":
    sys.exit(main())
