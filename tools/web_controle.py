# -*- coding: utf-8 -*-
"""Bouwt de data voor de controlepagina in de lokale frontend.

Waarom een apart bestand naast financieel-config.json: de controlepagina toont
andere feiten dan de doelconfiguratie. Ze komen uit de dagelijkse keten
(controle.csv, bronstatus.csv) en uit het grootboek zelf (wederkerigheid van
overdrachten). De frontend rekent niets na en verzint niets: alles wat
ontbreekt blijft expliciet leeg.

Wijzigt geen administratie. Leest alleen.

Gebruik: py tools/web_controle.py
"""

from __future__ import annotations

import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from kaart_reconciliatie import laad_boek_ruw  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
UITVOER = ROOT / "_audit" / "controle.json"

# De frontend hoeft geen duizenden regels te laden; de volledige lijsten staan
# in _audit/. Hier alleen genoeg om te zien wat er speelt.
MAX_LIJST = 40

STATUSSEN = ("Actie", "Review", "OK", "Info")


def budgetbestand() -> Path:
    bestanden = sorted(
        (ROOT / "actual" / "actual-data" / "user-files").glob("*group-*.sqlite")
    )
    if not bestanden:
        raise FileNotFoundError("geen budgetbestand gevonden")
    return bestanden[0]


def lees_csv(pad: Path) -> list[dict[str, str]]:
    if not pad.exists():
        return []
    with pad.open(encoding="utf-8-sig", newline="") as greep:
        return [rij for rij in csv.DictReader(greep, delimiter=";")]


def overdrachten() -> dict:
    """Wederkerigheid van elke overboeking in het grootboek.

    Een dode verwijzing is een half boekingspaar. Een eenzijdige koppeling laat
    het saldo ongemoeid, maar mist het label 'overboeking' aan een kant.
    """
    try:
        rijen = laad_boek_ruw(budgetbestand())
    except Exception as fout:  # noqa: BLE001 - de pagina moet ook zonder data werken
        return {"fout": str(fout), "wederkerig": None, "dood": [], "eenzijdig": []}

    per_id = {r["id"]: r for r in rijen}
    wederkerig, dood, eenzijdig = 0, [], []
    for r in rijen:
        if not r["koppeling"]:
            continue
        tegen = per_id.get(str(r["koppeling"]))
        if tegen is None:
            dood.append({
                "datum": r["datum"], "rekening": r["rekening"],
                "bedrag": round(r["bedrag"] / 100, 2),
                "wijst_naar": str(r["koppeling"])[:8],
            })
        elif str(tegen["koppeling"]) != r["id"]:
            eenzijdig.append({
                "datum": r["datum"], "rekening": r["rekening"],
                "bedrag": round(r["bedrag"] / 100, 2),
                "tegenrekening": tegen["rekening"],
                "tegenbedrag": round(tegen["bedrag"] / 100, 2),
            })
        else:
            wederkerig += 1

    return {
        "wederkerig": wederkerig,
        "dood_aantal": len(dood),
        "eenzijdig_aantal": len(eenzijdig),
        "dood": sorted(dood, key=lambda r: str(r["datum"]))[:MAX_LIJST],
        "eenzijdig": sorted(eenzijdig, key=lambda r: str(r["datum"]),
                            reverse=True)[:MAX_LIJST],
    }


def rekening_namen() -> dict[str, str]:
    """Rekeningnummer of -code naar de naam zoals die in het grootboek staat."""
    return {
        (rij.get("rekening") or "").strip(): (rij.get("naam") or "").strip()
        for rij in lees_csv(ROOT / "config" / "rekeningen.csv")
        if (rij.get("rekening") or "").strip()
    }


def _lijkt_intern(tegenpartij: str, omschrijving: str, eigen_namen: set[str]) -> bool:
    """Een post tussen eigen rekeningen hoort geen verbruikscategorie te hebben."""
    tekst = f"{tegenpartij} {omschrijving}".lower()
    if tegenpartij in eigen_namen:
        return True
    return any(
        woord in tekst
        for woord in (
            "overboeking",
            "creditcard",
            "aflossing",
            "incasso ing",
            "oranje spaarrekening",
        )
    )


def classificatie_verdeling() -> dict:
    """Splits 'zonder categorie' in interne beweging, rente/beginsaldo en echt onbekend.

    Waarom: de teller in Actual noemt elke post zonder categorie
    'ongecategoriseerd'. Daardoor lijkt het of er tientallen merchants ontbreken,
    terwijl het grootste deel een overboeking tussen eigen rekeningen is. Die
    horen per definitie geen verbruikscategorie te hebben. Alleen de laatste
    groep is echt werk.
    """
    dump = AUDIT / "actual-tx.json"
    if not dump.exists():
        return {"fout": "actual-tx.json ontbreekt"}

    data = json.loads(dump.read_text(encoding="utf-8"))
    rekeningen = {a["id"]: a for a in data["accounts"]}
    payees = {p["id"]: (p.get("name") or "") for p in data["payees"]}
    eigen_namen = {a["name"] for a in data["accounts"]}

    intern, rentesaldo, onbekend = 0, 0, {}
    for trans in data["transactions"]:
        if trans.get("tombstone") or trans.get("is_child"):
            continue
        rekening = rekeningen.get(trans["account"])
        if rekening is None or rekening.get("offbudget"):
            continue
        if trans.get("category"):
            continue

        tegenpartij = payees.get(trans.get("payee")) or trans.get("imported_payee") or ""
        omschrijving = trans.get("notes") or ""
        if tegenpartij.strip() in ("Rente", "Beginsaldo"):
            rentesaldo += 1
        elif trans.get("transfer_id") or _lijkt_intern(tegenpartij, omschrijving, eigen_namen):
            intern += 1
        else:
            sleutel = tegenpartij.strip() or "(leeg)"
            vak = onbekend.setdefault(sleutel, {"aantal": 0, "bedrag": 0.0})
            vak["aantal"] += 1
            vak["bedrag"] = round(vak["bedrag"] + trans["amount"] / 100, 2)

    return {
        "totaal_zonder_categorie": intern + rentesaldo + sum(v["aantal"] for v in onbekend.values()),
        "interne_overboeking": intern,
        "rente_beginsaldo": rentesaldo,
        "echt_onbekend_aantal": sum(v["aantal"] for v in onbekend.values()),
        "echt_onbekend_bedrag": round(sum(v["bedrag"] for v in onbekend.values()), 2),
        "echt_onbekend": [
            {"tegenpartij": naam, **vak}
            for naam, vak in sorted(onbekend.items(), key=lambda kv: kv[1]["bedrag"])
        ][:MAX_LIJST],
    }


