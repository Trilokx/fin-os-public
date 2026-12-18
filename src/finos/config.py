# -*- coding: utf-8 -*-
"""Configuratie, paden en het canonieke datamodel.

Alles wat de gebruiker mag aanpassen staat als puntskomma-CSV in ``config/``.
Deze module leest die bestanden in en levert getypeerde pandas-objecten.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

import pandas as pd
import math
import csv

ROOT = Path(__file__).resolve().parents[2]
# De eigen configuratie staat buiten Git in config/; zonder die bestanden (CI, een verse clone)
# wordt het voorbeeld met verzonnen gegevens gebruikt. FINOS_CONFIG_DIR kiest expliciet.
CONFIG_DIR = Path(os.environ["FINOS_CONFIG_DIR"]) if os.environ.get("FINOS_CONFIG_DIR") else (
    ROOT / "config" if (ROOT / "config" / "instellingen.csv").exists() else ROOT / "config" / "voorbeeld"
)
INPUT_DIR = ROOT / "input"
ARCHIVE_DIR = INPUT_DIR / "verwerkt"
OUTPUT_DIR = ROOT / "output"
AUDIT_DIR = ROOT / "_audit"

# Canonieke kolomvolgorde van het grootboek.
LEDGER_COLUMNS = [
    "datum",
    "maand",
    "bron",
    "rekening",
    "tegenrekening",
    "omschrijving",
    "merchant",
    "richting",
    "bedrag",
    "netto_uitgave",
    "categorie",
    "subcategorie",
    "type",
    "pot",
    "meetellen",
    "intern",
    "cc_aflossing",
    "importbatch",
    "regel_bron",
]

# Hoofdcategorieen in vaste volgorde; bepaalt de volgorde in het maandplan.
CATEGORIE_ORDE = [
    "Inkomen",
    "Vaste lasten",
    "Boodschappen",
    "Uit eten & uitgaan",
    "Vervoer",
    "Verzorging & gezondheid",
    "Wonen & huishouden",
    "Kleding",
    "Vrije tijd",
    "Tech & software",
    "Trading & beleggen",
    "Cash opname",
    "Overig/onbekend",
]

TYPE_ORDE = ["Inkomen", "Vaste lasten", "Variabel", "Spaar/beleg", "Intern"]

# De 16 hoofdcategorieen hierboven zijn het interne model van deze engine.
# Actual gebruikt zes groepen (zie actual/categorie_indeling.mjs). Deze tabel is de
# enige plek waar die twee aan elkaar geknoopt worden: apply.mjs en het werkboek
# lezen hem hier, zodat ze niet uit elkaar kunnen lopen.
#
# De scheidslijn is "raakt dit mijn vermogen of niet":
#   Noodzakelijke uitgaven  wonen, eten, vervoer, zorg, verzekering
#   Vrije besteding         fun, uit eten, kleding, software
#   Vermogensopbouw         pensioen, beleggen, crypto, spaarpotten
#   Schuld                  leningen, studieschuld, achteraf betalen, aflossing
#   Trading & risico        prop fee, trading tools, marktdata
ACTUAL_GROEP = {
    "Inkomen": "Inkomsten",
    "Vaste lasten": "Noodzakelijke uitgaven",
    "Boodschappen": "Noodzakelijke uitgaven",
    "Vervoer": "Noodzakelijke uitgaven",
    "Verzorging & gezondheid": "Noodzakelijke uitgaven",
    "Wonen & huishouden": "Noodzakelijke uitgaven",
    "Cash opname": "Noodzakelijke uitgaven",
    "Uit eten & uitgaan": "Vrije besteding",
    "Kleding": "Vrije besteding",
    "Vrije tijd": "Vrije besteding",
    "Tech & software": "Vrije besteding",
    "Spaar/beleg": "Vermogensopbouw",
    "Trading & beleggen": "Trading & risico",
    "Creditcardaflossing": "Schuld",
    "Interne overboeking": "Vermogensopbouw",
    "Overig/onbekend": "Schuld",
}

# Samenvoegen brengt dezelfde subcategorienaam in een groep. Deze zes krijgen
# daarom een eigen naam; het categorie-id in Actual blijft ongewijzigd.
ACTUAL_SUB = {
    ("Boodschappen", "Overig"): "Overig tankstation",
    ("Vervoer", "Overig"): "Overig vervoer",
    ("Wonen & huishouden", "Overig"): "Overig wonen",
    ("Vrije tijd", "Overig"): "Overig winkelen",
    ("Uit eten & uitgaan", "Uitgaan"): "Overig uitgaan",
    ("Vrije tijd", "Uitgaan"): "Bioscoop",
    # De BND-inleg heet nu naar zijn functie. Zonder deze stap zou de
    # categorie dezelfde naam dragen als de groep waarin hij staat.
    ("Vaste lasten", "Vermogensopbouw"): "Pensioen",
}

# Losse uitzonderingen op de groepsmapping hierboven: een categorie die binnen
# zijn oude groep niet op de juiste plek lag. Zonder deze tabel zou de
# indeling terugvallen naar de oude groepsnaam.
ACTUAL_SUB_GROEP = {
    ("Vaste lasten", "Lening"): "Schuld",
    ("Vaste lasten", "Studieschuld"): "Schuld",
    ("Wonen & huishouden", "Achteraf betalen"): "Schuld",
    ("Interne overboeking", "Sparen"): "Vermogensopbouw",
    # Brand New Day is pensioeninleg: een balansmutatie, geen leefkost.
    ("Vaste lasten", "Vermogensopbouw"): "Vermogensopbouw",
    ("Trading & beleggen", "Prop fee"): "Trading & risico",
    ("Trading & beleggen", "Trading tool"): "Trading & risico",
    ("Trading & beleggen", "Broker"): "Trading & risico",
    ("Trading & beleggen", "Marktdata"): "Trading & risico",
}


def actualiseer(groep: str, sub: str) -> tuple[str, str]:
    """Vertaal het interne model naar de zes categoriegroepen van Actual."""
    schoon = str(groep).strip()
    sub_schoon = str(sub).strip()
    nieuwe_groep = ACTUAL_SUB_GROEP.get(
        (schoon, sub_schoon), ACTUAL_GROEP.get(schoon, schoon))
    return nieuwe_groep, ACTUAL_SUB.get((schoon, sub_schoon), sub_schoon)


@dataclass(frozen=True)
class Settings:
    """Kerninputs uit ``config/instellingen.csv``."""

    values: dict[str, float]

    def get(self, key: str, default: float = 0.0) -> float:
        return float(self.values.get(key, default))


def _read_csv(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise FileNotFoundError(f"Configbestand ontbreekt: {path}")
    with path.open(encoding='utf-8-sig', newline='') as handle:
        rows = list(csv.reader(handle, delimiter=';'))
    if not rows or any(len(row) != len(rows[0]) for row in rows):
        raise ValueError(f'{path.name}: ongeldig aantal CSV-kolommen')
    return pd.read_csv(path, sep=";", encoding="utf-8-sig", dtype=str).fillna("")


def _to_float(waarde: str) -> float:
    tekst = str(waarde).strip()
    if not tekst:
        return 0.0
    if "," in tekst:
        tekst = tekst.replace(".", "").replace(",", ".")
    try:
        resultaat = float(tekst)
        if not math.isfinite(resultaat):
            raise ValueError('Niet-eindig bedrag')
        return resultaat
    except ValueError as fout:
        raise ValueError(f'Ongeldig configuratiebedrag: {waarde!r}') from fout


def load_settings(path: Path | None = None) -> Settings:
    df = _read_csv(path or CONFIG_DIR / "instellingen.csv")
    if df['sleutel'].duplicated().any():
        raise ValueError('Dubbele instelling')
    waarden = {str(r['sleutel']).strip(): _to_float(r['waarde']) for _, r in df.iterrows() if r['eenheid'] != 'datum'}
    vereist = {'netto_salaris', 'noodbuffer_minimum', 'leefgeld_boodschappen', 'leefgeld_vervoer', 'leefgeld_verzorging', 'leefgeld_sociaal'}
    if not vereist <= waarden.keys():
        raise ValueError(f'Ontbrekende instellingen: {sorted(vereist - waarden.keys())}')
    if not all(math.isfinite(v) for v in waarden.values()):
        raise ValueError('Instellingen moeten eindige bedragen bevatten')
    return Settings(waarden)


def load_balances(path: Path | None = None) -> pd.DataFrame:
    """Laad bevestigde en onbevestigde saldoverklaringen."""
    df = _read_csv(path or CONFIG_DIR / "saldi.csv")
    vereist = {"rekening", "datum", "saldo", "bevestigd", "bron"}
    if not vereist <= set(df.columns):
        raise ValueError(f"saldi.csv mist kolommen: {sorted(vereist - set(df.columns))}")
    if not df["bevestigd"].isin(["Ja", "Nee"]).all():
        raise ValueError("saldi.csv: bevestigd moet Ja of Nee zijn")
    return df


def load_rules(path: Path | None = None) -> pd.DataFrame:
    """Categorieregels, gesorteerd op prioriteit (laagste nummer wint)."""
    df = _read_csv(path or CONFIG_DIR / "categorie-regels.csv")
    df["prioriteit"] = pd.to_numeric(df["prioriteit"], errors="raise").astype(int)
    for kolom in ('meetellen', 'intern'):
        if not df[kolom].isin(['Ja', 'Nee']).all():
            raise ValueError(f'Ongeldige regelwaarde voor {kolom}')
    if not df['richting'].isin(['Af', 'Bij', '*']).all():
        raise ValueError('Ongeldige richting in categorieregels')
    return df.sort_values(["prioriteit", "patroon"], kind="stable").reset_index(drop=True)


def load_accounts(path: Path | None = None) -> pd.DataFrame:
    return _read_csv(path or CONFIG_DIR / "rekeningen.csv")


def load_pots(path: Path | None = None) -> pd.DataFrame:
    return _read_csv(path or CONFIG_DIR / "potten.csv")


def load_fixed_costs(path: Path | None = None) -> pd.DataFrame:
    df = _read_csv(path or CONFIG_DIR / "vaste-lasten.csv")
    for kolom in ("bedrag_pm", "maanden_per_jaar"):
        df[kolom] = df[kolom].map(_to_float)
    return df


def load_budgets(path: Path | None = None) -> pd.DataFrame:
    df = _read_csv(path or CONFIG_DIR / "budgetten.csv")
    df["budget_pm"] = df["budget_pm"].map(_to_float)
    return df


def load_salary_split(path: Path | None = None) -> pd.DataFrame:
    """Verdeling van het salaris over potten, als expliciete regel per pot."""
    df = _read_csv(path or CONFIG_DIR / "salarisverdeling.csv")
    for kolom in ("bedrag_pm", "prioriteit"):
        df[kolom] = df[kolom].map(_to_float)
    return df
