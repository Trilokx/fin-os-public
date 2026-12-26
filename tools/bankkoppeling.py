"""Controle rond het vernieuwen van de banktoestemming (Enable Banking).

Vernieuwen gebeurt in Actual (see docs/OPERATIONS.md#renewing-bank-consent). Dit script zit
eromheen en leest alleen de CRDT-berichten van de Actual-server: geen wachtwoord, geen API, niets
in Actual wordt gewijzigd.

    python tools/bankkoppeling.py voor            momentopname vóór het koppelen
    python tools/bankkoppeling.py na              controle na het koppelen (wijzigt niets)
    python tools/bankkoppeling.py na --schrijf    idem, en legt de nieuwe vervaldatum vast

`na` controleert dat er geen rekening is bijgekomen of verdwenen, dat er geen dubbele namen zijn,
dat elke Enable Banking-rekening gekoppeld bleef en een nieuwe koppeling heeft, en dat er na het
koppelen gesynchroniseerd is. Bij een fout: exitcode 1 en er wordt niets geschreven.

Waarom de vervaldatum wordt afgeleid: Actual zet bij "Link bank account" zelf
`valid_until = start-auth + 90 dagen` (DEFAULT_CONSENT_DAYS in de Enable Banking-service) en bewaart
het sessie-ID nergens. Het koppelmoment staat wel in de CRDT-berichten (de wijziging van
`accounts.account_id`). De start van de autorisatie ligt daarvoor; de momentopname van `voor` is
een veilige ondergrens. Zonder momentopname telt een marge van een dag, zodat Fin OS eerder
waarschuwt en nooit te laat.
"""

from __future__ import annotations

import argparse
import csv
import json
import pathlib
import shutil
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import crdt_dump  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parents[1]
SESSIES = ROOT / "config" / "enablebanking-sessies.csv"
AUDIT = ROOT / "_audit"
MOMENTOPNAME = AUDIT / "bankkoppeling-voor.json"
VELDEN = ["bron", "account_id", "session_id", "valid_until", "verified_at"]
CONSENT_DAGEN = 90
MARGE = timedelta(days=1)
BRON = "enableBanking"


def waarde(raw):
    """Een CRDT-waarde ('S:tekst', 'N:12', '0:') als Python-waarde."""
    if not isinstance(raw, str) or len(raw) < 2:
        return raw
    soort, inhoud = raw[0], raw[2:]
    if soort == "N":
        try:
            return int(inhoud)
        except ValueError:
            return float(inhoud)
    if soort == "0":
        return None
    return inhoud


def hlc_tijd(timestamp: str) -> datetime:
    """De wandkloktijd uit een HLC-tijdstempel ('2026-12-17T18:34:36.857Z-0000-...')."""
    return datetime.fromisoformat(timestamp[:24].replace("Z", "+00:00"))


def toestand(berichten) -> dict[str, dict]:
    """De huidige rekeningen uit de CRDT-berichten, met het tijdstip van de laatste koppeling."""
    cellen: dict[tuple[str, str], dict[str, tuple[str, object]]] = {}
    for timestamp, msg in berichten:
        dataset, rij, kolom = msg.get(1), msg.get(2), msg.get(3)
        if dataset not in ("accounts", "banks"):
            continue
        cel = cellen.setdefault((dataset, rij), {})
        vorige = cel.get(kolom)
        if vorige is None or timestamp >= vorige[0]:
            cel[kolom] = (timestamp, msg.get(4))

    banken = {
        rij: waarde(cel["name"][1]) for (ds, rij), cel in cellen.items() if ds == "banks" and "name" in cel
    }
    rekeningen = {}
    for (ds, rij), cel in cellen.items():
        if ds != "accounts":
            continue
        v = {kolom: waarde(raw) for kolom, (_ts, raw) in cel.items()}
        if v.get("tombstone") in (1, True):
            continue
        koppeling = cel.get("account_id")
        rekeningen[rij] = {
            "naam": v.get("name") or "",
            "gesloten": v.get("closed") in (1, True),
            "account_id": v.get("account_id"),
            "bron": v.get("account_sync_source"),
            "bank": banken.get(v.get("bank")) or "",
            "koppeling": koppeling[0] if koppeling and v.get("account_id") else None,
            "last_sync": v.get("last_sync"),
        }
    return rekeningen


