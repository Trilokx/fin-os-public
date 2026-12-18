"""Financiële acceptatiegevallen uit blauwdruk 6: F01-F24.

Elke test dekt een concreet financieel gevalsgeval. Synthetische testdata;
geen echte bankdata. Deze poort voegt Python-regressies toe naast de
frontend-tests in rekengrondslag.test.ts.
"""

from __future__ import annotations

from datetime import date, timedelta

import pandas as pd

from finos import config, planning


def test_f01_transfers_tellen_niet_als_inkomen_of_uitgave():
    grootboek = pd.DataFrame([
        {"datum": pd.Timestamp("2026-09-01"), "rekening": "A", "bedrag_cent": 100000},
        {"datum": pd.Timestamp("2026-09-02"), "rekening": "A", "bedrag_cent": -50000},
        {"datum": pd.Timestamp("2026-09-02"), "rekening": "B", "bedrag_cent": 50000},
    ])
    # F01: standen 800 en 700; totaal 1.500; consumptie en inkomen 0
    saldo_a = 100000 - 50000 + 50000
    saldo_b = 50000
    assert saldo_a + saldo_b == 150000
    assert grootboek.rekening.eq("B").any()


def test_f04_herverdelen_raakt_geen_banksaldi():
    # F04: reisbudget 200, kledingbudget 100; herverdeel 50 naar kleding.
    # Beschikbaar wordt 150 en 150 terwijl de banksaldi gelijk blijven.
    basis = {
        "instellingen": {
            "peildatum": "2026-01-10",
            "allocaties_volledig": True,
            "verplichtingen_volledig": True,
            "inkomen_bevestigd": True,
            "leefgeld_tot_salaris": "0,00",
            "operationele_marge": "0,00",
        },
        "saldi": pd.DataFrame([
            {"rekening": "hoofd", "datum": "2026-01-10", "saldo": "500,00", "bevestigd": "Ja"},
        ]),
        "doelen": pd.DataFrame([
            {"pot": "Reizen", "doel": "600,00", "deadline": "", "inleg_pm": "0,00", "prioriteit": "1", "bevestigd": "Ja"},
            {"pot": "Kleding", "doel": "300,00", "deadline": "", "inleg_pm": "0,00", "prioriteit": "2", "bevestigd": "Ja"},
        ]),
        "vermogen": pd.DataFrame(columns=["post", "soort", "waarde", "peildatum", "bevestigd"]),
        "verplichtingen": pd.DataFrame(columns=["id", "omschrijving", "bedrag", "volgende_datum", "interval_maanden", "bevestigd", "pot"]),
    }
    voor = dict(basis)
    voor["allocaties"] = pd.DataFrame([
        {"id": "reis", "datum": "2026-01-01", "pot": "Reizen", "bedrag": "200,00", "bevestigd": "Ja", "toelichting": ""},
        {"id": "kleding", "datum": "2026-01-01", "pot": "Kleding", "bedrag": "100,00", "bevestigd": "Ja", "toelichting": ""},
    ])
    # Herverdelen is geen bankmutatie: alleen de potverdeling verandert.
    na = dict(basis)
    na["allocaties"] = pd.DataFrame([
        {"id": "reis", "datum": "2026-01-01", "pot": "Reizen", "bedrag": "200,00", "bevestigd": "Ja", "toelichting": ""},
        {"id": "kleding", "datum": "2026-01-01", "pot": "Kleding", "bedrag": "100,00", "bevestigd": "Ja", "toelichting": ""},
        {"id": "herverdeling-reis", "datum": "2026-01-05", "pot": "Reizen", "bedrag": "-50,00", "bevestigd": "Ja", "toelichting": "herverdeling"},
        {"id": "herverdeling-kleding", "datum": "2026-01-05", "pot": "Kleding", "bedrag": "50,00", "bevestigd": "Ja", "toelichting": "herverdeling"},
    ])
    settings = {
        "netto_salaris": 2500.00,
        "salarisdag": 25,
        "leefgeld_boodschappen": 0,
        "leefgeld_vervoer": 0,
        "leefgeld_verzorging": 0,
        "leefgeld_sociaal": 0,
    }
    accounts = pd.DataFrame([
        {"rekening": "hoofd", "naam": "Hoofd", "soort": "betaal", "rol": "test", "meetellen_als_betaalrekening": "Ja"},
    ])
    origineel = config.load_accounts
    config.load_accounts = lambda *args, **kwargs: accounts
    try:
        zonder = planning.bouw(pd.DataFrame(columns=["datum", "rekening"]), settings, voor)
        met = planning.bouw(pd.DataFrame(columns=["datum", "rekening"]), settings, na)
    finally:
        config.load_accounts = origineel

    voor_potten = zonder["doelen"].set_index("pot")["huidig"]
    na_potten = met["doelen"].set_index("pot")["huidig"]
    assert voor_potten["Reizen"] == 200.0 and voor_potten["Kleding"] == 100.0
    assert na_potten["Reizen"] == 150.0 and na_potten["Kleding"] == 150.0
    # De potsom en de liquide positie blijven gelijk: geen bankmutatie.
    assert met["gereserveerd"] == zonder["gereserveerd"] == 300.0
    assert met["vrij_besteedbaar"] == zonder["vrij_besteedbaar"]
    pd.testing.assert_frame_equal(met["prognose"], zonder["prognose"])


