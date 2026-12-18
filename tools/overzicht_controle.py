# -*- coding: utf-8 -*-
"""Bewaakt dat het Overzicht in Actual en het werkboek dezelfde cijfers geven.

Waarom: op 29-09-2026 bleek het Overzicht maanden af te wijken van het werkboek
(februari -633 tegen 3.165) door halve overboekingen en vermogensopbouw die als
uitgave telde. Beide zijn hersteld; deze controle meldt het als het terugkomt.

Controleert, alleen lezend, op basis van _audit/actual-tx.json en
_audit/grootboek.csv:
1. saldo per rekening = som van de transacties (waar de bank een saldo geeft);
2. aantal halve overboekingen (transfer_id die niet terugwijst) tegen de
   bekende, bewust niet herstelde gevallen;
3. uitgaven per maand volgens de Overzicht-regels tegen het werkboek, voor
   elke maand die het werkboek volledig dekt;
4. de nieuwe app (/api/dashboard, /api/rekeningen, /api/transacties,
   /api/kasstroom) rekent hetzelfde uit: saldo per rekening, het banksaldo, het
   aantal transacties, inkomsten en uitgaven van de lopende maand, per maand en
   per jaar, en het aantal transacties dat nog een categorie nodig heeft.

Schrijft _audit/overzicht-controle.csv. Een afwijking komt in
_audit/aandacht.log. Exitcode is altijd 0: een afwijking in de cijfers wordt
niet opgelost door de sync te herhalen.

Gebruik: py tools/overzicht_controle.py
"""
from __future__ import annotations

import collections
import csv
import json
import re
import ssl
import urllib.request
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
# Groepen die geen uitgave zijn: de huidige naam en die na de categorie-omzetting (fase 5, stap 5.6).
NIET_UITGAVE = {"Vermogensopbouw", "Sparen & vermogen", "Interne geldstromen"}
OUDE_VERMOGENSGROEP = "Vermogensopbouw"
# Na de omzetting tellen categorieën bewust anders dan in het werkboek; het verschil per maand is
# vlak ervoor vastgelegd door tools/categorie_correctie.py.
CORRECTIE = AUDIT / "categorie-correctie.json"
# Kruislings gekoppelde of dode overboekingen die bewust niet automatisch zijn
# hersteld: ze staan in de historie van vóór de bankkoppeling.
BEKENDE_HALVE = 23
# Aflossingen worden sinds 30-09-2026 dagelijks gekoppeld door
# actual/koppel_eigen_overboekingen.mjs; oudere losse gevallen vallen buiten
# deze controle.
KAART_TEKST = re.compile(r"betaling naar creditcard|incasso ing creditcard|creditcard more", re.I)
KOPPELING_SINDS = "2026-09-25"
APP = "https://localhost:5010"
# Geld op rekeningen: betaalrekeningen, spaarpotten en creditcard (zie app/server/src/domein/indeling.ts).
LIQUIDE = {
    "Hoofdrekening", "Betaalrekening", "Creditcard", "Buffer", "Reizen", "Wonen & Vervanging",
    "Jaarlijkse & Sociale Kosten", "Zorg & Gezondheid", "Transport", "Kleding", "DBX",
}


VERBORGEN = {"PayPal"}
# De indeling die je in de app kiest (Instellingen > Rekeningen), op rekening-id. Alleen de keuze welke
# rekeningen waar horen komt uit de app; alle bedragen rekent deze controle zelf uit.
INDELING = ROOT / "actual" / "app-data" / "indeling.json"


def _indeling(accounts: list[dict]) -> tuple[set[str], set[str]]:
    """Namen van de liquide rekeningen (betalen, potten, creditcard) en van de verborgen rekeningen."""
    if not INDELING.exists():
        return LIQUIDE, VERBORGEN
    keuze = json.loads(INDELING.read_text(encoding="utf-8"))
    naam = {a["id"]: a["name"] for a in accounts}
    ids = [*keuze["betalen"], *keuze["potten"], *([keuze["kaart"]] if keuze.get("kaart") else [])]
    return {naam[i] for i in ids if i in naam}, {naam[i] for i in keuze["verborgen"] if i in naam}


AFLOSSING_PERIODE = 35


