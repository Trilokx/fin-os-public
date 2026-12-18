# -*- coding: utf-8 -*-
"""Legt een dagstaat vast en meldt onverklaarde afwijkingen.

Waarom: de acceptatie vraagt een proefperiode zonder onverklaarde afwijkingen.
Zonder vaste momentopname per dag is "geen afwijking" niet te bewijzen en is
een verschil achteraf niet meer te herleiden.

De staat komt uit het grootboek zelf (regels en sommen per rekening) en uit
`_audit/controle.json` (controles, bronnen, overdrachten).
Eén regel per dag; de regel van vandaag wordt overschreven, zodat een tweede
run op dezelfde dag geen ruis geeft.

Wat als afwijking geldt:
- de integriteit van het budgetbestand is niet ok;
- het aantal dode of eenzijdige overdrachten stijgt;
- het aantal berichten daalt (een administratie hoort te groeien);
- het aantal kaartregels daalt zonder dat het saldo meedaalt.

Wat geen afwijking is: nieuwe transacties. Die veranderen regels en sommen.

Gebruik: py tools/dagstaat.py
"""

from __future__ import annotations

import csv
import json
import sqlite3
import subprocess
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
BESTAND = AUDIT / "dagstaat.csv"
CONTROLE = ROOT / "_audit" / "controle.json"

VELDEN = [
    "datum", "tijd", "berichten", "integriteit",
    "kaart_regels", "kaart_som", "hoofd_regels", "hoofd_som",
    "controles_actie", "controles_review", "bronnen_zonder_koppeling",
    "overdrachten_wederkerig", "overdrachten_eenzijdig", "overdrachten_dood",
]


def budgetbestand() -> Path | None:
    gevonden = sorted(
        (ROOT / "actual" / "actual-data" / "user-files").glob("*group-*.sqlite")
    )
    return gevonden[0] if gevonden else None


def boek_stand(db: Path) -> dict[str, tuple[int, float]]:
    """Regels en som per rekening, via de bestaande CRDT-reconstructie."""
    uitkomst = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "rekening_sommen.py"), str(db)],
        capture_output=True, text=True, check=False,
    )
    # Uitvoer per regel: <naam>  <regels>  <som>  <transfers>
    stand: dict[str, tuple[int, float]] = {}
    for regel in uitkomst.stdout.splitlines():
        delen = regel.split()
        if len(delen) < 4 or delen[0] == "database:":
            continue
        try:
            aantal, som = int(delen[-3]), float(delen[-2])
        except ValueError:
            continue
        stand[" ".join(delen[:-3])] = (aantal, som)
    return stand


def lees_controle() -> dict[str, object]:
    if not CONTROLE.exists():
        return {}
    payload = json.loads(CONTROLE.read_text(encoding="utf-8"))
    samenvatting = payload.get("samenvatting", {})
    overdrachten = payload.get("overdrachten", {})
    return {
        "controles_actie": samenvatting.get("Actie", 0),
        "controles_review": samenvatting.get("Review", 0),
        "bronnen_zonder_koppeling": samenvatting.get("bronnen_zonder_koppeling", 0),
        "overdrachten_wederkerig": overdrachten.get("wederkerig", 0),
        "overdrachten_eenzijdig": overdrachten.get("eenzijdig_aantal", 0),
        "overdrachten_dood": overdrachten.get("dood_aantal", 0),
    }


def beoordeel(rij: dict[str, object], vorige: dict[str, str] | None) -> list[str]:
    afwijkingen: list[str] = []
    if rij["integriteit"] != "ok":
        afwijkingen.append(f"integriteit is {rij['integriteit']}")
    if not vorige:
        return afwijkingen

    if int(rij["berichten"]) < int(vorige["berichten"]):
        afwijkingen.append(
            f"berichten daalde van {vorige['berichten']} naar {rij['berichten']}"
        )
    for veld, omschrijving in (
        ("overdrachten_dood", "dode overdrachten"),
        ("overdrachten_eenzijdig", "eenzijdige overdrachten"),
    ):
        nieuw, oud = int(rij[veld] or 0), int(vorige[veld] or 0)
        if nieuw > oud:
            afwijkingen.append(f"{omschrijving} steeg van {oud} naar {nieuw}")
    if (
        int(rij["kaart_regels"]) < int(vorige["kaart_regels"])
        and abs(float(rij["kaart_som"])) >= abs(float(vorige["kaart_som"]))
    ):
        afwijkingen.append(
            f"kaartregels daalde ({vorige['kaart_regels']} -> {rij['kaart_regels']}) "
            "zonder daling van het saldo"
        )
    return afwijkingen