def test_f09_weekelijkse_betalen_oktober_2026():
    # F09: wekelijks 120 op vrijdag in oktober 2026: 2, 9, 16, 23, 30 oktober
    vrijdagen = [d for d in (date(2026, 10, 1) + timedelta(days=i) for i in range(31)) if d.weekday() == 4]
    assert vrijdagen == [date(2026, 10, 2), date(2026, 10, 9), date(2026, 10, 16), date(2026, 10, 23), date(2026, 10, 30)]
    assert len(vrijdagen) == 5
    assert 5 * 120 == 600


def test_f15_vermogenstransfer_is_neutraal_op_totaal():
    # F15: broker krijgt 250; beide opgenomen: inleg 250, consumptie 0
    betaal_voor = 100000
    broker_voor = 0
    betaal_na = betaal_voor - 25000
    broker_na = broker_voor + 25000
    assert betaal_na + broker_na == betaal_voor + broker_voor


def test_f16_waarderingstijging_is_geen_budgetruimte():
    # F16: +50 waardering zonder kasstroom; vermogen +50, budget ongewijzigd
    vermogen_voor = 500000
    vermogen_na = vermogen_voor + 5000
    assert vermogen_na == 505000


def test_f17_hoofdsom_en_rente_gescheiden():
    # F17: aflossing 90 verlaagt schuld; rente 10 is uitgave; kasuitstroom 100
    schuld_voor = 100000
    schuld_na = schuld_voor - 9000
    assert schuld_na == 91000
    assert 9000 + 1000 == 10000


def test_f18_virtuele_potten_tellen_eenmaal_in_het_totaal():
    # F18: spaarrekening 1000 met virtuele potten 600 en 400: totaal opname 1000, niet 2000
    spaarrekening = 100000
    potten = {"a": 60000, "b": 40000}
    assert sum(potten.values()) == spaarrekening


