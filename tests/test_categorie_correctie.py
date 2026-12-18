"""Het vaste maandverschil van de categorie-omzetting (tools/categorie_correctie.py)."""
from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("categorie_correctie", ROOT / "tools" / "categorie_correctie.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

VOORSTEL = {
    "groepen": [
        {"naam": "Vrije tijd", "telt_als": "uitgave", "categorieen": [{"naam": "Reizen", "van": ["Vermogensopbouw/Reizen"]}]},
        {"naam": "Sparen & vermogen", "telt_als": "vermogen", "categorieen": [{"naam": "Sparen", "van": ["Vermogensopbouw/Sparen"]}]},
        {"naam": "Interne geldstromen", "telt_als": "intern", "categorieen": [{"naam": "Aflossing", "van": ["Schuld/Aflossing"]}]},
        {"naam": "Boodschappen", "telt_als": "uitgave", "categorieen": [{"naam": "Supermarkt", "van": ["Noodzakelijk/Supermarkt"]}]},
    ]
}


def data(groepen=("Vermogensopbouw", "Schuld", "Noodzakelijk")):
    g = [{"id": f"g{i}", "name": n} for i, n in enumerate(groepen)]
    gid = {x["name"]: x["id"] for x in g}
    cats = [
        {"id": "reis", "name": "Reizen", "group_id": gid.get("Vermogensopbouw", "g0"), "is_income": False},
        {"id": "spaar", "name": "Sparen", "group_id": gid.get("Vermogensopbouw", "g0"), "is_income": False},
        {"id": "aflos", "name": "Aflossing", "group_id": gid.get("Schuld", "g1"), "is_income": False},
        {"id": "super", "name": "Supermarkt", "group_id": gid.get("Noodzakelijk", "g2"), "is_income": False},
    ]
    tx = [
        {"id": "1", "account": "a", "date": "2026-08-03", "amount": -10_000, "category": "reis"},
        {"id": "2", "account": "a", "date": "2026-08-04", "amount": -5_000, "category": "spaar"},
        {"id": "3", "account": "a", "date": "2026-08-05", "amount": -2_000, "category": "aflos"},
        {"id": "4", "account": "a", "date": "2026-08-06", "amount": -700, "category": "super"},
        {"id": "5", "account": "a", "date": "2026-07-06", "amount": -700, "category": "super"},
        {"id": "6", "account": "a", "date": "2026-08-07", "amount": -9_999, "category": "reis", "transfer_id": "x"},
    ]
    return {
        "accounts": [{"id": "a", "offbudget": False}],
        "categories": cats,
        "categoryGroups": g,
        "payees": [],
        "transactions": tx,
    }


def test_verschil_per_maand_reizen_erbij_aflossing_eraf():
    # Oud: aflossing en supermarkt zijn uitgave (2.700); nieuw: reizen en supermarkt (10.700).
    assert module.correctie(data(), VOORSTEL) == {"2026-08": 8_000}


def test_weigert_een_export_die_al_omgezet_is():
    with pytest.raises(SystemExit):
        module.correctie(data(("Sparen & vermogen", "Interne geldstromen", "Boodschappen")), VOORSTEL)
