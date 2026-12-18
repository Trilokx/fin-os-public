# -*- coding: utf-8 -*-
"""Bouwt een read-only financieel rapport uit config en verwerkte transacties."""

from __future__ import annotations

from pathlib import Path
from datetime import date
import math

import pandas as pd
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.properties import PageSetupProperties
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.worksheet import Worksheet
from openpyxl.worksheet.table import Table, TableStyleInfo

INKT = "1F2933"
GRIJS = "5A6672"
BLAUW = "1D4ED8"
GROEN = "047857"
ORANJE = "B45309"
ROOD = "B91C1C"
KOP = "E8EDF5"
SUB = "F4F6F9"
RAND = Side(style="thin", color="D5DBE3")
getal = "#,##0.00"


def _pagina(ws, liggend: bool = False) -> None:
    """Zorg dat elk tabblad op één breedte past bij printen of exporteren."""
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.page_setup.orientation = "landscape" if liggend else "portrait"
    ws.page_margins.left = ws.page_margins.right = 0.4
    ws.page_margins.top = ws.page_margins.bottom = 0.5


def _kop(ws, titel, ondertitel):
    ws["A1"] = titel
    ws["A1"].font = Font(size=15, bold=True, color=INKT)
    ws["A2"] = ondertitel
    ws["A2"].font = Font(size=9, italic=True, color=GRIJS)
    ws.row_dimensions[1].height = 22


def _breedtes(ws, lijst):
    """Zet de kolombreedtes één keer per tabblad, zodat tabellen elkaar niet overschrijven."""
    for i, breedte in enumerate(lijst, start=1):
        ws.column_dimensions[get_column_letter(i)].width = breedte


def _koppen(ws, rij, teksten, breedtes=None):
    for i, tekst in enumerate(teksten, start=1):
        cel = ws.cell(row=rij, column=i, value=tekst)
        cel.font = Font(bold=True, size=9, color="334155")
        cel.fill = PatternFill("solid", fgColor=KOP)
        cel.border = Border(bottom=RAND, top=RAND)
    ws.row_dimensions[rij].height = 19
    return rij + 1


def _rijen(ws, rij, rijen, bedrag_kolommen=()):
    for waarde_rij in rijen:
        for i, waarde in enumerate(waarde_rij, start=1):
            cel = ws.cell(row=rij, column=i, value=waarde)
            cel.font = Font(size=9, color=INKT)
            cel.border = Border(bottom=RAND)
            if i in bedrag_kolommen and isinstance(waarde, (int, float)):
                cel.number_format = getal
        rij += 1
    return rij


def _blok(ws, rij, tekst):
    cel = ws.cell(row=rij, column=1, value=tekst)
    cel.font = Font(size=10, bold=True, color=BLAUW)
    ws.merge_cells(start_row=rij, start_column=1, end_row=rij, end_column=max(2, len(ws.column_dimensions)))
    return rij + 1


def _bedrag_of_onbekend(waarde):
    return round(float(waarde), 2) if waarde is not None and pd.notna(waarde) else "Onbekend"


def _tabel_data(frame, kolommen):
    if frame is None or frame.empty:
        return []
    return [tuple(None if pd.isna(v) else v for v in rij) for rij in frame.reindex(columns=kolommen).itertuples(index=False, name=None)]


def _datumwaarde(waarde):
    if isinstance(waarde, pd.Timestamp):
        return waarde.date()
    return waarde


