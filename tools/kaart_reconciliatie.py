# -*- coding: utf-8 -*-
"""Legt de creditcardboekingen in Actual naast de ING-kaartexport.

De kaartexport heeft geen unieke transactie-ID, maar hij heeft wel een
saldokolom-vrij reeks met 22 nulaflossingen. Daardoor is de som sinds het
laatste nulpunt een onafhankelijke waarheid waartegen het grootboek te
controleren is. Dit script telt daarom per dag en toont alleen de dagen die
verschillen; zo blijft zichtbaar welke regels ontbreken of dubbel staan.

Gebruik: py tools/kaart_reconciliatie.py <kaart.csv> [--db PAD] [--tot YYYYMMDD]
Wijzigt niets.
"""

from __future__ import annotations

import argparse
import csv
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crdt_dump as cd  # noqa: E402


def bedrag(tekst: str) -> int:
    schoon = (tekst or "").strip().replace(".", "").replace(",", ".")
    if not schoon or schoon == "-":
        return 0
    return round(float(schoon) * 100)


def val(raw: object) -> object:
    if not isinstance(raw, str) or len(raw) < 2:
        return raw
    soort, payload = raw[0], raw[2:]
    return int(payload) if soort == "N" else payload


def boek_per_dag(db: Path, rekening: str) -> dict[int, int]:
    rijen: dict[tuple[str, str], dict] = {}
    for ts, msg in cd.load_messages(db):
        cel = rijen.setdefault((msg.get(1), msg.get(2)), {})
        kolom, waarde, stempel = msg.get(3), msg.get(4), msg.get(5)
        volgorde = (stempel if isinstance(stempel, int) else -1, ts)
        vorige = cel.get(kolom)
        if vorige is None or volgorde >= vorige[0]:
            cel[kolom] = (volgorde, waarde)

    namen: dict[str, str] = {}
    for (dataset, rid), cel in rijen.items():
        if dataset != "accounts":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        namen[rid] = str(data.get("name"))

    doel = {rid for rid, naam in namen.items() if naam == rekening}
    per_dag: dict[int, int] = defaultdict(int)
    for (dataset, _rid), cel in rijen.items():
        if dataset != "transactions":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        if str(data.get("acct")) not in doel:
            continue
        datum = data.get("date")
        if not isinstance(datum, int):
            continue
        per_dag[datum] += int(data.get("amount") or 0)
    return per_dag


def csv_per_dag(pad: Path) -> tuple[dict[int, int], dict[int, list[int]], int]:
    with pad.open(encoding="utf-8-sig", newline="") as greep:
        rijen = list(csv.DictReader(greep, delimiter=";"))
    rijen.sort(key=lambda r: r["Datum"])

    per_dag: dict[int, int] = defaultdict(int)
    aflossingen: dict[int, list[int]] = defaultdict(list)
    nulpunt = 0
    loop = 0
    for rij in rijen:
        richting = (rij.get("Af Bij") or "").strip().lower()
        cent = bedrag(rij.get("Bedrag (EUR)"))
        mutatie = -cent if richting.startswith("af") else cent
        datum = int(rij["Datum"].replace("-", ""))
        omschrijving = (rij.get("Naam / Omschrijving") or "").strip().upper()
        if richting.startswith("bij") and omschrijving in (
                "AFLOSSING", "BETALING NAAR CREDITCARD"):
            aflossingen[datum].append(mutatie)
        loop += mutatie
        if loop == 0:
            nulpunt = datum
        per_dag[datum] += mutatie
    return per_dag, aflossingen, nulpunt


