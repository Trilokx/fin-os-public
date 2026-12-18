# -*- coding: utf-8 -*-
"""Zoekt secrets en persoonlijke gegevens in de bestanden die git zou committen.

Waarom: `git status` laat niet zien of een genegeerd bestand per ongeluk toch
meegaat. Deze scan kijkt naar de bestandslijst die git echt zou opnemen
(`git ls-files -c -o --exclude-standard`) en naar bekende secretvormen.

Alleen lezen. Exitcode 1 betekent: er is iets gevonden.

Gebruik: py tools/secretscan.py
"""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# Waarden die duidelijk een plaatsaanduiding zijn en geen echt geheim.
PLACEHOLDERS = (
    "", "changeme", "example", "voorbeeld", "your-key", "your_key", "xxx",
    "todo", "invullen", "zet", "<gezet>", "null", "none", "leeg",
)

WAARDE_PATRONEN = (
    ("toewijzing", re.compile(
        # De optionele prefix vangt namen als ACTUAL_SESSION_TOKEN; met een
        # losse \b voor 'session' zou dat niet matchen, want _ is een woordteken.
        r"(?i)\b([A-Za-z0-9_]*?(?:api[_-]?key|apikey|secret|client[_-]?secret"
        r"|password|passwd|session[_-]?token|access[_-]?token|refresh[_-]?token"
        r"|private[_-]?key))"
        r"\s*[:=]\s*['\"]?([A-Za-z0-9_\-./+]{16,})")),
    ("private key", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("github token", re.compile(
        r"\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})")),
    ("slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("aws sleutel", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("openai sleutel", re.compile(r"\bsk-[A-Za-z0-9]{32,}")),
)

# Een echt rekeningnummer (geldig controlegetal); verzonnen nummers als NL00DEMO... vallen af.
IBAN_PATROON = re.compile(r"\b([A-Z]{2}\d{2}[A-Z]{4}\d{10})\b")
# Het bekende voorbeeld-IBAN uit documentatie en tests.
VOORBEELD_IBANS = {"NL91ABNA0417164300"}

# De eigen configuratie (bedragen, rekeningen, namen) hoort buiten Git; alleen het voorbeeld mag erin.
PRIVE_PAD = re.compile(r"^config/(?!voorbeeld/|README\.md$)")


def geldige_iban(iban: str) -> bool:
    herschikt = iban[4:] + iban[:4]
    cijfers = "".join(str(int(teken, 36)) for teken in herschikt)
    return int(cijfers) % 97 == 1


# Bestandsnamen die op zichzelf al verdacht zijn.
NAAM_PATRONEN = re.compile(
    r"(?i)(^|/)(\.env$|\.env\.[^/]*$|[^/]*\.(pem|key|p12|pfx)$"
    r"|[^/]*credential[^/]*$|[^/]*secret[^/]*$)"
)

# Sjablonen horen leeg te zijn en zijn geen secret.
NAAM_UITZONDERING = re.compile(r"(?i)\.(example|sample|template|dist)$")

TEXT_SUFFIXEN = {
    ".py", ".mjs", ".js", ".ts", ".tsx", ".json", ".md", ".ps1", ".sh",
    ".yml", ".yaml", ".toml", ".csv", ".txt", ".env", ".cfg", ".conf", ".patch",
}

# Een codereferentie is geen secret. Zonder deze lijst matcht de scanner elke
# regel als `const x = process.env.ACTUAL_SESSION_TOKEN?.trim()`.
CODE_HINT = re.compile(
    r"(?i)(process\.env|import\.meta|os\.environ|getenv|\.trim\(|\)|\(\)|\$\{|\$env)"
)

# Een eigenschapspad (`config.actual.serverPassword`) of een camelCase-naam
# zonder cijfers (`encryptionPassword`) is code, geen geheim. Echte sleutels
# zijn willekeurig: ze bevatten cijfers, streepjes of een mengeling die geen
# identifier vormt.
PAD_PATROON = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$")
CAMEL_PATROON = re.compile(r"^[A-Za-z_]*[a-z][A-Z][A-Za-z_]*$")


def is_plaatsaanduiding(waarde: str) -> bool:
    schoon = waarde.strip().strip("'\"")
    if schoon.lower() in PLACEHOLDERS:
        return True
    if CODE_HINT.search(schoon):
        return True
    return bool(PAD_PATROON.match(schoon) or CAMEL_PATROON.match(schoon))


def bestanden() -> list[Path]:
    uitkomst = subprocess.run(
        ["git", "ls-files", "-c", "-o", "--exclude-standard"],
        cwd=ROOT, capture_output=True, text=True, check=False,
    )
    return [ROOT / regel for regel in uitkomst.stdout.splitlines() if regel.strip()]


def main() -> int:
    if "--zelftest" in sys.argv:
        return zelftest()

    kandidaten = bestanden()
    print(f"bestanden die git zou committen: {len(kandidaten)}")

    bevindingen: list[str] = []

    for pad in kandidaten:
        if not pad.is_file():
            continue
        rel = pad.relative_to(ROOT).as_posix()
        # Een bestandsnaam is alleen verdacht als het geen broncode is; een
        # script dat een token inleest heet nu eenmaal naar dat token.
        if NAAM_UITZONDERING.search(rel):
            continue
        if PRIVE_PAD.search(rel):
            bevindingen.append(f"  PRIVE     {rel} (eigen configuratie; alleen config/voorbeeld/ hoort in Git)")
            continue

        if pad.suffix.lower() not in TEXT_SUFFIXEN or pad.suffix.lower() not in {
            ".py", ".mjs", ".js", ".ts", ".tsx", ".sh", ".ps1", ".patch",
        }:
            if NAAM_PATRONEN.search(rel):
                bevindingen.append(f"  NAAM      {rel}")

        if pad.suffix.lower() not in TEXT_SUFFIXEN:
            continue
        try:
            tekst = pad.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue

        for naam, patroon in WAARDE_PATRONEN:
            for treffer in patroon.finditer(tekst):
                waarde = (
                    treffer.group(treffer.lastindex) if treffer.lastindex
                    else treffer.group(0)
                )
                if is_plaatsaanduiding(waarde):
                    continue
                regel = tekst[: treffer.start()].count("\n") + 1
                bevindingen.append(f"  {naam:<9} {rel}:{regel}")
        for treffer in IBAN_PATROON.finditer(tekst):
            iban = treffer.group(1)
            if iban not in VOORBEELD_IBANS and geldige_iban(iban):
                regel = tekst[: treffer.start()].count("\n") + 1
                bevindingen.append(f"  iban      {rel}:{regel}")

    print()
    if bevindingen:
        print("BEVINDINGEN:")
        for regel in sorted(set(bevindingen)):
            print(regel)
        print(f"\n{len(set(bevindingen))} bevinding(en). Beoordeel ze voor de commit.")
        return 1

    print("Geen secrets gevonden in de bestanden die git zou committen.")
    return 0


def treffers_in(tekst: str) -> list[str]:
    uit: list[str] = []
    for naam, patroon in WAARDE_PATRONEN:
        for treffer in patroon.finditer(tekst):
            waarde = (
                treffer.group(treffer.lastindex) if treffer.lastindex
                else treffer.group(0)
            )
            if not is_plaatsaanduiding(waarde):
                uit.append(naam)
    return uit


def zelftest() -> int:
    """Bewijs dat de scanner echte waarden vindt en code met rust laat.

    De proefwaarden worden hier opgebouwd uit stukjes. Anders zou deze scanner
    zijn eigen testbestand als lek aanmerken, en dat is precies de ruis die we
    willen vermijden.
    """
    waarde_a = "8f3a91c2" + "d4e5b6a7c8d9e0f1a2b3c4d5"
    waarde_b = "k9d8c7b6" + "a5e4f3d2c1b0a9e8f7d6c5b4"
    waarde_c = "Xq7-b3Kd" + "91LmPz42Rt8W"
    waarde_d = "ghp_" + "abcdefghijklmnopqrstuvwxyz0123456789"
    moet_vinden = [
        f"ACTUAL_SESSION_TOKEN={waarde_a}",
        f'API_KEY="{waarde_b}"',
        f'password: "{waarde_c}"',
        waarde_d,
    ]
    moet_zwijgen = [
        'password: config.actual.serverPassword,',
        'apiKey: loadMandatorySecret("API_KEY"),',
        'encryptionPassword ? { password: encryptionPassword } : undefined);',
        'const sessionToken = process.env.ACTUAL_SESSION_TOKEN?.trim();',
        'ACTUAL_SESSION_TOKEN=',
    ]

    fouten = []
    # Een geldig IBAN, hier opgebouwd zodat dit bestand zelf niets bevat dat de scan vindt.
    basis = "INGB" + "0001234567"
    controle = 98 - int("".join(str(int(t, 36)) for t in basis + "NL00")) % 97
    if not geldige_iban(f"NL{controle:02d}{basis}"):
        fouten.append("geldig IBAN niet herkend")
    if geldige_iban("NL00" + "DEMO0000000001"):
        fouten.append("verzonnen IBAN onterecht geldig")
    for tekst in moet_vinden:
        if not treffers_in(tekst):
            fouten.append(f"niet gevonden: {tekst}")
    for tekst in moet_zwijgen:
        gevonden = treffers_in(tekst)
        if gevonden:
            fouten.append(f"onterecht gemarkeerd ({gevonden}): {tekst}")

    if fouten:
        print("ZELFTEST MISLUKT:")
        for fout in fouten:
            print(f"  {fout}")
        return 1

    print(f"zelftest geslaagd: {len(moet_vinden)} gevonden, "
          f"{len(moet_zwijgen)} terecht genegeerd.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
