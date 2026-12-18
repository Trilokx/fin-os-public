# -*- coding: utf-8 -*-
"""Reconciliatie en datakwaliteit.

Het werkboek moet zelf kunnen zeggen wanneer de data onbetrouwbaar is. Deze
module rekent de controles door die in het tabblad Controle terechtkomen.
"""

from __future__ import annotations

import pandas as pd

from . import config


def _som(df: pd.DataFrame, masker: pd.Series, kolom: str = "bedrag") -> float:
    if kolom == 'bedrag':
        return int(df.loc[masker, 'bedrag_cent'].sum()) / 100
    return round(float(df.loc[masker, kolom].sum()), 2)


def reconciliatie_betaalrekening(df: pd.DataFrame) -> dict[str, float | int | str]:
    """Controleer de betaalrekening op breuken in 'Saldo na mutatie'."""
    b = df[df["bron"] == "betaal"].copy()
    if b.empty:
        return {"rijen": 0}

    b = chronologisch(b)
    start = eind = breuken = 0
    for _, rekening in b.groupby('rekening'):
        opening = int(rekening.iloc[0]['saldo_cent']) - int(rekening.iloc[0]['signed_cent'])
        start += opening
        eind += int(rekening.iloc[-1]['saldo_cent'])
        verschil = opening + rekening['signed_cent'].cumsum() - rekening['saldo_cent']
        breuken += int(verschil.ne(0).sum())

    return {
        "rijen": int(len(b)),
        "openingssaldo": start / 100,
        "eindsaldo": eind / 100,
        "som_mutaties": int(b['signed_cent'].sum()) / 100,
        "breuken": breuken,
        "eerste_datum": str(b["datum"].iloc[0].date()),
        "laatste_datum": str(b["datum"].iloc[-1].date()),
    }


def chronologisch(df):
    return df.sort_values(['datum', 'dagvolgorde'], ascending=[True, False], kind='stable').reset_index(drop=True)


def _bevestigde_creditcard_saldo() -> tuple[float | None, str]:
    observaties = config.load_balances()
    rekeningen = config.load_accounts()
    kaarten = set(rekeningen.loc[rekeningen["soort"].eq("creditcard"), "rekening"].astype(str))
    rijen = observaties[
        observaties["rekening"].astype(str).isin(kaarten)
        & observaties["bevestigd"].eq("Ja")
        & observaties["saldo"].astype(str).str.strip().ne("")
    ].copy()
    if rijen.empty:
        return None, ""
    rijen["_datum"] = pd.to_datetime(rijen["datum"], errors="coerce")
    rijen = rijen.dropna(subset=["_datum"]).sort_values("_datum")
    laatste = rijen.iloc[-1]
    return config._to_float(str(laatste["saldo"])), str(laatste["datum"])


def reconciliatie_creditcard(df: pd.DataFrame) -> dict[str, float | int | str]:
    """Controleer of de kaartuitgaven en de aflossingen kloppen."""
    c = df[df["bron"] == "creditcard"].copy()
    if c.empty:
        return {"rijen": 0}

    aflossing = c["subcategorie"].eq("Aflossing")
    aankoop = ~aflossing
    laatste_aflossing = c.loc[aflossing & c["richting"].eq("Bij"), "datum"].max()

    # De CSV-export heeft geen saldokolom. Een bevestigd saldo uit config
    # is daarom de enige bruikbare grondslag voor de openstaande schuld.
    saldo, saldo_datum = _bevestigde_creditcard_saldo()
    openstaand = None if saldo is None else max(0.0, -saldo)

    return {
        "rijen": int(len(c)),
        "aankopen": _som(c, aankoop & c["richting"].eq("Af")),
        "ontvangsten": _som(c, aankoop & c["richting"].eq("Bij")),
        "aflossingen_bij": _som(c, aflossing & c["richting"].eq("Bij")),
        "aflossingen_af": _som(c, aflossing & c["richting"].eq("Af")),
        "laatste_aflossing": str(laatste_aflossing.date()) if pd.notna(laatste_aflossing) else "",
        "openstaand_geschat": openstaand,
        "saldo_datum": saldo_datum,
        "bevestigd_saldo": saldo,
        "netto_schuldmutatie": -int(c['signed_cent'].sum()) / 100,
    }