def gekoppeld(rekeningen: dict[str, dict]) -> dict[str, dict]:
    return {rij: r for rij, r in rekeningen.items() if r["bron"] == BRON and r["account_id"]}


def vervaldatum(koppeling: str, voor_tijd: datetime | None) -> tuple[datetime, str]:
    """Conservatieve vervaldatum en de uitleg die in het sessiebestand komt."""
    gekoppeld_op = hlc_tijd(koppeling)
    if voor_tijd is not None and gekoppeld_op - MARGE <= voor_tijd <= gekoppeld_op:
        start, grond = voor_tijd, "momentopname voor het koppelen"
    else:
        start, grond = gekoppeld_op - MARGE, "koppelmoment min 1 dag marge"
    tot = (start + timedelta(days=CONSENT_DAGEN)).replace(microsecond=0)
    return tot, f"afgeleid: {grond} ({start:%Y-%m-%dT%H:%M}Z) + {CONSENT_DAGEN} dagen"


def controleer(voor: dict | None, na: dict[str, dict]) -> tuple[list[str], list[str]]:
    """Fouten (stoppen) en aandachtspunten na het koppelen."""
    fouten: list[str] = []
    let_op: list[str] = []

    open_namen = [r["naam"] for r in na.values() if not r["gesloten"]]
    dubbel = sorted({n for n in open_namen if open_namen.count(n) > 1})
    if dubbel:
        fouten.append("dubbele rekeningnamen: " + ", ".join(dubbel))

    if voor is None:
        let_op.append("geen momentopname van voor het koppelen: alleen de huidige stand is gecontroleerd")
    else:
        oud = voor["rekeningen"]
        bij = sorted(na[r]["naam"] for r in set(na) - set(oud))
        weg = sorted(oud[r]["naam"] for r in set(oud) - set(na))
        if bij:
            fouten.append("rekening(en) bijgekomen: " + ", ".join(bij))
        if weg:
            fouten.append("rekening(en) verdwenen: " + ", ".join(weg))
        for rij, r in sorted(oud.items(), key=lambda x: x[1]["naam"]):
            if r["bron"] != BRON or rij not in na:
                continue
            nu = na[rij]
            if nu["bron"] != BRON or not nu["account_id"]:
                fouten.append(f"{r['naam']}: niet meer gekoppeld aan Enable Banking")
            elif nu["account_id"] == r["account_id"]:
                let_op.append(f"{r['naam']}: nog de oude koppeling (niet vernieuwd)")

    for r in gekoppeld(na).values():
        if not r["koppeling"]:
            continue
        laatste = r["last_sync"]
        try:
            gesynct = datetime.fromtimestamp(int(laatste) / 1000, tz=timezone.utc) if laatste else None
        except (TypeError, ValueError):
            gesynct = None
        if gesynct is None or gesynct < hlc_tijd(r["koppeling"]):
            let_op.append(f"{r['naam']}: nog niet gesynchroniseerd na het koppelen")
    return fouten, let_op


def sessie_rijen(na: dict[str, dict], voor: dict | None, nu: datetime) -> list[dict[str, str]]:
    voor_tijd = datetime.fromisoformat(voor["tijd"]) if voor else None
    rijen = []
    for r in sorted(gekoppeld(na).values(), key=lambda x: (x["bank"], x["naam"])):
        tot, uitleg = vervaldatum(r["koppeling"], voor_tijd)
        rijen.append(
            {
                "bron": r["bank"] or "Bank",
                "account_id": r["account_id"],
                "session_id": "",
                "valid_until": tot.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "verified_at": f"{uitleg}; vastgelegd {nu:%Y-%m-%d}",
            }
        )
    return rijen


