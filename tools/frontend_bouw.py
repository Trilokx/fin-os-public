# -*- coding: utf-8 -*-
"""Bouwt de frontend opnieuw vanaf de vastgelegde versies.

Waarom: de uitgerolde frontend is een build-artifact. Zonder deze route is niet
te bewijzen dat die build uit de repository te herhalen is. Dit script doet de
hele keten vanaf een schone checkout:

1. een aparte worktree van de fork op de gepinde commit;
2. de patch toepassen;
3. de vertalingen op de gepinde commit ophalen (die map staat in .gitignore en
   zit dus niet in de patch);
4. `yarn install`, typecheck, de frontend-test en de productbuild;
5. de naam van de geproduceerde hoofdbundel tonen.

Wijzigt de werkende fork niet: alles gebeurt in een eigen worktree.

Gebruik:
  py tools/frontend_bouw.py                 volledige keten in _audit/actual-schoon
  py tools/frontend_bouw.py --bewaar        laat de worktree daarna staan
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "_audit"
FORK = AUDIT / "actual-upstream"
LOCKS = ROOT / "actual-upstream.lock.json"


def draai(commando: list[str], cwd: Path, nodig: bool = True) -> subprocess.CompletedProcess:
    # Windows vindt 'corepack' en 'node_modules/.bin/vitest' alleen via PATHEXT
    # respectievelijk als .cmd; CreateProcess doet dat niet.
    programma = shutil.which(commando[0])
    if programma is None and not Path(commando[0]).is_absolute():
        for uitbreiding in (".cmd", ".exe", ".bat"):
            kandidaat = cwd / f"{commando[0]}{uitbreiding}"
            if kandidaat.exists():
                programma = str(kandidaat)
                break
    if programma:
        commando = [programma, *commando[1:]]
    uitkomst = subprocess.run(
        commando, cwd=cwd, capture_output=True, text=True, check=False,
    )
    if nodig and uitkomst.returncode != 0:
        print(f"MISLUKT: {' '.join(commando)}")
        print((uitkomst.stdout + uitkomst.stderr).strip()[-600:])
        raise SystemExit(1)
    return uitkomst


def lees_lock() -> dict:
    return json.loads(LOCKS.read_text(encoding="utf-8"))


def werkworktree(bestaat: Path, commit: str) -> None:
    if bestaat.exists():
        draai(["git", "worktree", "remove", "--force", str(bestaat)], FORK)
    draai(["git", "worktree", "add", str(bestaat), commit], FORK)
    print(f"schone worktree: {bestaat} op {commit[:10]}")


def pas_patch_toe(bestaat: Path, patch: Path) -> None:
    draai(["git", "apply", "--whitespace=nowarn", str(patch)], bestaat)
    print(f"patch toegepast: {patch.name}")


def haal_vertalingen(bestaat: Path, vertalingen: dict) -> None:
    doel = bestaat / vertalingen["path"]
    if (doel / ".git").exists():
        draai(["git", "fetch", "--quiet", "origin"], doel)
    else:
        doel.parent.mkdir(parents=True, exist_ok=True)
        draai(["git", "clone", "--quiet", vertalingen["repository"], str(doel)],
              bestaat)
    draai(["git", "checkout", "--quiet", vertalingen["commit"]], doel)
    print(f"vertalingen op {vertalingen['commit'][:10]} ({len(list(doel.glob('*.json')))} talen)")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--doel", default=str(AUDIT / "actual-schoon"))
    parser.add_argument("--bewaar", action="store_true",
                        help="laat de worktree na de build staan")
    args = parser.parse_args()

    lock = lees_lock()
    bestaat = Path(args.doel)

    werkworktree(bestaat, lock["commit"])
    pas_patch_toe(bestaat, ROOT / lock["patch"])
    haal_vertalingen(bestaat, lock["translations"])

    draai(["corepack", "yarn", "install", "--immutable"], bestaat)
    print("yarn install klaar")

    uitkomst = draai(
        ["corepack", "yarn", "workspace", "@actual-app/web", "typecheck"], bestaat)
    laatste = [r for r in uitkomst.stdout.splitlines() if "strict files" in r]
    print(laatste[0].strip() if laatste else "typecheck klaar")

    # De patch bevat alleen nog reparaties in loot-core; test de coordinator.
    # Vitest moet vanuit de pakketmap draaien, anders vindt hij de config niet.
    core = bestaat / "packages" / "loot-core"
    vitest_win = bestaat / "node_modules" / ".bin" / "vitest.cmd"
    vitest = vitest_win if vitest_win.exists() else bestaat / "node_modules" / ".bin" / "vitest"
    draai([str(vitest), "--run", "src/platform/client/browser-server"], core)
    print("coordinator-test geslaagd")

    draai(["corepack", "yarn", "workspace", "@actual-app/web", "build:browser"], bestaat)
    js = bestaat / "packages" / "desktop-client" / "build" / "static" / "js"
    bundels = sorted(js.glob("index.*.js"))
    if not bundels:
        raise SystemExit("Geen hoofdbundel gevonden na de build.")
    print(f"build klaar: {bundels[0].name} ({bundels[0].stat().st_size} bytes)")

    uitgerold = sorted((ROOT / "actual" / "webroot" / "static" / "js").glob("index.*.js"))
    if uitgerold:
        if uitgerold[0].name == bundels[0].name:
            print(f"IDENTIEK aan de uitgerolde bundel: {uitgerold[0].name}")
            return 0
        print(f"LET OP: uitgerold is {uitgerold[0].name}, "
              f"deze build geeft {bundels[0].name}. Controleer de vertalingen.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