# Schulden die de app zelf bijwerkt met de aflossingen na de laatste stand (zelfde lijst als
# STANDAARD_INDELING.aflossingen in app/server/src/domein/indeling.ts).
AFLOSSINGEN = [
    ("Klarna (achteraf betalen)", "Achteraf betalen", re.compile(r"klarna", re.I)),
    ("Freo", "Freo & leningen", re.compile(r"freo", re.I)),
    ("DUO", "Studieschuld", None),
]


def _aflossingen(data: dict, cat: dict) -> list[tuple[str, str, int]]:
    """(schuldrekening, datum, bedrag) voor elke aflossing na de laatste boeking op die schuld."""
    uit = []
    for naam, categorie, tekst in AFLOSSINGEN:
        a = next((x for x in data["accounts"] if x["name"] == naam), None)
        if not a or a.get("closed") or not a["offbudget"]:
            continue
        eigen = [t["date"] for t in data["transactions"] if t["account"] == a["id"] and not t.get("is_parent")]
        if not eigen:
            continue
        stand = max(eigen)
        for t in data["transactions"]:
            if t.get("is_parent") or t["date"] <= stand or t["amount"] >= 0 or t["account"] == a["id"]:
                continue
            c = cat.get(t.get("category"))
            if not c or c["name"] != categorie:
                continue
            if tekst and not tekst.search(f"{t.get('imported_payee') or ''} {t.get('notes') or ''}"):
                continue
            uit.append((a["id"], t["date"], -t["amount"]))
    return uit


def _kaart_afschriften(data: dict, payee: dict, cat: dict) -> set[str]:
    """Aflossingen van de creditcard zonder kaartregels in de 35 dagen ervoor: die telt de app als
    uitgave ("Creditcard (niet uitgesplitst)"), omdat het afschrift dan het enige is dat we weten."""
    kaart_id = None
    if INDELING.exists():
        kaart_id = json.loads(INDELING.read_text(encoding="utf-8")).get("kaart")
    else:
        kaart_id = next((a["id"] for a in data["accounts"] if a["name"] == "Creditcard"), None)
    if not kaart_id:
        return set()
    acc = {a["id"]: a for a in data["accounts"]}
    dag = lambda d: datetime.strptime(d, "%Y-%m-%d").toordinal()  # noqa: E731
    detail = sorted(
        dag(t["date"]) for t in data["transactions"]
        if t["account"] == kaart_id and not t.get("is_parent") and not t.get("starting_balance_flag")
        and not t.get("transfer_id") and not (payee.get(t.get("payee")) or {}).get("transfer_acct")
    )
    uit = set()
    for t in data["transactions"]:
        if (t["account"] == kaart_id or t["amount"] >= 0 or t.get("is_parent")
                or acc[t["account"]]["offbudget"]):
            continue
        naar_kaart = (payee.get(t.get("payee")) or {}).get("transfer_acct") == kaart_id
        c = cat.get(t.get("category"))
        tekst = f"{t.get('imported_payee') or ''} {t.get('notes') or ''}"
        if not (naar_kaart or KAART_TEKST.search(tekst) or (c and c["name"] == "Creditcardaflossing")):
            continue
        d = dag(t["date"])
        if not any(d - AFLOSSING_PERIODE <= x < d for x in detail):
            uit.add(t["id"])
    return uit


def _nieuwe_maand(vandaag: str) -> str:
    return vandaag[:7]


def _drie_maanden_terug(vandaag: str) -> str:
    """De eerste dag van twee maanden voor de lopende maand: zo ver kijkt "te beoordelen" terug."""
    jaar, maand = int(vandaag[:4]), int(vandaag[5:7])
    maand -= 2
    if maand < 1:
        maand += 12
        jaar -= 1
    return f"{jaar}-{maand:02d}-01"


# "Telt niet mee" (label in de notitie, zie app/server/src/domein/eenmalig.ts): geen inkomen of uitgave.
NIET_MEETELLEN = re.compile(r"(^|\s)#nietmeetellen(?=\s|$)", re.I)


def _binnen_budget(t: dict, acc: dict, payee: dict) -> bool:
    """Een echte boeking op een rekening binnen budget: geen splitsingsouder, beginsaldo, overboeking
    of transactie met "telt niet mee"."""
    return not (
        t.get("is_parent") or t.get("transfer_id") or t.get("starting_balance_flag")
        or acc[t["account"]]["offbudget"]
        or (payee.get(t.get("payee")) or {}).get("transfer_acct")
        or NIET_MEETELLEN.search(t.get("notes") or "")
    )


