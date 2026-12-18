"""Waarschuwt vanaf 14 dagen voor het verlopen van de banktoestemming.

Waarom elke dag en niet alleen op dag 14, 7 en 1: staat de pc op zo'n dag uit,
dan werd de enige waarschuwing gemist en stopte de bank-sync ongemerkt.
De sync draait verborgen, dus een melding komt ook in _audit/aandacht.log en
als Windows-melding.

Vernieuwen: koppel de rekening opnieuw in Actual (Rekening > Bank-sync) en
leg de nieuwe datum vast met `mac/finos.sh bankkoppeling na --schrijf`
(see docs/OPERATIONS.md).
"""

from __future__ import annotations

import csv
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "config" / "enablebanking-sessies.csv"
LOG = ROOT / "_audit" / "aandacht.log"
VOORSPRONG_DAGEN = 14


def melding(valid_until: str, nu: datetime) -> str | None:
    if not valid_until:
        return None
    vervaldatum = datetime.fromisoformat(valid_until.replace("Z", "+00:00"))
    dagen = (vervaldatum.date() - nu.date()).days
    if dagen < 0:
        return "toestemming is verlopen"
    if dagen <= VOORSPRONG_DAGEN:
        return f"toestemming vervalt over {dagen} dag(en), op {vervaldatum:%d-%m-%Y}"
    return None


def windows_melding(tekst: str) -> None:
    """Best effort: een toast via de ingebouwde Windows-API, zonder modules."""
    if sys.platform != "win32":
        return
    veilig = tekst.replace("'", "''").replace("<", "").replace("&", "en")
    script = (
        "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null;"
        "$x = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02);"
        "$t = $x.GetElementsByTagName('text');"
        "$t.Item(0).AppendChild($x.CreateTextNode('Financieel OS: bankkoppeling')) | Out-Null;"
        f"$t.Item(1).AppendChild($x.CreateTextNode('{veilig}')) | Out-Null;"
        "$n = [Windows.UI.Notifications.ToastNotification]::new($x);"
        "[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("
        "'{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe').Show($n)"
    )
    try:
        subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script],
            timeout=30, capture_output=True, check=False,
        )
    except (OSError, subprocess.SubprocessError):
        pass


def main() -> int:
    nu = datetime.now(timezone.utc)
    with INPUT.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle, delimiter=";"))
    berichten: dict[str, str] = {}
    for row in rows:
        bericht = melding(row["valid_until"], nu)
        if bericht:
            # Twee ING-rekeningen delen een toestemming: een melding per bron.
            berichten.setdefault(row["bron"], bericht)
    for bron, bericht in berichten.items():
        regel = f"{bron}: {bericht}"
        print(f"WARNING: {regel}")
        LOG.parent.mkdir(parents=True, exist_ok=True)
        with LOG.open("a", encoding="utf-8") as f:
            f.write(f"{nu.astimezone():%Y-%m-%d %H:%M} | bankkoppeling | {regel}\n")
    if berichten:
        windows_melding("; ".join(f"{b}: {m}" for b, m in berichten.items()) + ". Koppel opnieuw in Actual.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
