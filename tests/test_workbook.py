"""Controleer de gebruikersstructuur en de herkomst van plancijfers."""

from __future__ import annotations

import pandas as pd
from openpyxl import load_workbook

from finos import workbook


def test_vijf_tabs_en_onbekende_ruimte(tmp_path, monkeypatch):
    from finos import engine

    monkeypatch.setattr(engine, "vaste_lasten_pm", lambda: 100.0)
    monkeypatch.setattr(engine, "vaste_lasten_overzicht", lambda: pd.DataFrame([{
        "groep": "Wonen", "omschrijving": "Huur", "bedrag_pm": 100.0,
        "frequentie": "Maandelijks", "essentieel": "Ja",
    }]))
    grootboek = pd.DataFrame([{
        "transactie_id": "stabiel-1", "datum": pd.Timestamp("2026-09-18"),
        "maand": "2026-09", "bron": "betaal", "omschrijving": "Winkel",
        "tegenrekening": "", "richting": "Af", "bedrag": 12.0,
        "netto_uitgave": 12.0, "netto_cent": 1200, "categorie": "Boodschappen",
        "subcategorie": "", "type": "Uitgave", "pot": "",
        "meetellen": "Ja", "intern": "Nee", "cc_aflossing": "Nee",
    }])
    maand = pd.DataFrame([{
        "maand": "2026-09", "inkomen": 100.0, "uitgaven": 12.0,
        "sparen": 0.0, "resultaat": 88.0,
    }])
    controle = pd.DataFrame([{
        "onderdeel": "Import", "controle": "Regels", "waarde": 1,
        "status": "OK", "betekenis": "Een bronregel",
    }])
    potten = pd.DataFrame([{
        "pot": "Buffer", "doel": 500.0, "huidig_saldo": 100.0,
    }])
    planning = {
        "status": "Geblokkeerd", "peildatum": "2026-09-18",
        "creditcard_schuld": None, "vrij_besteedbaar": None,
        "blokkades": ["Creditcardsaldo ontbreekt"],
        "verplichtingen": pd.DataFrame([{
            "omschrijving": "Huur", "datum": "2026-09-28", "bedrag": 100.0,
            "soort": "Vast",
        }]),
        "prognose": pd.DataFrame(),
        "doelen": pd.DataFrame([{
            "pot": "Dubai", "doel": 2000.0, "huidig": 0.0,
            "deadline": None, "benodigd_pm": None, "inleg": None,
            "advies": "Deadline bevestigen", "status": "Onvolledig",
        }]),
        "balans": pd.DataFrame([{
            "post": "Spaarrekening", "soort": "Bezitting", "waarde": 100.0,
            "peildatum": "2026-09-18", "status": "Bevestigd",
        }]),
        "invoer": pd.DataFrame([{
            "bestand": "creditcard.csv", "veld": "saldo", "actie": "Bevestig saldo",
        }]),
    }
    pad = tmp_path / "rapport.xlsx"
    workbook.bouw_werkboek(
        pad, grootboek, maand,
        pd.DataFrame({"2026-09": [12.0], "ytd": [12.0]}, index=["Boodschappen"]),
        controle, pd.DataFrame(), pd.DataFrame(), potten,
        {"peildatum": "2026-09-18", "betaalrekening": 50.0, "spaargeld": 100.0},
        pd.DataFrame(), pd.DataFrame([{"categorie": "Boodschappen", "budget_pm": 50.0}]),
        {}, planning=planning,
    )
    wb = load_workbook(pad)
    assert wb.sheetnames == ["Overzicht", "Maandplan", "Potten & vermogen", "Transacties", "Controle"]
    overzicht = list(wb["Overzicht"].values)
    assert any(r[0] == "Vrij besteedbaar" and r[1] == "Onbekend" for r in overzicht)
    assert any(r[0] == "Creditcardschuld" and r[1] == "Onbekend" for r in overzicht)
    assert any(r[0] == "Creditcardsaldo ontbreekt" for r in overzicht)
    assert any(r[0] == "Huur" and r[2] == 100 for r in wb["Maandplan"].values)
    assert any(r[0] == "Dubai" and r[1] == 2000 for r in wb["Potten & vermogen"].values)
    assert any(r[0] == "creditcard.csv" and r[2] == "Bevestig saldo" for r in wb["Controle"].values)
    assert wb["Transacties"].column_dimensions["A"].hidden
    assert wb["Transacties"]["A5"].value == "stabiel-1"
    assert "Transacties" in wb["Transacties"].tables
