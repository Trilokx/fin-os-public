# -*- coding: utf-8 -*-
"""Berekeningen voor het dashboard, de potten en de salarisallocatie."""

from __future__ import annotations

import pandas as pd

from . import config


def _rond(waarde) -> float:
    return round(float(waarde), 2)


def huidige_positie(df: pd.DataFrame, settings: config.Settings) -> dict:
    """Bereken de best beschikbare actuele positie.

    De exports lopen tot en met 18-09-2026. Het salaris van 24-09-2026 zit daar
    dus nog niet in. Dat wordt apart gemeld in plaats van stil ingevuld.
    """
    from .quality import reconciliatie_betaalrekening, reconciliatie_creditcard, reconciliatie_spaar

    # bestandsvolgorde is de enige betrouwbare chronologie binnen een export.
    betaal = df[df['bron'] == 'betaal'].sort_values('datum')

    betaal_saldo = reconciliatie_betaalrekening(df).get('eindsaldo')
    spaar_saldo = reconciliatie_spaar(df).get('eindsaldo')
    creditcard_openstaand = reconciliatie_creditcard(df).get('openstaand_geschat')
    noodbuffer = settings.get("noodbuffer_minimum")
    liquide = betaal_saldo + spaar_saldo if betaal_saldo is not None and spaar_saldo is not None else None

    return {
        "peildatum": str(betaal.iloc[-1]["datum"].date()) if len(betaal) else "",
        "betaalrekening": betaal_saldo,
        "spaargeld": spaar_saldo,
        "liquide_totaal": liquide,
        "creditcard_openstaand": creditcard_openstaand,
        "noodbuffer_beschermd": min(noodbuffer, max(0, spaar_saldo or 0)),
        "vrij_besteedbaar": None,
    }


def salaris_allocatie(settings: config.Settings) -> pd.DataFrame:
    """Bouw het salarisverdeelplan en markeer wat nog te verdelen is."""
    vaste_lasten = vaste_lasten_pm()
    leefgeld = leefgeld_pm(settings)
    ruimte = settings.get("netto_salaris") - vaste_lasten - leefgeld

    rijen = [
        ("1", "Vaste lasten", "Betaalrekening 1", vaste_lasten, "Laat staan voor incasso's en afschrijvingen."),
        ("2", "Boodschappen", "Betaalrekening 1", settings.get("leefgeld_boodschappen"), "Dagelijkse boodschappen."),
        ("3", "Vervoer", "Betaalrekening 1", settings.get("leefgeld_vervoer"), "Brandstof, OV en parkeren."),
        ("4", "Verzorging", "Betaalrekening 1", settings.get("leefgeld_verzorging"), "Kapper en verzorging."),
        ("5", "Sociaal", "Betaalrekening 1", settings.get("leefgeld_sociaal"), "Uit eten en uitgaan."),
        ("6", "Nog te verdelen", "Potjes", ruimte, "Verdelen volgens de potprioriteit."),
    ]
    return pd.DataFrame(rijen, columns=["prioriteit", "bestemming", "waarheen", "bedrag", "regel"])


def vaste_lasten_pm() -> float:
    """Som van alle maandelijkse verplichtingen uit de configuratie."""
    vast = config.load_fixed_costs()
    return round(float(vast["bedrag_pm"].sum()), 2)


def vaste_lasten_overzicht() -> pd.DataFrame:
    """De vaste lasten als tabel, gesorteerd op aflopend bedrag."""
    vast = config.load_fixed_costs()
    return vast.sort_values("bedrag_pm", ascending=False).reset_index(drop=True)


def leefgeld_pm(settings: config.Settings) -> float:
    return round(
        settings.get("leefgeld_boodschappen")
        + settings.get("leefgeld_vervoer")
        + settings.get("leefgeld_verzorging")
        + settings.get("leefgeld_sociaal"),
        2,
    )


def structurele_ruimte(settings: config.Settings) -> float:
    """Wat er per maand overblijft nadat vaste lasten en leefgeld zijn gedekt."""
    return round(settings.get("netto_salaris") - vaste_lasten_pm() - leefgeld_pm(settings), 2)


def pot_overzicht(potten: pd.DataFrame, positie: dict) -> pd.DataFrame:
    """Koppel de fysieke potstand aan de virtuele potverdeling."""
    df = potten.copy()
    df["huidig_saldo"] = 0.0
    if not df.empty:
        df.loc[df["pot"].eq("Noodbuffer"), "huidig_saldo"] = positie["noodbuffer_beschermd"]
        # Overig spaargeld blijft onverdeeld totdat een allocatie is bevestigd.
    doelen = pd.to_numeric(df.get("doel", pd.Series(dtype=str)), errors="coerce").fillna(0.0)
    df["nog_nodig"] = (doelen - df["huidig_saldo"]).clip(lower=0).round(2)
    doelen_veilig = doelen.where(doelen > 0)
    df["percentage"] = (df["huidig_saldo"] / doelen_veilig).clip(upper=1).fillna(0.0).round(3)
    return df
