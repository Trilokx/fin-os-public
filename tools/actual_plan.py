# -*- coding: utf-8 -*-
"""Bouwt het toepassingsplan voor Actual uit de bestaande configuratie.

De deterministische Python-engine (src/finos) is de enige rekenmotor. Actual
krijgt het resultaat: categoriegroepen, subcategorieen, de categorie per
transactie, de gecorrigeerde openingsbalans en regels voor nieuwe transacties.

Waarom regels met een expliciete voorrang: Actual sorteert regels op
conditiescore en daarna op UUID, niet op onze prioriteit. Twee regels met
allebei 'matches' scoren gelijk. Actual past bovendien alle matchende regels
na elkaar toe, dus de LAATSTE wint. Waar dat tot een andere categorie leidt,
krijgt de winnaar stage 'post' zodat hij gegarandeerd als laatste loopt.
"""
import json
import os
import pathlib
import re
import sys

import pandas as pd

sys.path.insert(0, str(pathlib.Path('src').resolve()))
from finos import classify, config  # noqa: E402

ROOT = pathlib.Path('.')
PLAN = ROOT / '_audit' / 'actual-plan.json'

from finos.config import actualiseer  # noqa: E402


def lees_transacties():
    data = json.loads((ROOT / '_audit' / 'actual-tx.json').read_text(encoding='utf-8'))
    rijen = []
    for account in data['accounts']:
        for trans in data['transactions']:
            if trans['account'] != account['id']:
                continue
            rijen.append({
                'id': trans['id'],
                'account': account['name'],
                'datum': pd.to_datetime(trans['date']),
                'payee': trans.get('imported_payee') or '',
                'notes': trans.get('notes') or '',
                # De bestaande engine matcht op de ING-naamkolom. De bank-sync
                # zet die in imported_payee en stript alleen URL's eruit; de
                # uitzonderingen worden hieronder expliciet opgevangen.
                'tekst': trans.get('imported_payee') or '',
                # Alleen de bank-sync splitst de ING-naam over twee velden.
                'via_banksync': bool(trans.get('raw_synced_data')),
                'richting': 'Bij' if trans['amount'] > 0 else 'Af',
                'bedrag': trans['amount'] / 100,
                'is_openingsbalans': bool(trans.get('starting_balance_flag')),
            })
    return data, pd.DataFrame(rijen)


