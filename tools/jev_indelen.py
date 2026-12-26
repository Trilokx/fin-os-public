"""Jev (TypeSafe) laat "Te beoordelen"-transacties beoordelen; draait op de Mac in ~/finos.

Jev is een beslismodel: het kiest uit jouw categorieën en geeft per keuze een
zekerheid. Wat zeker genoeg is, deelt dit script in via de app (het bestaande
schrijfpad: gelogd en per categorie terug te draaien); de rest blijft in Nakijken.

  python3 tools/jev_indelen.py meting [n]        n al ingedeelde transacties laten raden (standaard 300);
                                                 rapporteert per zekerheidsband hoe vaak Jev gelijk had
  python3 tools/jev_indelen.py voorstel          alle "Te beoordelen" laten beoordelen
  python3 tools/jev_indelen.py toepassen 0.9     voorstellen met zekerheid >= 0.9 indelen via de app

Vooraf: een verse export (`node actual/export.mjs`) en `OPENROUTER_API_KEY` in de omgeving
(uit `actual/.env`; de gebruiker zet die zelf). Wat naar buiten gaat: tegenpartij en banktekst
(zonder IBAN's, e-mailadressen en lange cijferreeksen), bedrag, datum, soort rekening en
voorbeelden van vergelijkbare, al ingedeelde transacties. Geen saldi of rekeningnummers.
Uitvoer met namen en bedragen blijft in `_audit/` (buiten Git); op het scherm alleen aantallen.
"""
import collections
import concurrent.futures
import json
import os
import random
import re
import ssl
import sys
import time
import urllib.error
import urllib.request

EXPORT = "_audit/actual-tx.json"
VOORSTELLEN = "_audit/jev-voorstellen.json"
METING = "_audit/jev-meting.json"
URL = "https://openrouter.ai/api/alpha/decisions"
MODEL = os.environ.get("JEV_MODEL", "typesafe/jev-1.13")
TE_BEOORDELEN = "Te beoordelen"
TEGELIJK = 5
BANDEN = [(0.9, "≥ 0,9"), (0.7, "0,7–0,9"), (0.5, "0,5–0,7"), (0.0, "< 0,5")]

_IBAN = re.compile(r"\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b", re.I)
_MAIL = re.compile(r"\S+@\S+")
_CIJFERS = re.compile(r"\d[\d ./-]{3,}\d")


def verberg(tekst):
    """Haalt IBAN's, incassant-ID's, e-mailadressen en kenmerken/kaartnummers weg."""
    tekst = _IBAN.sub("[rek]", tekst or "")
    tekst = _MAIL.sub("[mail]", tekst)
    tekst = _CIJFERS.sub("[nr]", tekst)
    return re.sub(r"\s+", " ", tekst).strip()[:200]


def woorden(t):
    k = verberg(t.get("imported_payee") or (t.get("notes") or "")[:40]).lower()
    return {w for w in re.sub(r"[^a-z ]", " ", k).split() if len(w) > 2 and w not in ("rek", "mail")}


