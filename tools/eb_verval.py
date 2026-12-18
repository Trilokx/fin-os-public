"""Legt de werkelijke Enable Banking-vervaldatum per sessie vast.

Gebruik: py tools/eb_verval.py <source> <account_id> <sessionId>
Alleen sessiestatus en access.valid_until worden weggeschreven.

Alleen bruikbaar als je het sessie-ID kent: Actual bewaart dat niet. Na herkoppelen in Actual
gebruik je tools/bankkoppeling.py (mac/finos.sh bankkoppeling), dat de datum afleidt.
"""

from __future__ import annotations

import csv
import json
import pathlib
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

import jwt

ROOT = pathlib.Path(__file__).resolve().parents[1]
DB = ROOT / "actual" / "actual-data" / "server-files" / "account.sqlite"
OUTPUT = ROOT / "config" / "enablebanking-sessies.csv"


def token_voor(app_id: str, key: str) -> str:
    nu = int(time.time())
    return jwt.encode(
        {"iss": "enablebanking.com", "aud": "api.enablebanking.com", "iat": nu, "exp": nu + 3600},
        key,
        algorithm="RS256",
        headers={"kid": app_id},
    )


def lees_rows() -> list[dict[str, str]]:
    with OUTPUT.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle, delimiter=";"))


def schrijf_rows(rows: list[dict[str, str]]) -> None:
    velden = ["bron", "account_id", "session_id", "valid_until", "verified_at"]
    with OUTPUT.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=velden, delimiter=";")
        writer.writeheader()
        writer.writerows(rows)


def main() -> int:
    if len(sys.argv) != 4:
        raise SystemExit("Gebruik: py tools/eb_verval.py <source> <account_id> <sessionId>")
    bron, account_id, sessie = sys.argv[1:]
    con = sqlite3.connect(f"file:{DB.as_posix()}?mode=ro", uri=True)
    try:
        secrets = dict(con.execute("select name, value from secrets").fetchall())
    finally:
        con.close()
    token = token_voor(secrets["enablebanking_applicationId"], secrets["enablebanking_secretKey"])
    verzoek = urllib.request.Request(
        f"https://api.enablebanking.com/sessions/{sessie}",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
    )
    try:
        with urllib.request.urlopen(verzoek, timeout=30) as antwoord:
            data = json.loads(antwoord.read().decode("utf-8"))
    except urllib.error.HTTPError as fout:
        raise SystemExit(f"Enable Banking HTTP {fout.code}")

    valid_until = (data.get("access") or {}).get("valid_until")
    if not valid_until:
        raise SystemExit("Sessie bevat geen access.valid_until; niets weggeschreven.")

    rows = lees_rows()
    gevonden = False
    for row in rows:
        if row["bron"] == bron and (not account_id or row["account_id"] == account_id):
            row.update(
                account_id=account_id,
                session_id=sessie,
                valid_until=valid_until,
                verified_at=datetime.now(timezone.utc).isoformat(),
            )
            gevonden = True
    if not gevonden:
        rows.append(
            {
                "bron": bron,
                "account_id": account_id,
                "session_id": sessie,
                "valid_until": valid_until,
                "verified_at": datetime.now(timezone.utc).isoformat(),
            }
        )
    schrijf_rows(rows)
    print(f"Vervaldatum vastgelegd voor {bron}: {valid_until}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