def boek_kredieten(db: Path, rekening: str) -> dict[int, list[int]]:
    """Alle positieve regels op de kaartrekening: dat zijn de aflosboekingen."""
    rijen: dict[tuple[str, str], dict] = {}
    for ts, msg in cd.load_messages(db):
        cel = rijen.setdefault((msg.get(1), msg.get(2)), {})
        kolom, waarde, stempel = msg.get(3), msg.get(4), msg.get(5)
        volgorde = (stempel if isinstance(stempel, int) else -1, ts)
        vorige = cel.get(kolom)
        if vorige is None or volgorde >= vorige[0]:
            cel[kolom] = (volgorde, waarde)

    namen = {}
    for (dataset, rid), cel in rijen.items():
        if dataset != "accounts":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        namen[rid] = str(data.get("name"))
    doel = {rid for rid, naam in namen.items() if naam == rekening}

    per_dag: dict[int, list[int]] = defaultdict(list)
    for (dataset, _rid), cel in rijen.items():
        if dataset != "transactions":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        if str(data.get("acct")) not in doel:
            continue
        datum, cent = data.get("date"), int(data.get("amount") or 0)
        if isinstance(datum, int) and cent > 0:
            per_dag[datum].append(cent)
    return per_dag


def csv_regels(pad: Path) -> dict[tuple[int, int], int]:
    """Alle kaartregels als (datum, bedrag) -> aantal, met teken volgens Af/Bij."""
    with pad.open(encoding="utf-8-sig", newline="") as greep:
        rijen = list(csv.DictReader(greep, delimiter=";"))
    telling: dict[tuple[int, int], int] = defaultdict(int)
    for rij in rijen:
        richting = (rij.get("Af Bij") or "").strip().lower()
        cent = bedrag(rij.get("Bedrag (EUR)"))
        mutatie = -cent if richting.startswith("af") else cent
        telling[(int(rij["Datum"].replace("-", "")), mutatie)] += 1
    return telling


def laad_boek(db: Path) -> dict[str, dict[tuple[int, int], int]]:
    """Alle rekeningen met hun regels als (datum, bedrag) -> aantal.

    Een keer inlezen en per rekening verdelen: de CRDT-berichten zijn het
    duurste deel en twaalf losse rondes zouden twaalf keer hetzelfde lezen.
    """
    rijen: dict[tuple[str, str], dict] = {}
    for ts, msg in cd.load_messages(db):
        cel = rijen.setdefault((msg.get(1), msg.get(2)), {})
        kolom, waarde, stempel = msg.get(3), msg.get(4), msg.get(5)
        volgorde = (stempel if isinstance(stempel, int) else -1, ts)
        vorige = cel.get(kolom)
        if vorige is None or volgorde >= vorige[0]:
            cel[kolom] = (volgorde, waarde)

    namen: dict[str, str] = {}
    for (dataset, rid), cel in rijen.items():
        if dataset != "accounts":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        namen[rid] = str(data.get("name"))

    boek: dict[str, dict[tuple[int, int], int]] = defaultdict(lambda: defaultdict(int))
    for (dataset, _rid), cel in rijen.items():
        if dataset != "transactions":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        naam = namen.get(str(data.get("acct")))
        if naam is None:
            continue
        datum = data.get("date")
        if isinstance(datum, int):
            boek[naam][(datum, int(data.get("amount") or 0))] += 1
    return dict(boek)


def laad_boek_ruw(db: Path) -> list[dict]:
    """Alle boekregels met id en koppeling, voor de wederkerigheidscontrole."""
    rijen: dict[tuple[str, str], dict] = {}
    for ts, msg in cd.load_messages(db):
        cel = rijen.setdefault((msg.get(1), msg.get(2)), {})
        kolom, waarde, stempel = msg.get(3), msg.get(4), msg.get(5)
        volgorde = (stempel if isinstance(stempel, int) else -1, ts)
        vorige = cel.get(kolom)
        if vorige is None or volgorde >= vorige[0]:
            cel[kolom] = (volgorde, waarde)

    namen: dict[str, str] = {}
    for (dataset, rid), cel in rijen.items():
        if dataset != "accounts":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        namen[rid] = str(data.get("name"))

    uit = []
    for (dataset, rid), cel in rijen.items():
        if dataset != "transactions":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        uit.append({
            "id": rid,
            "rekening": namen.get(str(data.get("acct"))),
            "datum": data.get("date"),
            "bedrag": int(data.get("amount") or 0),
            "koppeling": data.get("transferred_id") or data.get("transfer_id"),
        })
    return uit


