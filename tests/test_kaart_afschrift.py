"""De controle telt een creditcardaflossing zonder kaartregels als uitgave, net als de app."""
from __future__ import annotations

import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("overzicht_controle", ROOT / "tools" / "overzicht_controle.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_aflossing_telt_alleen_zonder_kaartregels_in_de_35_dagen_ervoor(monkeypatch, tmp_path):
    monkeypatch.setattr(module, "INDELING", tmp_path / "bestaat-niet.json")
    data = {
        "accounts": [
            {"id": "h", "name": "Hoofdrekening", "offbudget": False},
            {"id": "k", "name": "Creditcard", "offbudget": False},
        ],
        "transactions": [
            {"id": "c1", "account": "k", "date": "2026-09-23", "amount": -3000},
            {"id": "oud", "account": "h", "date": "2024-05-03", "amount": -40000, "imported_payee": "Betaling naar creditcard"},
            {"id": "okt", "account": "h", "date": "2026-10-03", "amount": -5000, "payee": "p-k", "transfer_id": "x1"},
            {"id": "nov", "account": "h", "date": "2026-11-03", "amount": -7000, "payee": "p-k", "transfer_id": "x2"},
            {"id": "ander", "account": "h", "date": "2026-11-04", "amount": -100, "imported_payee": "Albert Heijn"},
        ],
    }
    payee = {"p-k": {"id": "p-k", "transfer_acct": "k"}}
    assert module._kaart_afschriften(data, payee, {}) == {"oud", "nov"}