def _dashboard(ws, positie, maand, planning):
    peildatum = planning.get("peildatum") or positie.get("peildatum", "Onbekend")
    creditcard_schuld = planning.get("creditcard_schuld", positie.get("creditcard_openstaand"))
    _kop(ws, "Overzicht", f"Bankbeeld t/m {peildatum} | planning: {planning.get('status', 'Onvolledig')}")
    _breedtes(ws, [29, 20, 49, 20, 20])
    r = _blok(ws, 4, "KERNCIJFERS")
    r = _koppen(ws, r, ["Post", "Bedrag", "Grondslag"])
    r = _rijen(ws, r, [
        ("Betaalrekening", _bedrag_of_onbekend(positie.get("betaalrekening")), "Laatste geïmporteerde saldo"),
        ("Spaargeld", _bedrag_of_onbekend(positie.get("spaargeld")), "Laatste geïmporteerde saldo"),
        ("Creditcardschuld", _bedrag_of_onbekend(creditcard_schuld), "Alleen met bevestigd saldo"),
        ("Reserveringen", _bedrag_of_onbekend(planning.get("gereserveerd")), "Bevestigde potallocaties"),
        ("Vrij besteedbaar", _bedrag_of_onbekend(planning.get("vrij_besteedbaar")), "Na bekende verplichtingen en reserveringen"),
        ("Netto vermogen", _bedrag_of_onbekend(planning.get("netto_vermogen")), "Alleen bij complete balans"),
    ], bedrag_kolommen=(2,))
    r += 1
    r = _blok(ws, r, "BLOKKADES VOOR BESLUITEN")
    blokkades = planning.get("blokkades") or []
    r = _rijen(ws, r, [(tekst,) for tekst in blokkades] or [("Geen planningsblokkades geregistreerd.",)])
    r += 1
    r = _blok(ws, r, "LAATSTE GEIMPORTEERDE MAAND")
    r = _koppen(ws, r, ["Maand", "Inkomen", "Netto uitgaven", "Naar vermogen", "Resultaat"])
    laatste = maand.tail(1).reindex(columns=["maand", "inkomen", "uitgaven", "sparen", "resultaat"])
    _rijen(ws, r, _tabel_data(laatste, list(laatste.columns)), bedrag_kolommen=(2, 3, 4, 5))


