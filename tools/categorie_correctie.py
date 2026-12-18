# -*- coding: utf-8 -*-
"""Legt vlak vóór de categorie-omzetting (fase 5, stap 5.6) per maand vast hoeveel
de uitgaven volgens het Overzicht veranderen doordat categorieën anders gaan
tellen (Reizen wordt uitgave, aflossingen en eigen rekening worden intern).

Waarom: tools/overzicht_controle.py vergelijkt de maanduitgaven uit Actual met
het werkboek, dat zijn eigen indeling houdt. Na de omzetting wijken die bewust
af. Met dit vaste verschil per maand blijft de vergelijking zinvol: een nieuwe
afwijking is dan een echte.

Leest _audit/actual-tx.json (de export van vóór de omzetting) en
docs/ontwerp/categorieen-voorstel.json; schrijft _audit/categorie-correctie.json
(buiten Git: bevat bedragen). Weigert als de export al de nieuwe indeling heeft.

Gebruik: py tools/categorie_correctie.py
"""
from __future__ import annotations

import collections
import json
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
VOORSTEL = ROOT / "docs" / "ontwerp" / "categorieen-voorstel.json"
DOEL = AUDIT / "categorie-correctie.json"
OUDE_VERMOGENSGROEP = "Vermogensopbouw"


def correctie(data: dict, voorstel: dict) -> dict[str, int]:
    """Per maand: uitgaven met de nieuwe telling min uitgaven met de oude telling, in centen."""
    acc = {a["id"]: a for a in data["accounts"]}
    cat = {c["id"]: c for c in data["categories"]}
    groep = {g["id"]: g["name"] for g in data["categoryGroups"]}
    payee = {p["id"]: p for p in data["payees"]}
    if OUDE_VERMOGENSGROEP not in groep.values():
        raise SystemExit("De export heeft al de nieuwe indeling: maak de correctie vóór de omzetting.")
    telt_nieuw = {
        van: g["telt_als"] for g in voorstel["groepen"] for c in g["categorieen"] for van in c["van"]
    }
    oud = collections.Counter()
    nieuw = collections.Counter()
    for t in data["transactions"]:
        if (t.get("is_parent") or t.get("transfer_id") or t.get("starting_balance_flag")
                or acc[t["account"]]["offbudget"]
                or (payee.get(t.get("payee")) or {}).get("transfer_acct")):
            continue
        c = cat.get(t.get("category"))
        if not c or c["is_income"]:
            continue
        maand = t["date"][:7]
        pad = f"{groep.get(c['group_id'])}/{c['name']}"
        if groep.get(c["group_id"]) != OUDE_VERMOGENSGROEP:
            oud[maand] -= t["amount"]
        if telt_nieuw.get(pad) == "uitgave":
            nieuw[maand] -= t["amount"]
    return {m: nieuw[m] - oud[m] for m in sorted(set(oud) | set(nieuw)) if nieuw[m] != oud[m]}


def main() -> None:
    data = json.loads((AUDIT / "actual-tx.json").read_text(encoding="utf-8"))
    voorstel = json.loads(VOORSTEL.read_text(encoding="utf-8"))
    maanden = correctie(data, voorstel)
    DOEL.write_text(
        json.dumps({"gemaakt": datetime.now().isoformat(timespec="seconds"), "maanden": maanden}, indent=1) + "\n",
        encoding="utf-8",
    )
    print(f"correctie voor {len(maanden)} maanden -> {DOEL.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