def reconciliatie_spaar(df: pd.DataFrame) -> dict[str, float | int | str]:
    """Eindsaldo per spaarrekening op basis van de laatste mutatie."""
    s = df[df["bron"] == "spaar"].copy()
    if s.empty:
        return {"rijen": 0}
    s = chronologisch(s)
    laatste = s.groupby("rekening", sort=False)["saldo_na"].apply(lambda reeks: reeks.iloc[-1])
    controle = reconciliatie_betaalrekening(s.assign(bron='betaal'))
    return {
        "rijen": int(len(s)),
        "laatste_datum": str(s["datum"].max().date()),
        "eindsaldo": round(float(laatste.sum()), 2),
        "per_rekening": "; ".join(f"{k}: {v:.2f}" for k, v in laatste.items()),
        "breuken": controle['breuken'],
    }


def interne_stromen(df: pd.DataFrame) -> dict[str, float]:
    """Tel interne stromen apart, zodat ze nooit als uitgave of inkomen meetellen."""
    def netto(masker: pd.Series) -> float:
        bij = float(df.loc[masker & df["richting"].eq("Bij"), "bedrag"].sum())
        af = float(df.loc[masker & df["richting"].eq("Af"), "bedrag"].sum())
        return round(bij - af, 2)

    return {
        "overboekingen_spaar": netto(df["omschrijving"].str.contains("Oranje Spaarrekening", case=False, na=False)),
        "creditcardaflossing": netto(df["subcategorie"].eq("Aflossing")),
        "vermogenstransfers": netto(df["type"].eq("Spaar/beleg")),
    }


def onbekende_regels(df: pd.DataFrame) -> pd.DataFrame:
    """Regels die alsnog handmatig beoordeeld moeten worden.

    Alleen regels zonder expliciete categorieregel tellen hier. PayPal en
    particuliere overboekingen hebben bewust een regel, maar blijven wel
    inhoudelijk onbekend; die staan apart in ``aandachtspunten``.
    """
    masker = df["regel_bron"].eq("geen regel") | df["subcategorie"].eq("Onbekend")
    kolommen = ["datum", "bron", "omschrijving", "richting", "bedrag", "categorie", "subcategorie", "regel_bron"]
    return df.loc[masker, kolommen].sort_values("bedrag", ascending=False)


def aandachtspunten(df: pd.DataFrame) -> pd.DataFrame:
    """PayPal-posten met bekende regel maar nog niet vastgestelde merchant."""
    masker = df["meetellen"].eq("Ja") & df["subcategorie"].eq("PayPal")
    kolommen = ["datum", "bron", "omschrijving", "richting", "bedrag", "subcategorie"]
    return df.loc[masker, kolommen].sort_values("bedrag", ascending=False)