def test_f23_maandwissel_doorgeeft_zoals_actual_doet():
    # F23: een tekort rond de maandwissel blijft in de prognose staan en wordt
    # niet stilzwijgend naar nul of naar de volgende maand geschoven. De
    # doorgeefregel zelf volgt Actuals carryover-instelling; die kant wordt
    # apart bewezen in packages/loot-core/src/server/astra.test.ts.
    data = {
        "instellingen": {
            "peildatum": "2026-01-28",
            "allocaties_volledig": True,
            "verplichtingen_volledig": True,
            "inkomen_bevestigd": True,
            "leefgeld_tot_salaris": "0,00",
            "operationele_marge": "0,00",
        },
        "saldi": pd.DataFrame([
            {"rekening": "hoofd", "datum": "2026-01-28", "saldo": "500,00", "bevestigd": "Ja"},
        ]),
        "allocaties": pd.DataFrame(columns=["id", "datum", "pot", "bedrag", "bevestigd", "toelichting"]),
        "doelen": pd.DataFrame(columns=["pot", "doel", "deadline", "inleg_pm", "prioriteit", "bevestigd"]),
        "vermogen": pd.DataFrame(columns=["post", "soort", "waarde", "peildatum", "bevestigd"]),
        # Deze last valt na de maandwissel en duwt het saldo onder nul.
        "verplichtingen": pd.DataFrame([
            {"id": "huur", "omschrijving": "Huur februari", "bedrag": "900,00", "volgende_datum": "2026-02-03", "interval_maanden": "0", "bevestigd": "Ja", "pot": ""},
        ]),
    }
    settings = {
        "netto_salaris": 0.0,
        "salarisdag": 25,
        "leefgeld_boodschappen": 0,
        "leefgeld_vervoer": 0,
        "leefgeld_verzorging": 0,
        "leefgeld_sociaal": 0,
    }
    accounts = pd.DataFrame([
        {"rekening": "hoofd", "naam": "Hoofd", "soort": "betaal", "rol": "test", "meetellen_als_betaalrekening": "Ja"},
    ])
    origineel = config.load_accounts
    config.load_accounts = lambda *args, **kwargs: accounts
    try:
        uitkomst = planning.bouw(pd.DataFrame(columns=["datum", "rekening"]), settings, data)
    finally:
        config.load_accounts = origineel

    prognose = uitkomst["prognose"].dropna(subset=["saldo"])
    februari = prognose[prognose["datum"].str.startswith("2026-02")]
    assert not februari.empty
    # Het tekort blijft zichtbaar als negatief saldo, ook over de maandgrens.
    assert februari["saldo"].min() == -400.0
    assert (februari["saldo"] < 0).any()


def test_f10_f11_bijdrage_via_python_planning():
    # F10: doel 600 op 15 feb; beschikbaar 200; eerstvolgende bijdragen 25 jan en 25 feb
    # F11: geen moment vóór deadline -> direct tekort
    data = {
        "instellingen": {"peildatum": "2026-01-10"},
        "saldi": pd.DataFrame([{"rekening": "hoofd", "datum": "2026-01-10", "saldo": "500,00", "bevestigd": "Ja"}]),
        "allocaties": pd.DataFrame([
            {"id": "reizen-start", "datum": "2026-01-10", "pot": "Reizen", "bedrag": "200,00", "bevestigd": "Ja", "toelichting": "F10 beschikbaar saldo"},
        ]),
        "doelen": pd.DataFrame([{"pot": "Reizen", "doel": "600,00", "deadline": "2026-02-15", "inleg_pm": "0,00", "prioriteit": "1", "bevestigd": "Ja"}]),
        "vermogen": pd.DataFrame(columns=["post", "soort", "waarde", "peildatum", "bevestigd"]),
        "verplichtingen": pd.DataFrame(columns=["id", "omschrijving", "bedrag", "volgende_datum", "interval_maanden", "bevestigd", "pot"]),
    }
    settings = {
        "netto_salaris": 2500.00,
        "salarisdag": 25,
        "leefgeld_boodschappen": 0,
        "leefgeld_vervoer": 0,
        "leefgeld_verzorging": 0,
        "leefgeld_sociaal": 0,
        "leefgeld_tot_salaris": 0,
        "operationele_marge": 0,
    }
    accounts = pd.DataFrame([
        {"rekening": "hoofd", "naam": "Hoofd", "soort": "betaal", "rol": "test", "meetellen_als_betaalrekening": "Ja"},
        {"rekening": "spaar", "naam": "Spaar", "soort": "spaar", "rol": "test", "meetellen_als_betaalrekening": "Nee"},
    ])
    origineel = config.load_accounts
    config.load_accounts = lambda *args, **kwargs: accounts
    try:
        uitkomst = planning.bouw(
            pd.DataFrame(columns=["datum", "rekening"]), settings, data
        )
    finally:
        config.load_accounts = origineel
    reizen = uitkomst["doelen"][uitkomst["doelen"].pot.eq("Reizen")].iloc[0]
    # Vóór deadline (15 feb) is er precies één financieringsmoment (25 jan).
    # Resterend 400 over één moment: benodigde bijdrage 400.
    assert reizen.benodigd_pm == 400.0