def schrijf_sessies(rijen: list[dict[str, str]], nu: datetime) -> pathlib.Path | None:
    reserve = None
    if SESSIES.exists():
        AUDIT.mkdir(parents=True, exist_ok=True)
        reserve = AUDIT / f"enablebanking-sessies-{nu:%Y%m%d-%H%M%S}.csv"
        shutil.copy2(SESSIES, reserve)
    SESSIES.parent.mkdir(parents=True, exist_ok=True)
    with SESSIES.open("w", encoding="utf-8", newline="") as f:
        schrijver = csv.DictWriter(f, fieldnames=VELDEN, delimiter=";")
        schrijver.writeheader()
        schrijver.writerows(rijen)
    return reserve


def lees(db: pathlib.Path) -> dict[str, dict]:
    if not db.exists():
        raise SystemExit(f"Administratie niet gevonden: {db}. Draai dit op de server (de Mac).")
    return toestand(crdt_dump.load_messages(db))


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    p.add_argument("stap", choices=["voor", "na"])
    p.add_argument("--schrijf", action="store_true", help="na: de vervaldatum vastleggen")
    p.add_argument("--db", type=pathlib.Path, default=ROOT / crdt_dump.DEFAULT_DB)
    a = p.parse_args(argv)
    nu = datetime.now(timezone.utc)
    rekeningen = lees(a.db)

    if a.stap == "voor":
        AUDIT.mkdir(parents=True, exist_ok=True)
        MOMENTOPNAME.write_text(
            json.dumps({"tijd": nu.isoformat(), "rekeningen": rekeningen}, ensure_ascii=False, indent=1),
            encoding="utf-8",
        )
        eb = gekoppeld(rekeningen)
        print(f"Momentopname vastgelegd: {len(rekeningen)} rekeningen, {len(eb)} via Enable Banking.")
        for r in sorted(eb.values(), key=lambda x: x["naam"]):
            print(f"  {r['naam']} ({r['bank']})")
        print("Koppel nu opnieuw in Actual; draai daarna: bankkoppeling.py na --schrijf")
        return 0

    voor = json.loads(MOMENTOPNAME.read_text(encoding="utf-8")) if MOMENTOPNAME.exists() else None
    if voor and nu - datetime.fromisoformat(voor["tijd"]) > timedelta(days=2):
        print("Let op: de momentopname is ouder dan twee dagen; hij telt alleen voor de vergelijking.")
    fouten, let_op = controleer(voor, rekeningen)
    rijen = sessie_rijen(rekeningen, voor, nu)

    print(f"{len(rekeningen)} rekeningen, {len(rijen)} via Enable Banking:")
    for rij in rijen:
        naam = next(r["naam"] for r in rekeningen.values() if r["account_id"] == rij["account_id"])
        print(f"  {naam:<20} {rij['bron']:<8} geldig tot {rij['valid_until'][:10]}")
    for regel in let_op:
        print(f"LET OP: {regel}")
    for regel in fouten:
        print(f"FOUT: {regel}")

    if fouten:
        print("Niets vastgelegd. Los de fouten op in Actual; ontkoppel of verwijder niets zonder overleg.")
        return 1
    if not a.schrijf:
        print("Controle in orde. Vastleggen: bankkoppeling.py na --schrijf")
        return 0
    if not rijen:
        print("Geen Enable Banking-rekeningen gevonden; niets vastgelegd.")
        return 1
    reserve = schrijf_sessies(rijen, nu)
    print(f"Vervaldatum vastgelegd in {SESSIES.relative_to(ROOT)}" + (f" (vorige: {reserve.name})" if reserve else ""))
    if voor:
        MOMENTOPNAME.rename(AUDIT / f"bankkoppeling-voor-{nu:%Y%m%d-%H%M%S}.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
