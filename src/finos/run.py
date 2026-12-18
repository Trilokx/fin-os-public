# -*- coding: utf-8 -*-
"""Orkestreert de volledige maandverwerking in vaste volgorde."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

from . import config, engine, ingest, ledger, quality, workbook


def verwerk(bronnen=None, publiceren=True) -> dict:
    """Verwerk de inputbestanden tot een nieuw werkboek en auditset."""
    settings = config.load_settings()
    regels = config.load_rules()
    potten_config = config.load_pots()
    budgetten = config.load_budgets()

    if bronnen is None:
        bronnen = ingest.lees_map()

    grootboek = ledger.bouw_grootboek(bronnen, regels)
    grootboek["bedrag"] = grootboek["bedrag"].astype(float)
    grootboek["netto_uitgave"] = grootboek["netto_uitgave"].astype(float)
    for kolom in ("saldo_na", "bedrag_signed"):
        if kolom in grootboek.columns:
            grootboek[kolom] = pd.to_numeric(grootboek[kolom], errors="coerce")

    maand = ledger.maandoverzicht(grootboek)
    categorie_tabel = ledger.categorie_maand(grootboek)
    controle = quality.bouw_controle(grootboek)
    onbekend = quality.onbekende_regels(grootboek)
    aandacht = quality.aandachtspunten(grootboek)
    positie = engine.huidige_positie(grootboek, settings)
    allocatie = engine.salaris_allocatie(settings)
    potten = engine.pot_overzicht(potten_config, positie)

    result = {
        'werkboek': config.OUTPUT_DIR / 'Financieel-OS.xlsx',
        'grootboek': grootboek, 'maand': maand, 'categorie_tabel': categorie_tabel,
        'controle': controle, 'onbekend': onbekend, 'aandacht': aandacht, 'positie': positie,
    }
    if not publiceren:
        return result
    breuken = controle[controle['controle'].eq('Breuken in saldoregel')]['waarde']
    if breuken.isna().any() or breuken.gt(0).any():
        raise ValueError('Publicatie gestopt: saldoaansluiting ontbreekt of bevat breuken. Vorig werkboek blijft behouden.')

    uit = config.OUTPUT_DIR
    uit.mkdir(parents=True, exist_ok=True)
    werkboek_pad = workbook.bouw_werkboek(
        uit / "Financieel-OS.xlsx",
        grootboek,
        maand,
        categorie_tabel,
        controle,
        aandacht,
        onbekend,
        potten,
        positie,
        allocatie,
        budgetten,
        settings,
    )

    config.AUDIT_DIR.mkdir(parents=True, exist_ok=True)
    grootboek.to_csv(config.AUDIT_DIR / "grootboek.csv", sep=";", index=False, encoding="utf-8-sig")
    controle.to_csv(config.AUDIT_DIR / "controle.csv", sep=";", index=False, encoding="utf-8-sig")
    onbekend.to_csv(config.AUDIT_DIR / "onbekend.csv", sep=";", index=False, encoding="utf-8-sig")
    aandacht.to_csv(config.AUDIT_DIR / "aandachtspunten.csv", sep=";", index=False, encoding="utf-8-sig")

    return {
        "werkboek": werkboek_pad,
        "grootboek": grootboek,
        "maand": maand,
        "categorie_tabel": categorie_tabel,
        "controle": controle,
        "onbekend": onbekend,
        "aandacht": aandacht,
        "positie": positie,
    }


def main(argv: list[str] | None = None) -> int:
    from . import cli

    return cli.main(argv)