def bouw_controle(df: pd.DataFrame) -> pd.DataFrame:
    """Alle controles als één tabel met status en betekenis."""
    betaal = reconciliatie_betaalrekening(df)
    cc = reconciliatie_creditcard(df)
    spaar = reconciliatie_spaar(df)
    intern = interne_stromen(df)
    onbekend = onbekende_regels(df)
    aandacht = aandachtspunten(df)

    rijen = [
        ('Import', 'Bronregels', df.attrs.get('bronregels', len(df)), 'Info', 'Alle aangeboden CSV-regels.'),
        ('Import', 'Duplicaten verwijderd', df.attrs.get('duplicaten', 0), 'Info', 'Identieke regels uit overeenkomende volledige transactiedagen.'),
        ('Import', 'Unieke transacties', len(df), 'Info', 'Na ontdubbelen.'),
        ('Import', 'Bronnen aanwezig', len(set(df['bron'])), 'OK' if set(df['bron']) == {'betaal', 'spaar', 'creditcard'} else 'Actie', 'Betaalrekening, spaarrekeningen en creditcard vereist.'),
        ("Betaalrekening", "Regels gelezen", betaal.get("rijen"), "OK", "Rijen uit de betaalrekening-export."),
        ("Betaalrekening", "Openingssaldo", betaal.get("openingssaldo"), "Info", "Afgeleid uit het eerste saldo na mutatie."),
        ("Betaalrekening", "Eindsaldo", betaal.get("eindsaldo"), "Info", "Laatste bekende saldo in de export."),
        ("Betaalrekening", "Som van alle mutaties", betaal.get("som_mutaties"), "Info", "Moet aansluiten op het verschil tussen opening en eind."),
        ("Betaalrekening", "Breuken in saldoregel", betaal.get("breuken"), "OK" if betaal.get("breuken") == 0 else "Actie", "Elke breuk betekent een ontbrekende of dubbele regel."),
        ("Creditcard", "Kaartaankopen", cc.get("aankopen"), "Info", "Alle uitgaven op de creditcard."),
        ("Creditcard", "Aflossingen ontvangen", cc.get("aflossingen_bij"), "Info", "Wat er vanaf de betaalrekening is overgemaakt."),
        (
            "Creditcard",
            "Openstaand",
            cc.get("openstaand_geschat"),
            "OK" if cc.get("openstaand_geschat") is not None else "Actie",
            (
                f"Bevestigd saldo {cc.get('bevestigd_saldo'):.2f} op {cc.get('saldo_datum')}; "
                "positief saldo is kaarttegoed."
                if cc.get("openstaand_geschat") is not None
                else "Beginschuld of bevestigd saldo met peildatum ontbreekt. Geen betrouwbare vrije ruimte."
            ),
        ),
        ('Spaarrekeningen', 'Breuken in saldoregel', spaar.get('breuken'), 'OK' if spaar.get('breuken') == 0 else 'Actie', 'Controle per spaarrekening, in eurocenten.'),
        ("Spaarrekeningen", "Eindsaldo", spaar.get("eindsaldo"), "Info", "Opgeteld per spaarrekening."),
        ("Interne stromen", "Netto naar spaarrekening", intern.get("overboekingen_spaar"), "Info", "Overboekingen heen en weer; telt nooit als uitgave."),
        ("Interne stromen", "Creditcardaflossing", abs(float(intern.get("creditcardaflossing", 0.0))), "OK" if intern.get('creditcardaflossing') == 0 else "Actie", "Netto moet nul zijn; detailmatching blijft nodig."),
        ("Interne stromen", "Vermogenstransfers", intern.get("vermogenstransfers"), "Info", "Netto naar crypto of broker. Telt niet als uitgave."),
        ("Datakwaliteit", "Onbekende regels", int(len(onbekend)), "OK" if len(onbekend) == 0 else "Actie", "Regels zonder expliciete categorieregel. Deze moeten eerst worden ingedeeld."),
        ("Datakwaliteit", "Onbekend bedrag", round(float(onbekend["bedrag"].sum()), 2), "Info", "Totale waarde van de regels zonder categorieregel."),
        ("Datakwaliteit", "Aandachtspunten", int(len(aandacht)), "Review" if len(aandacht) else "OK", "Interpretatiereview: PayPal-incasso's met bekende regel maar nog niet vastgestelde merchant."),
        ("Datakwaliteit", "Bedrag aandachtspunten", round(float(aandacht.loc[aandacht["richting"].eq("Af"), "bedrag"].sum()), 2), "Info", "Uitgaven waarvan de bestemming nog niet vaststaat."),
    ]
    for bron, deel in df.groupby('bron'):
        rijen.append(('Bronperiode', bron, str(deel['datum'].max().date()), 'Info', f"Eerste transactie {deel['datum'].min().date()}; laatste transactie is geen bewijs van volledige exportdekking."))
    return pd.DataFrame(rijen, columns=["onderdeel", "controle", "waarde", "status", "betekenis"])