def boek_regels(db: Path, rekening: str) -> dict[tuple[int, int], int]:
    return laad_boek(db).get(rekening, {})


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", help="pad naar Creditcard_*.csv")
    parser.add_argument("--db", default=str(cd.DEFAULT_DB))
    parser.add_argument("--rekening", default="Creditcard")
    parser.add_argument("--tot", default=None, help="YYYYMMDD; standaard de laatste CSV-dag")
    args = parser.parse_args()

    csv_pad = Path(args.csv)
    db = Path(args.db)
    csv_dagen, csv_aflossingen, nulpunt = csv_per_dag(csv_pad)
    boek_dagen = boek_per_dag(db, args.rekening)

    laatste_csv = max(csv_dagen)
    tot = int(args.tot) if args.tot else laatste_csv

    csv_som = sum(v for d, v in csv_dagen.items() if nulpunt < d <= tot)
    boek_som = sum(v for d, v in boek_dagen.items() if nulpunt < d <= tot)

    print(f"kaart-CSV      : {csv_pad.name}")
    print(f"grootboek      : {db.name} / rekening '{args.rekening}'")
    print(f"nulaflossing   : {nulpunt}")
    print(f"vergelijking   : {nulpunt + 1} t/m {tot}")
    print()
    print(f"kaart-CSV som  : {csv_som / 100:>10.2f}")
    print(f"grootboek som  : {boek_som / 100:>10.2f}")
    print(f"verschil       : {(boek_som - csv_som) / 100:>10.2f}")
    print()

    alle = sorted(set(csv_dagen) | set(boek_dagen))
    afwijkend = [d for d in alle if nulpunt < d <= tot and csv_dagen.get(d, 0) != boek_dagen.get(d, 0)]
    print(f"dagen met verschil: {len(afwijkend)}")
    for datum in afwijkend:
        c = csv_dagen.get(datum, 0)
        b = boek_dagen.get(datum, 0)
        print(f"  {datum}  csv {c / 100:>9.2f}  boek {b / 100:>9.2f}  verschil {(b - c) / 100:>9.2f}")

    # Ook buiten de vergelijkingsperiode kunnen regels staan die niets met het
    # openstaande saldo te maken hebben; los melden houdt de periode zuiver.
    buiten = [d for d in alle if d <= nulpunt]
    print()
    print(f"dagen op of voor het nulpunt (buiten de vergelijking): {len(buiten)}")

    print()
    print("=== kaartaflossingen: CSV tegenover grootboek ===")
    boek_krediet = boek_kredieten(db, args.rekening)
    gemist, extra = 0, 0
    for datum in sorted(csv_aflossingen):
        csv_bedragen = sorted(csv_aflossingen[datum])
        # Zelfde bedrag binnen zeven dagen telt als dezelfde aflossing: de
        # kaart en de betaalrekening boeken niet altijd op dezelfde dag.
        boek_bedragen = sorted(
            (bedrag, boek_datum)
            for boek_datum, bedragen in boek_krediet.items()
            if abs(boek_datum - datum) <= 7
            for bedrag in bedragen
        )
        rest = list(boek_bedragen)
        for cent in csv_bedragen:
            treffer = next((i for i, (b, _d) in enumerate(rest) if b == cent), None)
            if treffer is None:
                print(f"  {datum}  ONTBREEKT in grootboek: {cent / 100:>9.2f}")
                gemist += 1
            else:
                rest.pop(treffer)
        extra += len(rest)
    print(f"  aflossingen in CSV: {sum(len(v) for v in csv_aflossingen.values())}"
          f" | ontbreekt: {gemist}")
    print(f"  overige kaartbijschrijvingen in dezelfde vensters: {extra} "
          f"(refunds/vergoedingen; de regelniveau-controle hieronder is leidend)")

    print()
    print("=== volledige historie op regelniveau (datum + bedrag) ===")
    csv_telling = dict(csv_regels(csv_pad))
    boek_telling = dict(boek_regels(db, args.rekening))
    print(f"  CSV-regels : {sum(csv_telling.values())}")
    print(f"  boekregels : {sum(boek_telling.values())}")

    # Ronde 1: exact dezelfde datum en hetzelfde bedrag.
    rest_csv = dict(csv_telling)
    rest_boek = dict(boek_telling)
    for sleutel, aantal in csv_telling.items():
        gedeeld = min(aantal, boek_telling.get(sleutel, 0))
        if gedeeld:
            rest_csv[sleutel] -= gedeeld
            rest_boek[sleutel] -= gedeeld

    # Ronde 2: hetzelfde bedrag binnen zeven dagen. Dat is geen fout maar het
    # verschil tussen de boekdatum op de kaart en op de betaalrekening; een
    # overdracht in Actual heeft maar een datum.
    verschoven = []
    for (csv_datum, cent), aantal in sorted(rest_csv.items()):
        if aantal <= 0:
            continue
        kandidaten = sorted(
            (abs(boek_datum - csv_datum), boek_datum)
            for (boek_datum, boek_cent), n in rest_boek.items()
            if boek_cent == cent and n > 0 and abs(boek_datum - csv_datum) <= 7
        )
        for _afstand, boek_datum in kandidaten:
            if aantal <= 0:
                break
            ruimte = rest_boek[(boek_datum, cent)]
            if ruimte <= 0:
                continue
            paar = min(aantal, ruimte)
            rest_csv[(csv_datum, cent)] -= paar
            rest_boek[(boek_datum, cent)] -= paar
            aantal -= paar
            verschoven.append((csv_datum, boek_datum, cent, paar))

    print(f"  datumverschoven paren (zelfde bedrag, max 7 dagen): {len(verschoven)}")
    for csv_datum, boek_datum, cent, paar in verschoven:
        print(f"    kaart {csv_datum} / boek {boek_datum}  {cent / 100:>9.2f}  x{paar}")

    over_csv = {k: n for k, n in rest_csv.items() if n > 0}
    over_boek = {k: n for k, n in rest_boek.items() if n > 0}
    print(f"  alleen in CSV (ontbreekt in grootboek): {sum(over_csv.values())}")
    for (datum, cent), aantal in sorted(over_csv.items()):
        print(f"    CSV {datum} {cent / 100:>10.2f}  x{aantal}")
    print(f"  alleen in grootboek (niet in CSV): {sum(over_boek.values())}")
    for (datum, cent), aantal in sorted(over_boek.items()):
        print(f"    BOEK {datum} {cent / 100:>10.2f}  x{aantal}")

    # Elke overdracht hoort twee kanten te hebben die naar elkaar wijzen. Een
    # dode verwijzing is een half boekingspaar en vertekent het vermogen.
    print()
    print("=== wederkerigheid van alle overdrachten in het grootboek ===")
    ruw = laad_boek_ruw(db)
    per_id = {r["id"]: r for r in ruw}
    dood, eenzijdig, ok = [], [], 0
    for r in ruw:
        if not r["koppeling"]:
            continue
        tegen = per_id.get(str(r["koppeling"]))
        if tegen is None:
            dood.append(r)
        elif str(tegen["koppeling"]) != r["id"]:
            eenzijdig.append((r, tegen))
        else:
            ok += 1
    print(f"  wederkerig: {ok}")
    print(f"  dode verwijzing (tegenpost bestaat niet): {len(dood)}")
    for r in dood:
        print(f"    {r['datum']} {str(r['rekening']):<28}{r['bedrag'] / 100:>10.2f} "
              f"wijst naar {str(r['koppeling'])[:8]}")
    print(f"  eenzijdig (tegenpost wijst niet terug): {len(eenzijdig)}")
    for r, tegen in eenzijdig:
        print(f"    {r['datum']} {str(r['rekening']):<28}{r['bedrag'] / 100:>10.2f} "
              f"-> {str(tegen['rekening'])} {tegen['bedrag'] / 100:>10.2f}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