class Boek:
    def __init__(self, d):
        self.rek = {a["id"]: a for a in d["accounts"]}
        self.betaler = {p["id"]: p for p in d["payees"]}
        groepen = {g["id"]: g for g in d.get("categoryGroups", [])}
        self.cat = {c["id"]: c for c in d["categories"]}
        self.groep = {c["id"]: (groepen.get(c["group_id"]) or {}).get("name", "") for c in d["categories"]}
        self.tb = {c["id"] for c in d["categories"] if c["name"] == TE_BEOORDELEN}
        self.tx = [t for t in d["transactions"] if self.indeelbaar(t)]
        self._woorden = {}
        self._voorbeelden = None
        self.zichtbaar = [
            c for c in d["categories"]
            if not c.get("hidden") and not (groepen.get(c["group_id"]) or {}).get("hidden")
        ]

    def indeelbaar(self, t):
        if t.get("tombstone") or t.get("is_parent") or t.get("transfer_id") or t.get("starting_balance_flag"):
            return False
        if self.rek[t["account"]]["offbudget"] or (self.betaler.get(t.get("payee")) or {}).get("transfer_acct"):
            return False
        return "#nietmeetellen" not in (t.get("notes") or "").lower()

    def nakijken(self, t):
        return not t.get("category") or t["category"] in self.tb

    def woorden(self, t):
        if t["id"] not in self._woorden:
            self._woorden[t["id"]] = woorden(t)
        return self._woorden[t["id"]]

    def voorbeelden(self, ingedeeld):
        """Per categorie de vaakst voorkomende tegenpartijen (eenmalig geteld)."""
        if self._voorbeelden is None:
            self._voorbeelden = collections.defaultdict(collections.Counter)
            for t in ingedeeld:
                self._voorbeelden[t["category"]][self.tegenpartij(t)[:40]] += 1
        return self._voorbeelden

    def tegenpartij(self, t):
        naam = t.get("imported_payee") or (self.betaler.get(t.get("payee")) or {}).get("name") or ""
        return verberg(naam)

    def soort_rekening(self, t):
        naam = self.rek[t["account"]]["name"].lower()
        if "credit" in naam or "card" in naam:
            return "credit card"
        if "spaar" in naam or "sparen" in naam:
            return "savings account"
        return "current account"


def opties(boek, ingedeeld, bedrag, uitsluiten=None):
    """De categorieën als keuzes, met per categorie een paar typische tegenpartijen."""
    voorbeelden = boek.voorbeelden(ingedeeld)
    criteria, sleutel = {}, {}
    namen = collections.Counter(c["name"] for c in boek.zichtbaar)
    for c in boek.zichtbaar:
        if c["name"] == TE_BEOORDELEN:
            continue
        if bedrag < 0 and c.get("is_income"):
            continue
        naam = c["name"] if namen[c["name"]] == 1 else f"{boek.groep[c['id']]} › {c['name']}"
        criteria[naam] = {
            "what": f"{boek.groep[c['id']]} › {c['name']}" + (" (income)" if c.get("is_income") else ""),
            "examples": [n for n, _ in voorbeelden[c["id"]].most_common(6) if n and n.lower() != uitsluiten][:5],
        }
        sleutel[naam] = c["id"]
    criteria[TE_BEOORDELEN] = {
        "what": "The information is genuinely insufficient to choose a category with reasonable certainty",
    }
    sleutel[TE_BEOORDELEN] = None
    return criteria, sleutel


def vergelijkbaar(boek, t, ingedeeld, uitsluiten, n=8):
    """Al ingedeelde transacties met de meeste woordoverlap (Jaccard), max 2 per tegenpartij."""
    eigen = boek.woorden(t)
    if not eigen:
        return []
    kandidaten = []
    for u in ingedeeld:
        if u["id"] == t["id"] or (uitsluiten and boek.tegenpartij(u).lower() == uitsluiten):
            continue
        w = boek.woorden(u)
        overlap = len(eigen & w)
        if overlap:
            kandidaten.append((overlap / len(eigen | w), u["date"], u))
    kandidaten.sort(key=lambda x: (x[0], x[1]), reverse=True)
    per, uit = collections.Counter(), []
    for _, _, u in kandidaten:
        tp = boek.tegenpartij(u).lower()
        if per[tp] >= 2:
            continue
        per[tp] += 1
        uit.append({
            "counterparty": boek.tegenpartij(u),
            "amount_eur": round(u["amount"] / 100, 2),
            "date": u["date"],
            "category": f"{boek.groep[u['category']]} › {boek.cat[u['category']]['name']}",
        })
        if len(uit) >= n:
            break
    return uit