def main():
    data, df = lees_transacties()
    regels = config.load_rules()
    print(f'transacties: {len(df)} in {df["account"].nunique()} rekening(en) | regels: {len(regels)}')
    print(df.groupby('account').size().to_string())

    # 1. Classificatie met de bestaande engine, op de tegenpartij: dat is
    #    exact de kolom waarop het bestaande werkboek matcht.
    werk = df.assign(omschrijving=df['payee'])
    geclassificeerd = classify.classificeer(werk, regels).set_index(werk.index)

    # 1b. De bank-sync stript URL's uit de tegenpartij. Een patroon dat op de
    #     tegenpartij niet voorkomt maar wel in de ING-naam stond (ovpay.nl),
    #     hoort daarom op de mededelingen te matchen.
    #
    #     Belangrijk: dit geldt alleen voor regels die de bank-sync heeft
    #     gemaakt. Alleen daar is de ING-naam gesplitst. Een CSV-regel heeft
    #     de volledige naam in de tegenpartij, dus daar is geen terugval
    #     nodig. Zonder die beperking pakt een algemeen woord als 'aflossing'
    #     uit de mededeling een betaling die niets met de kaart te maken
    #     heeft (Rabo Direct financiering).
    extra_regels = []
    for _, regel in regels.iterrows():
        patroon = str(regel['patroon'])
        in_payee = df['payee'].str.contains(patroon, case=False, regex=True, na=False)
        in_notes = df['notes'].str.contains(patroon, case=False, regex=True, na=False)
        masker = (in_notes & ~in_payee & df['via_banksync']
                  & geclassificeerd['regel_bron'].eq('geen regel'))
        if regel['richting'] != '*':
            masker &= df['richting'].eq(regel['richting'])
        if not masker.any():
            continue
        geclassificeerd.loc[masker, 'categorie'] = str(regel['categorie']).strip()
        geclassificeerd.loc[masker, 'subcategorie'] = str(regel['subcategorie']).strip()
        geclassificeerd.loc[masker, 'type'] = str(regel['type']).strip()
        geclassificeerd.loc[masker, 'pot'] = str(regel['pot']).strip()
        geclassificeerd.loc[masker, 'meetellen'] = str(regel['meetellen']).strip()
        geclassificeerd.loc[masker, 'intern'] = str(regel['intern']).strip()
        geclassificeerd.loc[masker, 'regel_bron'] = f"notities {int(regel['prioriteit'])}: {patroon}"
        extra_regels.append((regel, int(masker.sum())))
    for regel, aantal in extra_regels:
        print(f"  mededelingen-regel: {regel['patroon']!r} -> "
              f"{regel['categorie']}/{regel['subcategorie']} ({aantal} transactie(s))")
    onbekend = geclassificeerd[geclassificeerd['regel_bron'].eq('geen regel')]
    print(f'\ngedekt door regels: {len(geclassificeerd) - len(onbekend)}/{len(df)}')
    for _, rij in onbekend.iterrows():
        print(f'  onbekend: {rij["bedrag"]:>10,.2f} {rij["tekst"][:60]!r}')

    # 2. Categorieen: hoofdcategorie -> subcategorieen.
    groepen = {}
    for _, regel in regels.iterrows():
        groepen.setdefault(regel['categorie'].strip(), set()).add(regel['subcategorie'].strip())
    for kat, sub in geclassificeerd[['categorie', 'subcategorie']].drop_duplicates().itertuples(index=False):
        groepen.setdefault(kat, set()).add(sub)

    # 3. Welke regels zijn functioneel? Overschaduwde regels overslaan, zodat
    #    Actual niet iets anders doet dan de configuratie.
    tekst = df['tekst'].str.lower()
    richting = df['richting']
    winnaar = geclassificeerd['regel_bron']
    nodig, overbodig = [], []
    for _, regel in regels.iterrows():
        try:
            masker = tekst.str.contains(regel['patroon'].lower(), regex=True, na=False)
        except re.error:
            overbodig.append((int(regel['prioriteit']), regel['patroon'], 'ongeldig patroon'))
            continue
        if regel['richting'] != '*':
            masker &= richting.eq(regel['richting'])
        bron = f"regel {int(regel['prioriteit'])}: {regel['patroon']}"
        if masker.any() and winnaar[masker].eq(bron).any():
            nodig.append(regel)
        else:
            overbodig.append((int(regel['prioriteit']), regel['patroon'],
                              'matcht niets' if not masker.any() else 'volledig overschaduwd'))

    print(f'\nregels nodig: {len(nodig)} | overbodig: {len(overbodig)}')




    # 4. Conflicten: transacties die door meerdere nodige regels verschillend
    #    geeindigd zouden worden. De winnaar krijgt expliciete voorrang.
    conflicten, voorrang = [], set()
    for _, rij in df.iterrows():
        treffers = []
        for regel in nodig:
            if regel['richting'] not in ('*', rij['richting']):
                continue
            try:
                if re.search(str(regel['patroon']), rij['tekst'], re.IGNORECASE):
                    treffers.append(regel)
            except re.error:
                continue
        if len(treffers) <= 1:
            continue
        treffers.sort(key=lambda r: int(r['prioriteit']))
        winnaar_regel = treffers[0]
        categorieen = {f"{t['categorie']} / {t['subcategorie']}" for t in treffers}
        voorrang.add(str(winnaar_regel['patroon']))
        if len(categorieen) > 1:
            conflicten.append({
                'transactie_id': rij['id'],
                'tekst': rij['tekst'][:80],
                'uitkomsten': sorted(categorieen),
                'winnaar': str(winnaar_regel['patroon']),
            })

    print(f'transacties met meerdere treffers: '
          f'{sum(1 for _, r in df.iterrows() if sum(1 for g in nodig if g["richting"] in ("*", r["richting"]) and re.search(str(g["patroon"]), r["tekst"], re.IGNORECASE)) > 1)}')
    print(f'echte categorieconflicten: {len(conflicten)}')
    for conflict in conflicten[:8]:
        print(f"  {conflict['tekst'][:50]!r} -> {conflict['uitkomsten']} winnaar {conflict['winnaar']!r}")
    print(f'regels met voorrang: {len(voorrang)} -> {sorted(voorrang)}')

    # 5. Plan wegschrijven.
    # Vertaal naar de vijf groepen van Actual en ontdubbel: meerdere oude
    # groepen kunnen op dezelfde nieuwe groep landen.
    groepen_actual: dict[str, set[str]] = {}
    for groep, subs in groepen.items():
        for sub in subs:
            nieuwe_groep, nieuwe_sub = actualiseer(groep, sub)
            groepen_actual.setdefault(nieuwe_groep, set()).add(nieuwe_sub)
    categorie_plan = [
        {'groep': groep, 'subcategorieen': sorted(subs)}
        for groep, subs in sorted(groepen_actual.items())
    ]
    regel_plan = [{
        'patroon': str(r['patroon']).lower(),
        'richting': str(r['richting']),
        'veld': 'imported_payee',
        'groep': actualiseer(r['categorie'], r['subcategorie'])[0],
        'subcategorie': actualiseer(r['categorie'], r['subcategorie'])[1],
        'prioriteit': int(r['prioriteit']),
        'stage': 'post' if str(r['patroon']) in voorrang else None,
    } for r in nodig]
    # Regels met een richting (Af/Bij) moeten die ook in Actual filteren.
    # Anders krijgt een Belastingdienst-teruggaaf (Bij) de uitgaande regel.
    gericht = sum(1 for r in regel_plan if r['richting'] in ('Af', 'Bij'))
    print(f'regels met richtingsfilter: {gericht}')
    # Regels die alleen via de mededelingen matchen (bank-sync stript de URL).
    for regel, _aantal in extra_regels:
        regel_plan.append({
            'patroon': str(regel['patroon']).lower(),
            'richting': str(regel['richting']),
            'veld': 'notes',
            'groep': actualiseer(regel['categorie'], regel['subcategorie'])[0],
            'subcategorie': actualiseer(regel['categorie'], regel['subcategorie'])[1],
            'prioriteit': int(regel['prioriteit']),
            'stage': None,
        })
    transactie_plan = [{
        'id': row['id'],
        'groep': actualiseer(row['categorie'], row['subcategorie'])[0],
        'subcategorie': actualiseer(row['categorie'], row['subcategorie'])[1],
        'bedrag': float(row['bedrag']),
    } for _, row in geclassificeerd.iterrows()]
    openingsbalans = geclassificeerd[geclassificeerd['is_openingsbalans']]
    # De openingsbalans is geen uitgave of inkomst: hij hoort in Actuals eigen
    # 'Starting Balances'. Anders zou hij de categorie 'Onbekend' vervuilen.
    for item in transactie_plan:
        if openingsbalans is not None and len(openingsbalans) and \
                item['id'] == openingsbalans.iloc[0]['id']:
            item['groep'] = 'Inkomen'
            item['subcategorie'] = 'Starting Balances'
    if len(openingsbalans):
        groepen.setdefault('Inkomen', set()).add('Starting Balances')
    doel_tekst = os.environ.get('FINOS_OPENINGSDOEL', '').strip().replace(',', '.')
    try:
        openingsdoel = float(doel_tekst) if doel_tekst else None
    except ValueError:
        openingsdoel = None
    plan = {
        'categorieen': categorie_plan,
        'regels': regel_plan,
        'transacties': transactie_plan,
        'openingsbalans': {
            'transaction_id': openingsbalans.iloc[0]['id'] if len(openingsbalans) else None,
            'huidig': float(openingsbalans.iloc[0]['bedrag']) if len(openingsbalans) else None,
            'doel': openingsdoel,
            'onderbouwing': (
                'Doel uit FINOS_OPENINGSDOEL; controle tegen de saldokolom van de export.'
                if openingsdoel is not None
                else 'Geen doel ingesteld; controle tegen de saldokolom van de export.'
            ),
        },
        'conflicten': conflicten,
        'onbekend': [{'id': r['id'], 'tekst': r['tekst'][:80], 'bedrag': float(r['bedrag'])}
                     for _, r in onbekend.iterrows()],
        'overbodige_regels': [{'prioriteit': p, 'patroon': s, 'reden': r}
                              for p, s, r in overbodig],
    }
    PLAN.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'\ncategoriegroepen: {len(categorie_plan)} | '
          f'subcategorieen: {sum(len(g["subcategorieen"]) for g in categorie_plan)} | '
          f'regels: {len(regel_plan)} | transacties: {len(transactie_plan)}')
    print(f'geschreven: {PLAN}')


if __name__ == '__main__':
    main()
