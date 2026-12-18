# -*- coding: utf-8 -*-
"""Opbouw van het canonieke grootboek uit de genormaliseerde bronnen."""

from __future__ import annotations

import pandas as pd
from collections import Counter

from . import config


def _voeg_bron_toe(df: pd.DataFrame, bestand_naam: str) -> pd.DataFrame:
    df = df.copy()
    df["bron_bestand"] = bestand_naam
    return df


def bouw_grootboek(bronnen: list[tuple], regels: pd.DataFrame) -> pd.DataFrame:
    """Combineer alle brontabellen tot één grootboek met canonieke kolommen."""
    from .classify import classificeer

    delen = []
    dagen = {}
    for bron, df in bronnen:
        for sleutel, dag in df.groupby(['bron', 'rekening', 'datum'], sort=False):
            inhoud = Counter(dag['transactie_id']) if bron.soort == 'creditcard' else tuple(dag['transactie_id'])
            if sleutel in dagen and dagen[sleutel] != inhoud:
                raise ValueError(f"Tegenstrijdige overlap op {sleutel}: exporteer volledige transactiedagen opnieuw")
            dagen[sleutel] = inhoud
        deel = _voeg_bron_toe(df, bron.path.name)
        deel = classificeer(deel, regels)
        delen.append(deel)

    # Kolommen die in geen enkele bron gevuld zijn leveren anders ruis op.
    gevulde_kolommen = {k for deel in delen for k in deel.columns if not deel[k].isna().all()}
    delen = [deel[[k for k in deel.columns if k in gevulde_kolommen]].copy() for deel in delen]
    # Vul ontbrekende kolommen per brontabel, anders waarschuwt pandas over lege kolommen.
    for deel in delen:
        for kolom in gevulde_kolommen:
            if kolom not in deel.columns:
                deel[kolom] = ""
        # Numerieke kolommen die alleen in de betaal- of spaarexport bestaan.
        for kolom in ("saldo_na", "bedrag_signed"):
            if kolom in deel.columns:
                deel[kolom] = pd.to_numeric(deel[kolom], errors="coerce")
    grootboek = pd.concat(delen, ignore_index=True, sort=False)
    bronregels = len(grootboek)
    grootboek = grootboek.drop_duplicates('transactie_id').copy()

    grootboek["netto_uitgave"] = 0.0
    meetellen = grootboek["meetellen"].eq("Ja")
    af = meetellen & grootboek["richting"].eq("Af")
    bij = meetellen & grootboek["richting"].eq("Bij")
    grootboek.loc[af, "netto_uitgave"] = grootboek.loc[af, "bedrag"]
    grootboek.loc[bij, "netto_uitgave"] = -grootboek.loc[bij, "bedrag"]
    grootboek['netto_cent'] = (-grootboek['signed_cent']).where(meetellen, 0)

    grootboek["rekening"] = grootboek["rekening"].fillna("")
    grootboek["tegenrekening"] = grootboek["tegenrekening"].fillna("")
    grootboek["subcategorie"] = grootboek["subcategorie"].fillna("Onbekend")
    grootboek["importbatch"] = grootboek["importbatch"].fillna("")

    grootboek = grootboek.sort_values(
        ["datum", "bron", "rekening", "dagvolgorde"], ascending=[False, True, True, True], kind="stable"
    )
    grootboek = grootboek.reset_index(drop=True)
    grootboek.attrs['bronregels'] = bronregels
    grootboek.attrs['duplicaten'] = bronregels - len(grootboek)

    aanwezig = [k for k in config.LEDGER_COLUMNS if k in grootboek.columns]
    overig = [k for k in grootboek.columns if k not in aanwezig and k != "transactie_id"]
    return grootboek[["transactie_id"] + aanwezig + overig]


def maandoverzicht(grootboek: pd.DataFrame) -> pd.DataFrame:
    """Inkomen, uitgaven, sparen en resultaat per maand."""
    df = grootboek[grootboek["meetellen"].eq("Ja") | grootboek["type"].eq("Spaar/beleg")].copy()
    df["af"] = df["richting"].eq("Af")
    df["bij"] = df["richting"].eq("Bij")

    df["_inkomen"] = df["categorie"].eq("Inkomen")
    df["_uitgave"] = ~df["categorie"].eq("Inkomen") & ~df["type"].eq("Spaar/beleg")
    df["_sparen"] = df["type"].eq("Spaar/beleg")

    groepen = df.groupby("maand", sort=True)
    uit = pd.DataFrame(
        {
            "inkomen": groepen.apply(lambda g: g.loc[g["_inkomen"], "signed_cent"].sum() / 100, include_groups=False),
            "uitgaven": groepen.apply(lambda g: -g.loc[g["_uitgave"], "signed_cent"].sum() / 100, include_groups=False),
            "sparen": groepen.apply(lambda g: -g.loc[g["_sparen"], "signed_cent"].sum() / 100, include_groups=False),
        }
    ).reset_index()
    uit[["inkomen", "uitgaven", "sparen"]] = uit[["inkomen", "uitgaven", "sparen"]].round(2)
    uit["resultaat"] = (uit["inkomen"] - uit["uitgaven"] - uit["sparen"]).round(2)
    return uit


def categorie_maand(grootboek: pd.DataFrame) -> pd.DataFrame:
    """Uitgaven per categorie per maand, als draaitabel met YTD-kolom."""
    df = grootboek[
        grootboek["meetellen"].eq("Ja")
        & ~grootboek["categorie"].eq("Inkomen")
        & ~grootboek["type"].eq("Spaar/beleg")
    ]
    tabel = df.pivot_table(index="categorie", columns="maand", values="netto_cent", aggfunc="sum").fillna(0) / 100
    tabel = tabel.reindex(list(dict.fromkeys(config.CATEGORIE_ORDE + list(tabel.index))), fill_value=0.0)
    tabel.insert(0, "ytd", tabel.sum(axis=1).round(2))
    return tabel.round(2)