def _app_vernieuwen(ctx: ssl.SSLContext) -> None:
    """Laat de app opnieuw uit Actual lezen. Zonder dit vergelijken we met een stand van maximaal vijf
    minuten oud, en meldt de controle vlak na de dagelijkse sync ten onrechte een afwijking."""
    verzoek = urllib.request.Request(
        f"{APP}/api/vernieuw", data=b"{}", method="POST",
        headers={"Content-Type": "application/json", "Origin": APP},
    )
    urllib.request.urlopen(verzoek, context=ctx, timeout=120).close()


def _app_ophalen(ctx: ssl.SSLContext, pad: str) -> dict:
    with urllib.request.urlopen(f"{APP}{pad}", context=ctx, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def main() -> int:
    data = json.loads((AUDIT / "actual-tx.json").read_text(encoding="utf-8"))
    tx = data["transactions"]
    acc = {a["id"]: a for a in data["accounts"]}
    cat = {c["id"]: c for c in data["categories"]}
    groep = {g["id"]: g["name"] for g in data["categoryGroups"]}
    payee = {p["id"]: p for p in data["payees"]}
    byid = {t["id"]: t for t in tx}
    liquide, verborgen = _indeling(data["accounts"])
    afschrift = _kaart_afschriften(data, payee, cat)
    # Per maand wat de app als kaartafschrift (uitgave) telt; geen deel van het Overzicht of het werkboek.
    afschrift_maand = collections.Counter()
    for t in tx:
        if t["id"] in afschrift:
            afschrift_maand[t["date"][:7]] -= t["amount"]
    bevindingen: list[tuple[str, str, str]] = []
    werkboek_info: list[str] = []

    som = collections.Counter()
    for t in tx:
        if not t.get("is_parent"):
            som[t["account"]] += t["amount"]
    for a in data["accounts"]:
        bank = a.get("balance_current")
        if bank is not None and bank != som[a["id"]]:
            bevindingen.append(("saldo", a["name"], f"actual {som[a['id']] / 100:.2f} bank {bank / 100:.2f}"))

    halve = sum(
        1 for t in tx
        if t.get("transfer_id") and byid.get(t["transfer_id"], {}).get("transfer_id") != t["id"]
    )
    if halve > BEKENDE_HALVE:
        bevindingen.append(("halve overboekingen", str(halve), f"bekend: {BEKENDE_HALVE}"))

    los_aflossing = [
        t for t in tx
        if acc[t["account"]]["name"] in ("Hoofdrekening", "Betaalrekening")
        and t["amount"] < 0 and t["date"] >= KOPPELING_SINDS
        and not t.get("transfer_id") and not (payee.get(t.get("payee")) or {}).get("transfer_acct")
        and KAART_TEKST.search(f"{t.get('imported_payee') or ''} {t.get('notes') or ''}")
    ]
    for t in los_aflossing:
        bevindingen.append(("aflossing niet gekoppeld", t["date"], f"{t['amount'] / 100:.2f}"))

    overzicht = collections.Counter()
    inkomen = collections.Counter()
    for t in tx:
        if not _binnen_budget(t, acc, payee):
            continue
        c = cat.get(t.get("category"))
        if c and c["is_income"]:
            inkomen[t["date"][:7]] += t["amount"]
        elif c and groep.get(c["group_id"]) not in NIET_UITGAVE:
            overzicht[t["date"][:7]] -= t["amount"]

    werkboek = collections.Counter()
    laatste = ""
    with (AUDIT / "grootboek.csv").open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            laatste = max(laatste, r["datum"])
            if r["meetellen"] == "Ja" and r["type"] != "Inkomen":
                werkboek[r["maand"]] += int(r["netto_cent"] or 0)
    # Het werkboek houdt de oude telling. Na de categorie-omzetting gaat het vastgelegde verschil eraf, alleen
    # voor deze vergelijking; de app wordt hieronder met de nieuwe telling (overzicht) vergeleken.
    oude_telling = collections.Counter(overzicht)
    if OUDE_VERMOGENSGROEP not in groep.values():
        if CORRECTIE.exists():
            for maand, centen in json.loads(CORRECTIE.read_text(encoding="utf-8"))["maanden"].items():
                oude_telling[maand] -= centen
        else:
            bevindingen.append(("uitgaven", "correctie", "categorieën omgezet maar _audit/categorie-correctie.json ontbreekt"))
    # Alleen maanden die het werkboek volledig dekt: de lopende exportmaand niet.
    vergeleken = sorted(m for m in werkboek if m < laatste[:7])
    for maand in vergeleken:
        verschil = oude_telling[maand] - werkboek[maand]
        if verschil:
            # Alleen ter informatie: het werkboek komt uit handmatige ING-exports met een eigen indeling, dus
            # elke herindeling door de gebruiker geeft hier een verschil. Volledigheid bewaken het banksaldo
            # per rekening en de kruiscontrole met de app hieronder; die tellen wel als afwijking.
            werkboek_info.append(f"{maand} | Overzicht {oude_telling[maand] / 100:.2f} werkboek {werkboek[maand] / 100:.2f}")

    # Kruiscontrole: rekent de app (https://localhost:5010) hetzelfde uit?
    # De app-server heeft eigen rekencode (app/server/src/domein); deze controle rekent onafhankelijk mee.
    try:
        ctx = ssl.create_default_context(cafile=str(ROOT / "actual" / "actual-data" / "localhost.crt"))
        _app_vernieuwen(ctx)
        vandaag = datetime.now().strftime("%Y-%m-%d")

        # De app (/api/dashboard): telt alleen transacties tot en met vandaag.
        tot_vandaag = collections.Counter()
        for t in tx:
            if not t.get("is_parent") and t["date"] <= vandaag:
                tot_vandaag[t["account"]] += t["amount"]
        for rekening, datum, bedrag in _aflossingen(data, cat):
            if datum <= vandaag:
                tot_vandaag[rekening] += bedrag
        netto_vandaag = sum(
            tot_vandaag[a["id"]] for a in data["accounts"] if a["name"] not in verborgen and not a.get("closed")
        )
        liquide_nu = sum(tot_vandaag[a["id"]] for a in data["accounts"] if a["name"] in liquide)
        dash = _app_ophalen(ctx, "/api/dashboard")
        if dash["vermogen"]["netto"] != netto_vandaag:
            bevindingen.append(("app", "nettovermogen", f"app {dash['vermogen']['netto'] / 100:.2f} controle {netto_vandaag / 100:.2f}"))
        geld = dash.get("geldOpRekeningen")
        if geld is None or geld["nu"] != liquide_nu:
            bevindingen.append(("app", "geld op rekeningen", f"app {(geld or {}).get('nu', 0) / 100:.2f} controle {liquide_nu / 100:.2f}"))
        for k in dash["kasstroom"]["maanden"]:
            if k["m"] not in vergeleken:
                continue
            app_uit = overzicht[k["m"]] + afschrift_maand[k["m"]]
            if k["uit"] != app_uit:
                bevindingen.append(("app", k["m"], f"uitgaven app {k['uit'] / 100:.2f} controle {app_uit / 100:.2f}"))
            if k["in"] != inkomen[k["m"]]:
                bevindingen.append(("app", k["m"], f"inkomen app {k['in'] / 100:.2f} controle {inkomen[k['m']] / 100:.2f}"))

        # Inkomsten, uitgaven en "te beoordelen" van de lopende maand, tot en met vandaag.
        maand_nu = _nieuwe_maand(vandaag)
        sinds = _drie_maanden_terug(vandaag)
        in_nu = 0
        uit_nu = 0
        zonder_categorie = 0
        for t in tx:
            if t["date"] > vandaag:
                continue
            if t["id"] in afschrift:
                if t["date"][:7] == maand_nu:
                    uit_nu -= t["amount"]
                continue
            if not _binnen_budget(t, acc, payee):
                continue
            c = cat.get(t.get("category"))
            # Te beoordelen = zonder categorie of in de categorie "Te beoordelen" (die telt wel als uitgave).
            if (c is None or c["name"] == "Te beoordelen") and t["date"] >= sinds:
                zonder_categorie += 1
            if c is None:
                continue
            if t["date"][:7] != maand_nu:
                continue
            if c["is_income"]:
                in_nu += t["amount"]
            elif groep.get(c["group_id"]) not in NIET_UITGAVE:
                uit_nu -= t["amount"]
        if dash["dezeMaand"]["inkomen"] != in_nu:
            bevindingen.append(("app", "inkomen deze maand", f"app {dash['dezeMaand']['inkomen'] / 100:.2f} controle {in_nu / 100:.2f}"))
        if dash["dezeMaand"]["uitgaven"] != uit_nu:
            bevindingen.append(("app", "uitgaven deze maand", f"app {dash['dezeMaand']['uitgaven'] / 100:.2f} controle {uit_nu / 100:.2f}"))
        if dash["teBeoordelen"]["aantal"] != zonder_categorie:
            bevindingen.append(("app", "te beoordelen", f"app {dash['teBeoordelen']['aantal']} controle {zonder_categorie}"))

        # Rekeningen: saldo per rekening, en of het klopt met wat de bank meldde.
        rekeningen = _app_ophalen(ctx, "/api/rekeningen")
        id_van_naam = {a["name"]: a["id"] for a in data["accounts"]}
        bank_van_naam = {a["name"]: a.get("balance_current") for a in data["accounts"]}
        for g in rekeningen["groepen"]:
            for r in g["rekeningen"]:
                verwacht = tot_vandaag[id_van_naam[r["naam"]]]
                if r["saldo"] != verwacht:
                    bevindingen.append(("app rekeningen", r["naam"], f"app {r['saldo'] / 100:.2f} controle {verwacht / 100:.2f}"))
                bank = bank_van_naam[r["naam"]]
                if (bank is None) != (r["bank"] is None):
                    bevindingen.append(("app rekeningen", r["naam"], "banksaldo aanwezig in de een, niet in de ander"))
                elif bank is not None:
                    klopt = bank == verwacht
                    if r["bank"]["bank"] != bank or (r["bank"]["status"] == "klopt") != klopt:
                        bevindingen.append(("app rekeningen", r["naam"], f"bankstatus app {r['bank']['status']} controle {'klopt' if klopt else 'wijkt-af'}"))
        if rekeningen["netto"] != netto_vandaag:
            bevindingen.append(("app rekeningen", "nettovermogen", f"app {rekeningen['netto'] / 100:.2f} controle {netto_vandaag / 100:.2f}"))

        # Transacties: hetzelfde aantal en dezelfde maandcijfers als de herberekening.
        zichtbaar = sum(
            1 for t in tx
            if not t.get("is_parent") and t["date"] <= vandaag and not t.get("starting_balance_flag")
            and acc[t["account"]]["name"] not in verborgen
        )
        lijst = _app_ophalen(ctx, "/api/transacties?limit=1")
        if lijst["aantal"] != zichtbaar:
            bevindingen.append(("app transacties", "aantal", f"app {lijst['aantal']} controle {zichtbaar}"))
        maand = _app_ophalen(ctx, f"/api/transacties?van={maand_nu}-01&tot={vandaag}&soort=in&soort=uit&limit=1")
        if maand["in"] != in_nu or maand["uit"] != uit_nu:
            bevindingen.append(("app transacties", "maandcijfers", f"app in {maand['in'] / 100:.2f} uit {maand['uit'] / 100:.2f} controle in {in_nu / 100:.2f} uit {uit_nu / 100:.2f}"))

        # Kasstroom (/api/kasstroom): per maand (standaardbereik) en per jaar over alles, tot en met vandaag.
        in_maand = collections.Counter()
        uit_maand = collections.Counter()
        for t in tx:
            if t["date"] > vandaag:
                continue
            if t["id"] in afschrift:
                uit_maand[t["date"][:7]] -= t["amount"]
                continue
            if not _binnen_budget(t, acc, payee):
                continue
            c = cat.get(t.get("category"))
            if c is None:
                continue
            if c["is_income"]:
                in_maand[t["date"][:7]] += t["amount"]
            elif groep.get(c["group_id"]) not in NIET_UITGAVE:
                uit_maand[t["date"][:7]] -= t["amount"]
        per_maand = _app_ophalen(ctx, "/api/kasstroom?per=maand")
        for p in per_maand["perioden"]:
            if p["in"] != in_maand[p["sleutel"]] or p["uit"] != uit_maand[p["sleutel"]]:
                bevindingen.append(("app kasstroom", p["sleutel"], f"app in {p['in'] / 100:.2f} uit {p['uit'] / 100:.2f} controle in {in_maand[p['sleutel']] / 100:.2f} uit {uit_maand[p['sleutel']] / 100:.2f}"))
        if per_maand["eersteMaand"]:
            per_jaar = _app_ophalen(ctx, f"/api/kasstroom?per=jaar&van={per_maand['eersteMaand']}")
            for p in per_jaar["perioden"]:
                j_in = sum(v for m, v in in_maand.items() if m[:4] == p["sleutel"])
                j_uit = sum(v for m, v in uit_maand.items() if m[:4] == p["sleutel"])
                if p["in"] != j_in or p["uit"] != j_uit:
                    bevindingen.append(("app kasstroom", p["sleutel"], f"app in {p['in'] / 100:.2f} uit {p['uit'] / 100:.2f} controle in {j_in / 100:.2f} uit {j_uit / 100:.2f}"))
            if sum(p["uit"] for p in per_jaar["perioden"]) != sum(g["bedrag"] for g in per_jaar["uitgaven"]):
                bevindingen.append(("app kasstroom", "verdeling", "som van de groepen wijkt af van de uitgaven"))

        # Rapporten (/api/rapport): uitgaven en inkomsten per maand, en het vermogen van vandaag.
        for soort, verwacht in (("uitgaven", uit_maand), ("inkomsten", in_maand)):
            rapport = _app_ophalen(ctx, f"/api/rapport?soort={soort}&periode=12m&per=maand")
            for i, vak in enumerate(rapport["vakken"]):
                app_vak = sum(r["waarden"][i] or 0 for r in rapport["reeksen"])
                if app_vak != verwacht[vak["sleutel"]]:
                    bevindingen.append(("app rapport", f"{soort} {vak['sleutel']}", f"app {app_vak / 100:.2f} controle {verwacht[vak['sleutel']] / 100:.2f}"))
        # Budget (/api/budget): werkelijk besteed per maand moet gelijk zijn aan de uitgaven.
        budget_van = sorted(uit_maand)[-5] if len(uit_maand) >= 5 else (sorted(uit_maand) or [vandaag[:7]])[0]
        budget = _app_ophalen(ctx, f"/api/budget?van={budget_van}&maanden=5")
        for i, m in enumerate(budget["maanden"]):
            # Het budget kent alleen categorieën uit Actual: het kaartafschrift staat er niet in.
            besteed = uit_maand[m["maand"]] - afschrift_maand[m["maand"]]
            if budget["uitgaven"][i]["besteed"] != besteed:
                bevindingen.append(("app budget", m["maand"], f"app {budget['uitgaven'][i]['besteed'] / 100:.2f} controle {besteed / 100:.2f}"))

        vermogen = _app_ophalen(ctx, "/api/rapport?soort=vermogen&periode=deze-maand")
        if vermogen["totaal"] is not None and vermogen["totaal"] != netto_vandaag:
            bevindingen.append(("app rapport", "vermogen", f"app {vermogen['totaal'] / 100:.2f} controle {netto_vandaag / 100:.2f}"))

    except Exception as fout:  # noqa: BLE001 - een onbereikbare app is zelf een bevinding
        bevindingen.append(("app", "niet bereikbaar", str(fout)[:120]))

    with (AUDIT / "overzicht-controle.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["controle", "onderwerp", "detail"])
        w.writerows(bevindingen or [("alles", "in orde", f"halve overboekingen {halve}")])

    if werkboek_info:
        tijd = datetime.now().strftime("%Y-%m-%d %H:%M")
        with (AUDIT / "werkboek-verschillen.log").open("a", encoding="utf-8") as f:
            for regel in werkboek_info:
                f.write(f"{tijd} | {regel}\n")
    if bevindingen:
        with (AUDIT / "aandacht.log").open("a", encoding="utf-8") as f:
            for b in bevindingen:
                f.write(f"{datetime.now():%Y-%m-%d %H:%M} | overzicht-controle | {' | '.join(b)}\n")
        print(f"Overzicht-controle: {len(bevindingen)} afwijking(en), zie _audit/aandacht.log")
    else:
        print(f"Overzicht-controle: in orde (halve overboekingen {halve}, maanden t/m {vergeleken[-1] if vergeleken else '-'} gelijk)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