def verzoek(boek, t, ingedeeld, uitsluiten=None):
    criteria, sleutel = opties(boek, ingedeeld, t["amount"], uitsluiten)
    state = {
        "context": "Personal finances of one person in the Netherlands; bank texts are Dutch. "
                   "Choose the budget category this transaction belongs to.",
        "transaction": {
            "counterparty": boek.tegenpartij(t),
            "bank_text": verberg(t.get("notes") or ""),
            "amount_eur": round(t["amount"] / 100, 2),
            "direction": "money in" if t["amount"] > 0 else "money out",
            "date": t["date"],
            "account_type": boek.soort_rekening(t),
        },
        "similar_past_transactions": vergelijkbaar(boek, t, ingedeeld, uitsluiten),
    }
    body = {
        "model": MODEL,
        "state": state,
        "questions": {
            "category": {
                "type": "choice",
                "instructions": "Which budget category does this transaction belong to? Use the similar past "
                                "transactions and the category examples. Choose 'Te beoordelen' only when the "
                                "information is genuinely insufficient.",
                "criteria": criteria,
            },
        },
    }
    return body, sleutel


def vraag(body, sleutel_api):
    data = json.dumps(body).encode()
    for poging in range(4):
        req = urllib.request.Request(URL, data=data, method="POST", headers={
            "Authorization": f"Bearer {sleutel_api}",
            "Content-Type": "application/json",
            "X-OpenRouter-Title": "Fin OS",
        })
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and poging < 3:
                time.sleep(2 ** poging * 2)
                continue
            # De melding van de server, nooit de sleutel.
            raise RuntimeError(f"HTTP {e.code}: {e.read()[:300].decode(errors='replace')}") from None
        except (urllib.error.URLError, TimeoutError):
            if poging < 3:
                time.sleep(2 ** poging * 2)
                continue
            raise
    raise RuntimeError("geen antwoord")


def beoordeel(boek, lijst, ingedeeld, sleutel_api, onbekend=False):
    """Vraagt Jev per transactie; geeft {id: {categorie, zekerheid, top3, tokens}} terug."""
    def een(t):
        body, sleutel = verzoek(boek, t, ingedeeld, boek.tegenpartij(t).lower() if onbekend else None)
        a = vraag(body, sleutel_api)
        ant = a["answers"]["category"]
        if ant["choice"] not in sleutel:
            raise RuntimeError("Jev koos iets dat geen optie is")
        kansen = sorted((ant.get("probabilities") or {}).items(), key=lambda x: -x[1])[:3]
        return t["id"], {
            "categorie": sleutel[ant["choice"]],
            "keuze": ant["choice"],
            "zekerheid": ant.get("confidence", 0),
            "top3": kansen,
            "tokens": (a.get("usage") or {}).get("input_tokens", 0),
        }

    uit, fouten = {}, 0
    with concurrent.futures.ThreadPoolExecutor(TEGELIJK) as pool:
        for i, f in enumerate(concurrent.futures.as_completed([pool.submit(een, t) for t in lijst]), 1):
            try:
                tid, r = f.result()
                uit[tid] = r
            except Exception as e:  # noqa: BLE001 - één mislukte vraag stopt de rest niet
                fouten += 1
                if fouten == 1:
                    print("eerste fout:", str(e)[:300])
                if fouten >= 10 and not uit:
                    raise SystemExit("Stop: 10 fouten zonder één antwoord.") from e
            if i % 50 == 0:
                print(f"  {i}/{len(lijst)}")
    if fouten:
        print("mislukt:", fouten)
    return uit


def band(z):
    return next(naam for grens, naam in BANDEN if z >= grens)


def api_sleutel():
    s = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not s:
        raise SystemExit("OPENROUTER_API_KEY ontbreekt (zet hem in actual/.env en laad die).")
    return s