def _maandplan(ws, grootboek, budgetten, categorie_tabel, planning):
    _kop(ws, "Maandplan", "Budget, werkelijk en bevestigde komende verplichtingen")
    _breedtes(ws, [30, 14, 14, 14, 16] + [12] * 7)
    from . import engine

    df = grootboek[
        grootboek["meetellen"].eq("Ja")
        & ~grootboek["categorie"].eq("Inkomen")
        & ~grootboek["type"].eq("Spaar/beleg")
    ]
    geselecteerde_maand = grootboek['maand'].max()
    df = df[df['maand'].eq(geselecteerde_maand)]
    gemiddelde = (df.groupby('categorie')['netto_cent'].sum() / 100).round(2)

    r = _blok(ws, 4, f"BUDGET EN WERKELIJK {geselecteerde_maand} - TOT LAATSTE IMPORT")
    r = _koppen(ws, r, ["Categorie", "Budget p/m", "Werkelijk", "Verschil", "Beoordeling"])
    rijen = [("Vaste lasten", engine.vaste_lasten_pm())]
    for categorie in (
        "Boodschappen",
        "Uit eten & uitgaan",
        "Vervoer",
        "Verzorging & gezondheid",
        "Tech & software",
        "Trading & beleggen",
        "Cash opname",
        "Overig/onbekend",
    ):
        rijen.append((categorie, float(budgetten.loc[budgetten["categorie"].eq(categorie), "budget_pm"].sum())))
    for categorie, bedrag in rijen:
        werkelijk = round(float(gemiddelde.get(categorie, 0.0)), 2)
        verschil = round(bedrag - werkelijk, 2)
        if bedrag == 0:
            oordeel = "Geen budget"
        else:
            oordeel = "Resterend budget" if verschil >= 0 else "Over budget"
        r = _rijen(
            ws,
            r,
            [(categorie, bedrag if bedrag else "", werkelijk, verschil if bedrag else "", oordeel)],
            bedrag_kolommen=(2, 3, 4),
        )
    r += 1
    r = _blok(ws, r, "VASTE LASTEN - MAANDELIJKS")
    r = _koppen(ws, r, ["Groep", "Omschrijving", "Bedrag p/m", "Frequentie", "Essentieel"])
    vaste_lijst = engine.vaste_lasten_overzicht()
    for x in vaste_lijst.itertuples():
        r = _rijen(ws, r, [(x.groep, x.omschrijving, float(x.bedrag_pm), x.frequentie, x.essentieel)], bedrag_kolommen=(3,))
    ws.cell(row=r, column=2, value="Totaal").font = Font(size=9, bold=True, color=INKT)
    totaal = ws.cell(row=r, column=3, value=float(vaste_lijst["bedrag_pm"].sum()))
    totaal.font = Font(size=9, bold=True, color=INKT)
    totaal.number_format = getal
    r += 2
    r = _blok(ws, r, "UITGAVEN PER CATEGORIE PER MAAND")
    maanden = [m for m in categorie_tabel.columns if m != "ytd"]
    r = _koppen(ws, r, ["Categorie"] + maanden + ["Totaal periode"])
    for categorie, waarden in categorie_tabel.iterrows():
        ws.cell(row=r, column=1, value=categorie).font = Font(size=9, bold=True, color=INKT)
        for i, waarde in enumerate(waarden[maanden + ['ytd']].tolist(), start=2):
            cel = ws.cell(row=r, column=i, value=float(waarde))
            cel.number_format = "#,##0"
            cel.font = Font(size=9, color=INKT)
        r += 1

    r += 2
    r = _blok(ws, r, "VERPLICHTINGEN TOT VOLGEND SALARIS")
    r = _koppen(ws, r, ["Omschrijving", "Datum", "Bedrag", "Soort"])
    verplichtingen = _tabel_data(planning.get("verplichtingen"), ["omschrijving", "datum", "bedrag", "soort"])
    r = _rijen(ws, r, [tuple(_datumwaarde(v) for v in rij) for rij in verplichtingen] or [("Geen bevestigde verplichtingen beschikbaar", "", "", "")], bedrag_kolommen=(3,))
    r += 1
    r = _blok(ws, r, "KASPROGNOSE TOT VOLGEND SALARIS")
    r = _koppen(ws, r, ["Datum", "Mutatie", "Verwacht saldo", "Omschrijving"])
    prognose = _tabel_data(planning.get("prognose"), ["datum", "mutatie", "saldo", "omschrijving"])
    _rijen(ws, r, [tuple(_datumwaarde(v) for v in rij) for rij in prognose] or [("Geen betrouwbare prognose beschikbaar", "", "", "")], bedrag_kolommen=(2, 3))
def _transacties(ws, grootboek):
    _kop(ws, "Transacties", "Canoniek grootboek uit betaalrekening, spaarrekening en creditcard")
    _breedtes(ws, [24, 13, 11, 14, 48, 24, 9, 14, 14, 26, 24, 16, 18, 12, 10, 14])
    r = _koppen(
        ws,
        4,
        ["Transactie-ID", "Datum", "Maand", "Bron", "Omschrijving", "Tegenrekening", "Af/Bij", "Bedrag", "Netto uitgave", "Categorie", "Subcategorie", "Type", "Pot", "Meetellen", "Intern", "CC-aflossing"],
        [24, 12, 9, 14, 46, 22, 8, 12, 13, 24, 22, 14, 14, 11, 9, 12],
    )
    for _, x in grootboek.iterrows():
        waarden = [
            x["transactie_id"],
            x["datum"].date() if pd.notna(x["datum"]) else "",
            x["maand"],
            x["bron"],
            x["omschrijving"],
            x["tegenrekening"],
            x["richting"],
            float(x["bedrag"]),
            float(x["netto_uitgave"]),
            x["categorie"],
            x["subcategorie"],
            x["type"],
            x["pot"],
            x["meetellen"],
            x["intern"],
            x["cc_aflossing"],
        ]
        for i, waarde in enumerate(waarden, start=1):
            cel = ws.cell(row=r, column=i, value=waarde)
            cel.font = Font(size=8, color=INKT)
            if i in (8, 9):
                cel.number_format = getal
            if i == 2:
                cel.number_format = 'dd-mm-yyyy'
        if x["intern"] == "Ja":
            for i in range(1, len(waarden) + 1):
                ws.cell(row=r, column=i).fill = PatternFill("solid", fgColor=SUB)
        r += 1
    ws.freeze_panes = "A5"
    ws.auto_filter.ref = f"A4:P{r - 1}"
    tabel = Table(displayName='Transacties', ref=ws.auto_filter.ref)
    tabel.tableStyleInfo = TableStyleInfo(name='TableStyleMedium2', showRowStripes=True)
    ws.add_table(tabel)
    ws.column_dimensions['A'].hidden = True