def saldotoets() -> dict:
    """Vergelijk elk vastgesteld saldo met het grootboek.

    Waarom: een saldo in config/saldi.csv is een waarneming, geen boekhouding.
    Zonder deze toets kan een oude of verkeerde waarneming als bevestigd feit op
    de pagina staan terwijl het grootboek iets anders zegt.
    """
    rijen = lees_csv(ROOT / "config" / "saldi.csv")
    if not rijen:
        return {"toetsen": [], "afwijkingen": 0}

    namen = rekening_namen()
    try:
        boek = laad_boek_ruw(budgetbestand())
    except Exception as fout:  # noqa: BLE001 - de pagina moet ook zonder data werken
        return {"fout": str(fout), "toetsen": [], "afwijkingen": 0}

    som_per_rekening: dict[str, int] = {}
    for rij in boek:
        naam = rij["rekening"]
        if naam is None:
            continue
        som_per_rekening[naam] = som_per_rekening.get(naam, 0) + rij["bedrag"]

    toetsen = []
    afwijkingen = 0
    for rij in rijen:
        nummer = (rij.get("rekening") or "").strip()
        naam = namen.get(nummer, nummer)
        vastgesteld = _bedrag(rij.get("saldo"))
        in_boek = som_per_rekening.get(naam)
        bevestigd = (rij.get("bevestigd") or "").strip() == "Ja"
        verschil = None if vastgesteld is None or in_boek is None else (
            round(vastgesteld - in_boek / 100, 2))
        wijkt_af = verschil is not None and abs(verschil) >= 0.005
        if wijkt_af and bevestigd:
            afwijkingen += 1
        toetsen.append({
            "rekening": nummer,
            "naam": naam,
            "datum": (rij.get("datum") or "").strip(),
            "bevestigd": bevestigd,
            "vastgesteld": vastgesteld,
            "grootboek": None if in_boek is None else round(in_boek / 100, 2),
            "verschil": verschil,
            "wijkt_af": wijkt_af,
            "bron": (rij.get("bron") or "").strip(),
        })
    return {"toetsen": toetsen, "afwijkingen": afwijkingen}


def _bedrag(tekst: object) -> float | None:
    """Nederlands bedrag als '8,75' naar een float, of None."""
    schoon = str(tekst or "").strip().replace(".", "").replace(",", ".")
    if not schoon:
        return None
    try:
        return round(float(schoon), 2)
    except ValueError:
        return None


def main() -> int:
    controles = lees_csv(AUDIT / "controle.csv")
    bronnen = lees_csv(AUDIT / "bronstatus.csv")
    onbekend = lees_csv(AUDIT / "onbekend.csv")
    aandacht = lees_csv(AUDIT / "aandachtspunten.csv")
    voorstellen = lees_csv(AUDIT / "voorstel-regels.csv")

    per_status = {s: 0 for s in STATUSSEN}
    for rij in controles:
        status = (rij.get("status") or "").strip()
        if status in per_status:
            per_status[status] += 1

    bronnen_zonder_koppeling = sum(
        1 for r in bronnen if (r.get("status") or "").strip() != "ok"
    )
    bronnen_met_fout = sum(1 for r in bronnen if (r.get("fout") or "").strip())

    over = overdrachten()
    saldo = saldotoets()
    verdeling = classificatie_verdeling()

    payload = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "samenvatting": {
            **per_status,
            "aandacht_aantal": len(aandacht),
            "onbekend_aantal": len(onbekend),
            "bronnen": len(bronnen),
            "bronnen_zonder_koppeling": bronnen_zonder_koppeling,
            "bronnen_met_fout": bronnen_met_fout,
            "overdrachten_wederkerig": over.get("wederkerig"),
            "overdrachten_eenzijdig": over.get("eenzijdig_aantal"),
            "overdrachten_dood": over.get("dood_aantal"),
            "saldo_afwijkingen": saldo.get("afwijkingen", 0),
        },
        "controles": controles,
        "bronnen": bronnen,
        "overdrachten": over,
        "saldi": saldo,
        "classificatie": {
            "onbekend": onbekend[:MAX_LIJST],
            "aandachtspunten": aandacht[:MAX_LIJST],
            "voorstellen": voorstellen[:MAX_LIJST],
            "verdeling": verdeling,
        },
    }

    UITVOER.parent.mkdir(parents=True, exist_ok=True)
    UITVOER.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Controleconfiguratie geschreven: {UITVOER}")
    print(f"  controles: {len(controles)} | bronnen: {len(bronnen)} "
          f"| overdrachten eenzijdig: {over.get('eenzijdig_aantal')} "
          f"| dood: {over.get('dood_aantal')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
