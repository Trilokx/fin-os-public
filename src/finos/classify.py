# -*- coding: utf-8 -*-
"""Deterministische classificatie van transacties.

Volgorde van beslissen:

1. interne overboekingen en creditcardaflossingen (hard, op patroon);
2. regels uit ``config/categorie-regels.csv`` op prioriteit;
3. onbekend -> review-wachtrij, nooit stil gokken.

Een LLM komt hier niet aan te pas. Nieuwe merchants worden eerst als regel
vastgelegd en daarna opnieuw verwerkt.
"""

from __future__ import annotations

import re

import pandas as pd


def normaliseer_merchant(omschrijving: str) -> str:
    """Maak een stabiele merchantnaam van een ruwe ING-omschrijving."""
    return re.sub(r"\s+", " ", str(omschrijving).strip())


def _pas_regels_toe(df: pd.DataFrame, regels: pd.DataFrame) -> pd.DataFrame:
    """Ken per regel de eerste match toe (laagste prioriteit wint)."""
    kolommen = ["categorie", "subcategorie", "type", "pot", "meetellen", "intern", "regel_bron"]
    for kolom in kolommen:
        df[kolom] = pd.NA

    for _, regel in regels.iterrows():
        patroon = str(regel["patroon"])
        richting = str(regel.get("richting", "*")).strip() or "*"
        try:
            masker = df["omschrijving"].str.contains(patroon, case=False, na=False, regex=True)
        except re.error as fout:
            raise ValueError(f"Ongeldig patroon '{patroon}': {fout}") from fout
        if richting != "*":
            masker &= df["richting"] == richting
        masker &= df["categorie"].isna()
        if not masker.any():
            continue
        df.loc[masker, "categorie"] = str(regel["categorie"]).strip()
        df.loc[masker, "subcategorie"] = str(regel["subcategorie"]).strip()
        df.loc[masker, "type"] = str(regel["type"]).strip()
        df.loc[masker, "pot"] = str(regel["pot"]).strip()
        df.loc[masker, "meetellen"] = str(regel["meetellen"]).strip()
        df.loc[masker, "intern"] = str(regel["intern"]).strip()
        df.loc[masker, "regel_bron"] = f"regel {int(regel['prioriteit'])}: {patroon}"
    return df


def classificeer(df: pd.DataFrame, regels: pd.DataFrame) -> pd.DataFrame:
    """Vul categorie, type, pot en meetellen in voor elke transactie."""
    df = df.copy()
    df["merchant"] = df["omschrijving"].map(normaliseer_merchant)
    df = _pas_regels_toe(df, regels)

    df["meetellen"] = df["meetellen"].fillna("Ja")
    df["intern"] = df["intern"].fillna("Nee")
    df["pot"] = df["pot"].fillna("Onbekend")
    df["type"] = df["type"].fillna("Variabel")
    df["categorie"] = df["categorie"].fillna("Overig/onbekend")
    df["subcategorie"] = df["subcategorie"].fillna("Onbekend")
    df["regel_bron"] = df["regel_bron"].fillna("geen regel")

    # Een aflossing is per definitie intern: de losse kaarttransacties dragen de uitgave.
    df["cc_aflossing"] = df["subcategorie"].eq("Aflossing").map({True: "Ja", False: "Nee"})
    return df


def review_wachtrij(df: pd.DataFrame) -> pd.DataFrame:
    """Alle regels zonder expliciete regel-match, klaar voor handmatige review."""
    masker = df["regel_bron"].eq("geen regel")
    kolommen = ["datum", "maand", "bron", "omschrijving", "richting", "bedrag", "mutatiesoort"]
    return df.loc[masker, kolommen].sort_values(["datum", "bedrag"], ascending=[False, False])
