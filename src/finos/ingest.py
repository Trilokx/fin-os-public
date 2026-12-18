# -*- coding: utf-8 -*-
"""Inlezen en normaliseren van ING-exports (betaalrekening, spaar, creditcard).

De bronbestanden worden nooit aangepast. Elke import krijgt een batch-id en
levert unieke regel-ids op, zodat een tweede import van dezelfde periode geen
dubbele regels toevoegt.
"""

from __future__ import annotations

import hashlib
import json
import re
import csv
from decimal import Decimal
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from . import config


@dataclass(frozen=True)
class SourceFile:
    """Een herkend ING-exportbestand."""

    path: Path
    soort: str  # betaal | spaar | creditcard
    batch: str


BETAAL_KOLOMMEN = {"Datum", "Naam / Omschrijving", "Rekening", "Af Bij", "Bedrag (EUR)"}
SPAAR_KOLOMMEN = {"Datum", "Omschrijving", "Rekening", "Rekening naam", "Bedrag (EUR)"}
CC_KOLOMMEN = {"Datum", "Naam / Omschrijving", "Mutatiesoort", "Af Bij", "Bedrag (EUR)", "Kaartnummer"}


def _bedrag(serie: pd.Series) -> pd.Series:
    """Zet '1.234,56' om naar 1234.56."""
    def lees(waarde):
        tekst = str(waarde).strip()
        if not re.fullmatch(r"-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}", tekst):
            raise ValueError(f"Ongeldig ING-bedrag: {tekst!r}")
        return int(Decimal(tekst.replace('.', '').replace(',', '.')) * 100) / 100
    return serie.map(lees)


def _datum(serie: pd.Series) -> pd.Series:
    """Accepteer zowel 20260918 als 2026-09-18."""
    tekst = serie.astype(str).str.strip()
    compact = tekst.str.fullmatch(r"\d{8}")
    uit = pd.to_datetime(tekst.where(~compact), errors="coerce")
    if compact.any():
        uit.loc[compact] = pd.to_datetime(tekst[compact], format="%Y%m%d", errors="coerce")
    return uit


def detecteer_soort(path: Path) -> str:
    kop = pd.read_csv(path, sep=";", encoding="utf-8-sig", nrows=0, dtype=str)
    kolommen = {k.strip() for k in kop.columns}
    if CC_KOLOMMEN <= kolommen or "Kaartnummer" in kolommen:
        return "creditcard"
    if "Rekening naam" in kolommen or "Omschrijving" in kolommen:
        return "spaar"
    if BETAAL_KOLOMMEN <= kolommen:
        return "betaal"
    raise ValueError(f"Onbekend exportformaat: {path.name} (kolommen: {sorted(kolommen)})")


def _batch_id(path: Path) -> str:
    inhoud = path.read_bytes()
    return hashlib.sha256(inhoud).hexdigest()