def zelftest() -> int:
    """Bewijs dat de afwijkingsdetectie echt afgaat en niet op alles."""
    basis = {
        "berichten": 1000, "integriteit": "ok",
        "kaart_regels": 651, "kaart_som": "8.49",
        "hoofd_regels": 5234, "hoofd_som": "919.85",
        "overdrachten_dood": 1, "overdrachten_eenzijdig": 106,
    }
    vorige = {k: str(v) for k, v in basis.items()}

    rustig = dict(basis, berichten=1100)
    moet_zwijgen = beoordeel(rustig, vorige)

    gevallen = {
        "berichten daalt": dict(basis, berichten=900),
        "dode overdracht erbij": dict(basis, overdrachten_dood=2),
        "eenzijdige overdracht erbij": dict(basis, overdrachten_eenzijdig=107),
        "integriteit kapot": dict(basis, integriteit="database disk image is malformed"),
        "kaartregels dalen zonder saldo": dict(
            basis, kaart_regels=650, kaart_som="500.00"),
    }

    fouten = []
    if moet_zwijgen:
        fouten.append(f"onterecht gemeld bij nieuwe transacties: {moet_zwijgen}")
    for naam, rij in gevallen.items():
        if not beoordeel(rij, vorige):
            fouten.append(f"niet gemeld: {naam}")
    if beoordeel(basis, None):
        fouten.append("eerste dagstaat hoort geen afwijking te melden")

    if fouten:
        print("ZELFTEST MISLUKT:")
        for fout in fouten:
            print(f"  {fout}")
        return 1
    print(f"zelftest geslaagd: {len(gevallen)} afwijkingen gemeld, nieuwe "
          "transacties terecht genegeerd.")
    return 0


def main() -> int:
    if "--zelftest" in sys.argv:
        return zelftest()

    db = budgetbestand()
    if db is None:
        print("Geen budgetbestand gevonden.")
        return 2

    verbinding = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True)
    try:
        integriteit = verbinding.execute("PRAGMA integrity_check").fetchone()[0]
        berichten = verbinding.execute(
            "select count(*) from messages_binary"
        ).fetchone()[0]
    finally:
        verbinding.close()

    stand = boek_stand(db)
    kaart = stand.get("Creditcard", (0, 0.0))
    hoofd = stand.get("Hoofdrekening", (0, 0.0))
    controle = lees_controle()

    nu = datetime.now()
    rij: dict[str, object] = {
        "datum": nu.strftime("%Y-%m-%d"),
        "tijd": nu.strftime("%H:%M:%S"),
        "berichten": berichten,
        "integriteit": integriteit,
        "kaart_regels": kaart[0],
        "kaart_som": f"{kaart[1]:.2f}",
        "hoofd_regels": hoofd[0],
        "hoofd_som": f"{hoofd[1]:.2f}",
        **{veld: controle.get(veld, "") for veld in VELDEN[8:]},
    }

    oude: list[dict[str, str]] = []
    if BESTAND.exists():
        with BESTAND.open(encoding="utf-8-sig", newline="") as greep:
            oude = [
                r for r in csv.DictReader(greep, delimiter=";")
                if r.get("datum") != rij["datum"]
            ]

    afwijkingen = beoordeel(rij, oude[-1] if oude else None)

    BESTAND.parent.mkdir(parents=True, exist_ok=True)
    with BESTAND.open("w", encoding="utf-8", newline="") as greep:
        schrijver = csv.DictWriter(greep, fieldnames=VELDEN, delimiter=";")
        schrijver.writeheader()
        for oud in oude + [rij]:
            schrijver.writerow(oud)

    print(
        f"dagstaat: {rij['datum']} {rij['tijd']} | berichten {rij['berichten']} "
        f"| kaart {rij['kaart_regels']} ({rij['kaart_som']}) "
        f"| hoofd {rij['hoofd_regels']} ({rij['hoofd_som']})"
    )
    if afwijkingen:
        print("AFWIJKINGEN:")
        for regel in afwijkingen:
            print(f"  - {regel}")
        return 1
    print("geen onverklaarde afwijking ten opzichte van de vorige dagstaat.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
