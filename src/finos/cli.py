# -*- coding: utf-8 -*-
"""Command-line interface: py -m finos <commando>."""

from __future__ import annotations

import argparse
import sys


def _toon(controle) -> None:
    print(controle.to_string(index=False))


def _run(_args) -> int:
    from .run import verwerk

    result = verwerk()
    print("Werkboek geschreven:", result["werkboek"])
    print()
    _toon(result["controle"])
    print()
    pos = result["positie"]
    print("Positie per", pos["peildatum"])
    print('  Betaalrekening   ', pos['betaalrekening'])
    print('  Spaargeld        ', pos['spaargeld'])
    creditcard = pos.get('creditcard_openstaand')
    print(
        '  Creditcard schuld ',
        'Onbekend: bevestigd saldo ontbreekt'
        if creditcard is None
        else f'{creditcard:.2f}',
    )
    # Deze CLI-positie komt uit de CSV-exportperiode, niet uit de live
    # administratie. Het resterende bestedingsbudget staat in het werkboek en
    # op de pagina Overzicht, op basis van de bevestigde verplichtingen en
    # reserveringen. Hier dus geen hardcoded 'onbekend' meer.
    print('  Vrij besteedbaar   zie werkboek en Overzicht')
    return 1 if result['controle']['status'].eq('Actie').any() else 0


def _review(_args) -> int:
    from .run import verwerk

    result = verwerk(publiceren=False)
    onbekend = result["onbekend"]
    print(f"Onbekende regels: {len(onbekend)}")
    if len(onbekend):
        print(onbekend.head(80).to_string(index=False))
    return 0


def _check(_args) -> int:
    from .run import verwerk

    result = verwerk(publiceren=False)
    _toon(result["controle"])
    acties = result["controle"][result["controle"]["status"] == "Actie"]
    reviews = result["controle"][result["controle"]["status"] == "Review"]
    if len(reviews):
        print(f"\n{len(reviews)} review(s) staan open, maar blokkeren de controle niet.")
    if len(acties):
        print(f"\n{len(acties)} controle(s) vragen actie.")
        return 1
    print("\nAlle controles zijn in orde.")
    return 0


def bouw_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="finos", description="Fin OS-werkboek - deterministische maandverwerking")
    sub = parser.add_subparsers(dest="commando", required=True)
    sub.add_parser("run", help="Verwerk de inputbestanden en bouw het werkboek")
    sub.add_parser("review", help="Toon regels zonder categorieregel")
    sub.add_parser("check", help="Draai alleen de datacontroles")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = bouw_parser().parse_args(argv if argv is not None else sys.argv[1:])
    try:
        return {"run": _run, "review": _review, "check": _check}[args.commando](args)
    except (ValueError, FileNotFoundError, PermissionError) as fout:
        print(f'Verwerking gestopt: {fout}', file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