def _potjes(ws, potten, planning):
    _kop(ws, "Potten & vermogen", "Doelen, bevestigde allocaties en vermogensbalans")
    _breedtes(ws, [27, 19, 19, 18, 19, 18, 19, 25, 55])
    r = _blok(ws, 4, "SPAARDOELEN EN RESERVERINGEN")
    r = _koppen(ws, r, ["Pot", "Doel", "Huidig", "Deadline", "Nodig p/m", "Inleg p/m", "Advies", "Status"])
    doelen = _tabel_data(planning.get("doelen"), ["pot", "doel", "huidig", "deadline", "benodigd_pm", "inleg", "advies", "status"])
    if not doelen:
        doelen = [(x.pot, x.doel, x.huidig_saldo, "Onbekend", "Onbekend", "Onbekend", "Geen plan vastgesteld", "Te bevestigen") for x in potten.itertuples(index=False)]
    r = _rijen(ws, r, [tuple(_datumwaarde(v) for v in rij) for rij in doelen], bedrag_kolommen=(2, 3, 5, 6))
    r += 1
    r = _blok(ws, r, "VERMOGENSBALANS")
    r = _koppen(ws, r, ["Post", "Soort", "Waarde", "Peildatum", "Status"])
    balans = _tabel_data(planning.get("balans"), ["post", "soort", "waarde", "peildatum", "status"])
    _rijen(ws, r, [tuple(_datumwaarde(v) for v in rij) for rij in balans] or [("Geen volledige balans beschikbaar", "", "", "", "Te bevestigen")], bedrag_kolommen=(3,))


def _controle(ws, controle, review, onbekend, planning):
    _kop(ws, "Controle", "Datakwaliteit, reviewwachtrij en ontbrekende invoer")
    _breedtes(ws, [22, 44, 18, 24, 68])
    r = _blok(ws, 4, "DATACONTROLE")
    r = _koppen(ws, r, ["Onderdeel", "Controle", "Waarde", "Status", "Betekenis"])
    for x in controle.itertuples():
        r = _rijen(ws, r, [(x.onderdeel, x.controle, x.waarde, x.status, x.betekenis)])
        ws.cell(row=r - 1, column=4).font = Font(size=9, bold=True, color=ROOD if x.status == "Actie" else GRIJS)
    r += 1
    r = _blok(ws, r, f"ONBEKENDE BESTEMMING OF ONTBREKENDE REGEL - {len(onbekend)}")
    r = _koppen(ws, r, ["Datum", "Omschrijving", "Bedrag", "Categorie", "Actie"])
    for x in onbekend.iterrows():
        x = x[1]
        r = _rijen(ws, r, [(x["datum"].date(), x["omschrijving"], float(x["bedrag"]), x["categorie"], "Categorieregel toevoegen")], bedrag_kolommen=(3,))
    r += 1
    r = _blok(ws, r, f"BESTEMMING TE BEOORDELEN - {len(review)}")
    r = _koppen(ws, r, ['Datum', 'Omschrijving', 'Bedrag', 'Af/Bij', 'Subcategorie'])
    for x in review.itertuples():
        r = _rijen(ws, r, [(x.datum.date(), x.omschrijving, float(x.bedrag), x.richting, x.subcategorie)], bedrag_kolommen=(3,))
    r += 1
    r = _blok(ws, r, "NOG AAN TE VULLEN IN CONFIG")
    r = _koppen(ws, r, ["Bestand", "Veld", "Actie"])
    invoer = _tabel_data(planning.get("invoer"), ["bestand", "veld", "actie"])
    r = _rijen(ws, r, invoer or [("Geen ontbrekende invoer geregistreerd", "", "")])
    r += 1
    r = _blok(ws, r, "MAANDELIJKSE ROUTINE")
    for stap in [
        "1. Download de drie ING-exports en zet ze in de map input.",
        "2. Draai: py -m finos run",
        "3. Open dit tabblad en werk de regels zonder categorieregel af.",
        "4. Voeg voor elke nieuwe merchant een regel toe in config/categorie-regels.csv.",
        "5. Draai opnieuw: py -m finos run",
        "6. Beoordeel openstaande controles en actualiteit van elke rekening.",
        "7. Controleer ontbrekende invoer; dit werkboek is een rapport, geen invoerbestand.",
    ]:
        ws.cell(row=r, column=1, value=stap).font = Font(size=9, color=INKT)
        r += 1