def meting(boek, n):
    """Laat Jev al ingedeelde transacties raden zonder dezelfde tegenpartij als voorbeeld."""
    sleutel_api = api_sleutel()
    ingedeeld = [t for t in boek.tx if not boek.nakijken(t) and t["category"] in boek.cat]
    rnd = random.Random(20261003)
    steekproef = rnd.sample(ingedeeld, min(n, len(ingedeeld)))
    uit = beoordeel(boek, steekproef, ingedeeld, sleutel_api, onbekend=True)
    per = collections.defaultdict(lambda: [0, 0])
    details = []
    for t in steekproef:
        r = uit.get(t["id"])
        if not r or r["categorie"] is None:
            per["Te beoordelen gekozen"][0] += 1 if r else 0
            continue
        goed = r["categorie"] == t["category"]
        per[band(r["zekerheid"])][0] += 1
        per[band(r["zekerheid"])][1] += goed
        details.append({"id": t["id"], "goed": goed, "zekerheid": r["zekerheid"], "keuze": r["keuze"],
                        "was": boek.cat[t["category"]]["name"], "tegenpartij": boek.tegenpartij(t)})
    json.dump(details, open(METING, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"meting: {len(uit)} van {len(steekproef)} beantwoord, tokens {sum(r['tokens'] for r in uit.values())}")
    for _, naam in BANDEN:
        a, g = per[naam]
        if a:
            print(f"  zekerheid {naam:8} {a:4} stuks, {100 * g / a:5.1f}% juist")
    if per["Te beoordelen gekozen"][0]:
        print(f"  'Te beoordelen' gekozen: {per['Te beoordelen gekozen'][0]}")


def voorstel(boek):
    sleutel_api = api_sleutel()
    ingedeeld = [t for t in boek.tx if not boek.nakijken(t) and t["category"] in boek.cat]
    lijst = [t for t in boek.tx if boek.nakijken(t)]
    print("te beoordelen:", len(lijst))
    uit = beoordeel(boek, lijst, ingedeeld, sleutel_api)
    json.dump(uit, open(VOORSTELLEN, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    banden = collections.Counter(band(r["zekerheid"]) for r in uit.values() if r["categorie"])
    print(f"beantwoord {len(uit)}, tokens {sum(r['tokens'] for r in uit.values())}")
    for _, naam in BANDEN:
        print(f"  zekerheid {naam:8} {banden[naam]}")
    print("  'Te beoordelen' gekozen:", sum(1 for r in uit.values() if r["categorie"] is None))


def toepassen(boek, drempel):
    uit = json.load(open(VOORSTELLEN, encoding="utf-8"))
    nog = {t["id"] for t in boek.tx if boek.nakijken(t)}
    plan = collections.defaultdict(list)
    for tid, r in uit.items():
        if tid in nog and r["categorie"] and r["zekerheid"] >= drempel and r["categorie"] in boek.cat:
            plan[r["categorie"]].append(tid)
    print(f"in te delen (zekerheid >= {drempel}): {sum(len(v) for v in plan.values())} van {len(nog)}")
    for cid in sorted(plan, key=lambda c: -len(plan[c])):
        print(f"  {boek.cat[cid]['name']:28} {len(plan[cid])}")
    if "--uitvoeren" not in sys.argv:
        print("(alleen plan; voeg --uitvoeren toe om in te delen)")
        return
    ctx = ssl.create_default_context(cafile="actual/actual-data/localhost.crt")
    totaal = 0
    for cid, ids in plan.items():
        req = urllib.request.Request(
            "https://localhost:5010/api/categoriseer",
            data=json.dumps({"ids": ids, "categorie": cid}).encode(),
            headers={"Origin": "https://localhost:5010", "Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, context=ctx, timeout=600) as r:
                totaal += json.loads(r.read())["aantal"]
        except urllib.error.HTTPError as e:
            raise SystemExit(f"FOUT bij {boek.cat[cid]['name']}: {e.read()[:300].decode(errors='replace')}") from None
    print("ingedeeld:", totaal, "(per categorie terug te draaien via Ongedaan maken / het wijzigingslog)")


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("meting", "voorstel", "toepassen"):
        raise SystemExit(__doc__)
    boek = Boek(json.load(open(EXPORT, encoding="utf-8")))
    if sys.argv[1] == "meting":
        meting(boek, int(sys.argv[2]) if len(sys.argv) > 2 else 300)
    elif sys.argv[1] == "voorstel":
        voorstel(boek)
    else:
        toepassen(boek, float(sys.argv[2]) if len(sys.argv) > 2 else 0.9)


if __name__ == "__main__":
    main()
