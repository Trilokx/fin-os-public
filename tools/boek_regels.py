# -*- coding: utf-8 -*-
"""Toont grootboekregels uit Actual op datum en/of bedrag, met hun relaties.

Doel: een transfer is pas bewezen als beide kanten zichtbaar zijn. Dit script
print per treffer de rij-id, rekening, bedrag, transfer_id en herkomst, zodat
een ontbrekende of hergebruikte tegenpost aanwijsbaar is.

Gebruik:
  py tools/boek_regels.py --datum 20260629
  py tools/boek_regels.py --bedrag -50194
  py tools/boek_regels.py --datum 20260629 --bedrag -50194
Wijzigt niets.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crdt_dump as cd  # noqa: E402


def val(raw: object) -> object:
    if not isinstance(raw, str) or len(raw) < 2:
        return raw
    soort, payload = raw[0], raw[2:]
    if soort == "N":
        nummer = int(payload)
        return nummer
    return payload


def ontleed(prijs: str) -> int:
    """'-501,94' of '-501.94' naar centen."""
    schoon = prijs.strip().replace(".", "").replace(",", ".")
    return round(float(schoon) * 100)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default=str(cd.DEFAULT_DB))
    parser.add_argument("--datum", default=None, help="YYYYMMDD")
    parser.add_argument("--bedrag", default=None, help="bijv. -501,94")
    parser.add_argument("--bevat", default=None, help="zoektekst in omschrijving")
    args = parser.parse_args()

    gezocht_bedrag = ontleed(args.bedrag) if args.bedrag else None
    gezocht_datum = int(args.datum) if args.datum else None

    rijen: dict[tuple[str, str], dict] = {}
    for ts, msg in cd.load_messages(Path(args.db)):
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

    # Payees staan in de CRDT onder dataset 'payees'; een transactie verwijst
    # ernaar via de kolom 'description'. Een payee met transfer_acct is een
    # overboekingspayee en hoort bij precies een tegenrekening.
    payees: dict[str, str] = {}
    for (dataset, rid), cel in rijen.items():
        if dataset != "payees":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        doel = data.get("transfer_acct")
        payees[rid] = (
            f"{data.get('name')} -> {namen.get(str(doel), '?')}" if doel
            else str(data.get("name"))
        )

    treffers = []
    for (dataset, rid), cel in rijen.items():
        if dataset != "transactions":
            continue
        data = {c: val(v) for c, (_o, v) in cel.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        datum, bedrag = data.get("date"), int(data.get("amount") or 0)
        if gezocht_datum is not None and datum != gezocht_datum:
            continue
        if gezocht_bedrag is not None and bedrag != gezocht_bedrag:
            continue
        tekst = f"{data.get('imported_payee') or ''} {data.get('notes') or ''}"
        if args.bevat and args.bevat.lower() not in tekst.lower():
            continue
        treffers.append((datum, rid, data))

    print(f"treffers: {len(treffers)}")
    ids = {rid for _d, rid, _data in treffers}
    # Een regel zonder datum komt voor bij een half afgeronde boeking; sorteren
    # op None zou anders klappen en juist die regel verbergen.
    for datum, rid, data in sorted(treffers, key=lambda r: (r[0] is None, r[0] or 0)):
        # Actual bewaart de koppeling in de CRDT-kolom 'transferred_id'; de API
        # noemt hetzelfde veld 'transfer_id'. Toon daarom beide.
        koppeling = data.get("transferred_id") or data.get("transfer_id") or "-"
        verwijst = ""
        if koppeling != "-":
            verwijst = "" if koppeling in ids else "  <-- tegenpost NIET in deze selectie"
        print(
            f"  {datum}  {str(namen.get(str(data.get('acct')), '?')):<28}"
            f"{int(data.get('amount') or 0) / 100:>10.2f}"
            f"  id={rid}"
            f"  transferred_id={koppeling}{verwijst}"
            f"  imported_id={str(data.get('imported_id') or '-')[:28]}"
            f"  payee={payees.get(str(data.get('description')), '-')[:34]}"
            f"  imported_payee={str(data.get('imported_payee') or '')[:28]}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