def bouw_werkboek(pad, grootboek, maand, categorie_tabel, controle, review, onbekend, potten, positie, allocatie, budgetten, settings, planning=None):
    planning = planning or {}
    wb = Workbook()
    bladen = {
        "Overzicht": None,
        "Maandplan": None,
        "Potten & vermogen": None,
        "Transacties": None,
        "Controle": None,
    }
    eerste = wb.active
    eerste.title = "Overzicht"
    bladen["Overzicht"] = eerste
    for naam in list(bladen)[1:]:
        bladen[naam] = wb.create_sheet(naam)
    for naam in bladen:
        bladen[naam].sheet_view.showGridLines = False

    _pagina(bladen["Overzicht"])
    _pagina(bladen["Maandplan"], liggend=True)
    _pagina(bladen["Transacties"], liggend=True)
    _pagina(bladen["Potten & vermogen"], liggend=True)
    _pagina(bladen["Controle"], liggend=True)

    _dashboard(bladen["Overzicht"], positie, maand, planning)
    _maandplan(bladen["Maandplan"], grootboek, budgetten, categorie_tabel, planning)
    _transacties(bladen["Transacties"], grootboek)
    _potjes(bladen["Potten & vermogen"], potten, planning)
    _controle(bladen["Controle"], controle, review, onbekend, planning)

    pad.parent.mkdir(parents=True, exist_ok=True)
    for ws in wb:
        for rij in (1, 2):
            ws.merge_cells(start_row=rij, start_column=1, end_row=rij, end_column=ws.max_column)
        ws.freeze_panes = 'B5' if ws.title == 'Transacties' else 'A5'
        for row in ws:
            hoogte = 24
            for cell in row:
                cell.alignment = Alignment(vertical='top', wrap_text=True)
                if isinstance(cell.value, date):
                    cell.number_format = 'dd-mm-yyyy'
                if isinstance(cell.value, str) and cell.value.startswith('='):
                    cell.data_type = 's'
                if cell.value is not None and cell.coordinate not in ws.merged_cells and not ws.column_dimensions[cell.column_letter].hidden:
                    breedte = ws.column_dimensions[cell.column_letter].width
                    hoogte = max(hoogte, 13 * math.ceil(len(str(cell.value)) / max(1, breedte * 1.1)) + 7)
            ws.row_dimensions[row[0].row].height = hoogte
        ws.print_options.horizontalCentered = True
    tijdelijk = pad.with_suffix('.tmp.xlsx')
    wb.save(tijdelijk)
    tijdelijk.replace(pad)
    return pad

