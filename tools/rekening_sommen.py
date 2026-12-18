# -*- coding: utf-8 -*-
"""Print per rekening het aantal regels en de som, uit een gekozen database.

Gebruik: python3 tools/rekening_sommen.py [pad-naar-group-sqlite]

Zo kan de staat van voor en na een wijziging naast elkaar worden gelegd.
Alleen lezen.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import crdt_dump as cd  # noqa: E402


def val(raw: object) -> object:
    if not isinstance(raw, str) or len(raw) < 2:
        return raw
    soort, payload = raw[0], raw[2:]
    return int(payload) if soort == "N" else payload


def main() -> int:
    db = Path(sys.argv[1]) if len(sys.argv) > 1 else cd.DEFAULT_DB
    rows: dict[tuple[str, str], dict] = {}
    for ts, msg in cd.load_messages(db):
        key = (msg.get(1), msg.get(2))
        cell = rows.setdefault(key, {})
        kolom, waarde, stempel = msg.get(3), msg.get(4), msg.get(5)
        volgorde = (stempel if isinstance(stempel, int) else -1, ts)
        vorige = cell.get(kolom)
        if vorige is None or volgorde >= vorige[0]:
            cell[kolom] = (volgorde, waarde)

    rekeningen: dict[str, str] = {}
    for (dataset, rid), cell in rows.items():
        if dataset != "accounts":
            continue
        data = {c: val(v) for c, (_o, v) in cell.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        rekeningen[rid] = str(data.get("name"))

    per: dict[str, dict[str, int]] = {}
    for (dataset, _rid), cell in rows.items():
        if dataset != "transactions":
            continue
        data = {c: val(v) for c, (_o, v) in cell.items()}
        if data.get("tombstone") in (1, "true", True):
            continue
        naam = rekeningen.get(str(data.get("acct")), "?")
        e = per.setdefault(naam, {"n": 0, "som": 0, "transfers": 0})
        e["n"] += 1
        e["som"] += int(data.get("amount") or 0)
        if data.get("transfer_id") or data.get("transferred_id"):
            e["transfers"] += 1

    print(f"database: {db.name}")
    print(f"{'rekening':<30}{'regels':>7}{'som':>12}{'transfers':>11}")
    for naam in sorted(per):
        e = per[naam]
        print(f"{naam:<30}{e['n']:>7}{e['som'] / 100:>12.2f}{e['transfers']:>11}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