def lees_bestand(path: Path) -> tuple[SourceFile, pd.DataFrame]:
    """Lees één export en lever een genormaliseerde basis-tabel."""
    with path.open(encoding='utf-8-sig', newline='') as handle:
        rijen = list(csv.reader(handle, delimiter=';'))
    if not rijen or any(len(r) != len(rijen[0]) for r in rijen):
        raise ValueError(f'{path.name}: onjuist aantal CSV-kolommen')
    soort = detecteer_soort(path)
    ruw = pd.read_csv(path, sep=";", encoding="utf-8-sig", dtype=str).fillna("")
    vereist = {'Datum', 'Af Bij', 'Mutatiesoort', 'Mededelingen'}
    vereist |= {'Naam / Omschrijving', 'Kaartnummer', 'Bedrag (EUR)'} if soort == 'creditcard' else {'Rekening', 'Tegenrekening', 'Saldo na mutatie'}
    vereist |= {'Omschrijving', 'Rekening naam', 'Bedrag'} if soort == 'spaar' else {'Naam / Omschrijving', 'Bedrag (EUR)'}
    if not vereist <= set(ruw.columns):
        raise ValueError(f'{path.name}: ontbrekende kolommen {sorted(vereist - set(ruw.columns))}')

    if soort == "betaal":
        df = pd.DataFrame(
            {
                "datum": _datum(ruw["Datum"]),
                "rekening": ruw["Rekening"].str.strip(),
                "tegenrekening": ruw["Tegenrekening"].str.strip(),
                "omschrijving": ruw["Naam / Omschrijving"].str.strip(),
                "richting": ruw["Af Bij"].str.strip(),
                "bedrag": _bedrag(ruw["Bedrag (EUR)"]),
                "mutatiesoort": ruw["Mutatiesoort"].str.strip(),
                "mededelingen": ruw["Mededelingen"].str.strip(),
                "saldo_na": _bedrag(ruw["Saldo na mutatie"]),
            }
        )
    elif soort == "spaar":
        df = pd.DataFrame(
            {
                "datum": _datum(ruw["Datum"]),
                "rekening": ruw["Rekening"].str.strip(),
                "tegenrekening": ruw["Tegenrekening"].str.strip(),
                "omschrijving": ruw["Omschrijving"].str.strip(),
                "richting": ruw["Af Bij"].str.strip(),
                "bedrag": _bedrag(ruw["Bedrag"]),
                "mutatiesoort": ruw["Mutatiesoort"].str.strip(),
                "mededelingen": ruw["Mededelingen"].str.strip(),
                "saldo_na": _bedrag(ruw["Saldo na mutatie"]),
            }
        )
        df["rekening_naam"] = ruw["Rekening naam"].str.strip()
    else:
        kaartrekening = re.search(r'Creditcard_(\d+)_', path.name, re.IGNORECASE)
        if not kaartrekening:
            raise ValueError(f'{path.name}: creditcardrekening ontbreekt in bestandsnaam (Creditcard_NUMMER_PERIODE.csv)')
        df = pd.DataFrame(
            {
                "datum": _datum(ruw["Datum"]),
                "rekening": kaartrekening.group(1),
                "tegenrekening": ruw["Kaartnummer"].str.strip(),
                "omschrijving": ruw["Naam / Omschrijving"].str.strip(),
                "richting": ruw["Af Bij"].str.strip(),
                "bedrag": _bedrag(ruw["Bedrag (EUR)"]),
                "mutatiesoort": ruw["Mutatiesoort"].str.strip(),
                "mededelingen": ruw["Mededelingen"].str.strip(),
                "saldo_na": pd.NA,
            }
        )

    df["bron"] = soort
    # De betaal- en kaartexport zijn per definitie euro: de kolom heet daar
    # "Bedrag (EUR)". De spaarexport heeft een eigen Valuta-kolom. Alles wat
    # geen euro is mag niet stil als euro worden opgeteld; zonder vastgelegde
    # koers levert dat een verkeerd getal op.
    if soort == "spaar" and "Valuta" in ruw.columns:
        df["valuta"] = ruw["Valuta"].str.strip().str.upper()
    else:
        df["valuta"] = "EUR"
    vreemd = df["valuta"].ne("EUR")
    if vreemd.any():
        gevonden = ", ".join(sorted(set(df.loc[vreemd, "valuta"])))
        raise ValueError(
            f"{path.name}: {int(vreemd.sum())} regel(s) in een andere valuta dan EUR "
            f"({gevonden}). Het model telt bedragen als euro op; zonder vastgelegde "
            "koers mag dat niet stil gebeuren."
        )
    df["importbatch"] = _batch_id(path)
    ongeldig = df['datum'].isna() | ~df['richting'].isin(['Af', 'Bij']) | df['rekening'].eq('') | df['bedrag'].lt(0)
    if ongeldig.any():
        raise ValueError(f"{path.name}: ongeldige datum, richting, rekening of bedrag op CSV-regels {(df.index[ongeldig] + 2).tolist()}")
    if df.empty:
        raise ValueError(f"{path.name}: export bevat geen transacties")
    if soort != 'creditcard' and not all(g['datum'].is_monotonic_decreasing for _, g in df.groupby('rekening')):
        raise ValueError(f"{path.name}: verwachte nieuwste-eerst volgorde ontbreekt")
    df["bedrag"] = df["bedrag"].round(2)

    df["richting_code"] = df["richting"].map({"Af": "af", "Bij": "bij"}).fillna("onbekend")
    df["bedrag_signed"] = df["bedrag"].where(df["richting"] == "Bij", -df["bedrag"])
    df["maand"] = df["datum"].dt.strftime("%Y-%m")

    # De ING-export staat nieuwste-eerst. De bestandsvolgorde is de enige
    # betrouwbare chronologie voor de saldocontrole, dus die bewaren we.
    df["bestandsvolgorde"] = range(len(df))
    df['bron_rij'] = df.index + 2
    df['dagvolgorde'] = df.groupby(['rekening', 'datum'], sort=False).cumcount()
    df['bedrag_cent'] = (df['bedrag'] * 100).round().astype('int64')
    df['signed_cent'] = df['bedrag_cent'].where(df['richting'].eq('Bij'), -df['bedrag_cent'])
    df['saldo_cent'] = (pd.to_numeric(df['saldo_na'], errors='coerce') * 100).round().astype('Int64')
    velden = ['bron', 'rekening', 'datum', 'richting', 'bedrag_cent', 'saldo_cent', 'omschrijving', 'tegenrekening', 'mutatiesoort', 'mededelingen']
    def sleutel(rij):
        waarden = [None if pd.isna(rij[k]) else str(rij[k]) for k in velden]
        return hashlib.sha256(json.dumps(waarden, ensure_ascii=True).encode()).hexdigest()
    df['vingerafdruk'] = df.apply(sleutel, axis=1)
    volgnummer = df.groupby('vingerafdruk', sort=False).cumcount() + 1
    df['transactie_id'] = df['vingerafdruk'] + '-' + volgnummer.astype(str)

    return SourceFile(path=path, soort=soort, batch=_batch_id(path)), df


def lees_map(map_pad: Path | None = None) -> list[tuple[SourceFile, pd.DataFrame]]:
    """Lees alle .csv-bestanden in de inputmap."""
    pad = map_pad or config.INPUT_DIR
    if not pad.exists():
        raise FileNotFoundError(f"Inputmap ontbreekt: {pad}")
    bestanden = sorted(p for p in pad.glob("*.csv") if p.is_file())
    if not bestanden:
        raise FileNotFoundError(f"Geen CSV-bestanden gevonden in {pad}")
    return [lees_bestand(p) for p in bestanden]
