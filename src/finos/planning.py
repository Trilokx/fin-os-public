"""Date-driven planning; incomplete facts never become zero balances."""

from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation
import json

import pandas as pd

from . import config


FILES = ('saldi', 'allocaties', 'doelen', 'vermogen', 'verplichtingen')


def cent(value):
    if value is None or str(value).strip() == '':
        return None
    text = str(value).strip()
    if ',' in text:
        text = text.replace('.', '').replace(',', '.')
    try:
        number = Decimal(text)
        if not number.is_finite() or number * 100 != (number * 100).to_integral_value():
            raise ValueError('Bedrag moet eindig zijn met maximaal twee decimalen')
        return int(number * 100)
    except InvalidOperation as exc:
        raise ValueError(f'Ongeldig bedrag: {value!r}') from exc


def datum(value):
    return date.fromisoformat(str(value))


def maanden(start, aantal, dag=None):
    index = start.year * 12 + start.month - 1 + aantal
    year, month = divmod(index, 12)
    month += 1
    return date(year, month, min(dag or start.day, monthrange(year, month)[1]))


def laad():
    with (config.CONFIG_DIR / 'planning.json').open(encoding='utf-8-sig') as handle:
        data = {'instellingen': json.load(handle)}
    for key in FILES:
        data[key] = config._read_csv(config.CONFIG_DIR / f'{key}.csv')
        if not data[key]['bevestigd'].isin(['Ja', 'Nee', 'Inactief']).all():
            raise ValueError(f'{key}: bevestigd moet Ja, Nee of Inactief zijn')
    for key in ('verplichtingen', 'allocaties'):
        if data[key]['id'].duplicated().any():
            raise ValueError(f'{key}: dubbele id')
    for key, column in (('doelen', 'pot'), ('vermogen', 'post')):
        if data[key][column].duplicated().any():
            raise ValueError(f'{key}: dubbele {column}')
    return data


def dekking(g, rekening, start, einde):
    rows = g[g['rekening'].eq(rekening)]
    if not {'export_van', 'export_tot'} <= set(rows.columns):
        return False
    periods = rows[['export_van', 'export_tot']].drop_duplicates().dropna()
    cursor = start
    for r in periods.sort_values('export_van').itertuples():
        a, b = datum(r.export_van), datum(r.export_tot)
        if a > cursor:
            break
        if b >= cursor:
            cursor = b + timedelta(days=1)
    return cursor > einde


def bouw(g, settings, data=None):
    data = laad() if data is None else data
    opts = data['instellingen']
    asof = datum(opts.get('peildatum') or g['datum'].max().date())
    horizon = maanden(asof, 12)
    salary_day = int(settings.get('salarisdag'))
    if not 1 <= salary_day <= 31:
        raise ValueError('Salarisdag moet tussen 1 en 31 liggen')
    next_salary = date(asof.year, asof.month, min(salary_day, monthrange(asof.year, asof.month)[1]))
    if next_salary <= asof:
        next_salary = maanden(next_salary, 1, salary_day)
    blocks, inputs, balances = [], [], []

    def ontbreekt(file, field, text, blokkeer=True):
        inputs.append((file, field, text))
        if blokkeer:
            blocks.append(text)

    accounts = config.load_accounts()
    declared = set(accounts.rekening)
    if not set(g.rekening) <= declared:
        ontbreekt('rekeningen.csv', 'rekening', 'Registreer nieuwe rekeningen voordat het betaalplan wordt gebruikt.')
    amounts = {}
    observations = data['saldi']
    if observations[['rekening', 'datum']].duplicated().any():
        raise ValueError('Dubbele saldoverklaring voor rekening en datum')
    if not set(observations.rekening) <= declared:
        raise ValueError('Saldoverklaring voor onbekende rekening')
    for a in accounts.itertuples():
        rows = g[g.rekening.eq(a.rekening) & g.datum.le(pd.Timestamp(asof))]
        known = observations[observations.rekening.eq(a.rekening) & observations.bevestigd.eq('Ja')]
        amount, at = None, None
        if not known.empty:
            known = known.assign(_datum=known.datum.map(datum))
            known = known[known._datum.le(asof)].sort_values('_datum')
            if not known.empty:
                r = known.iloc[-1]
                at, amount = r['_datum'], cent(r['saldo'])
                if amount is None:
                    raise ValueError(f'Bevestigd saldo ontbreekt: {a.naam}')
        elif a.soort != 'creditcard' and not rows.empty:
            r = rows.sort_values(['datum', 'dagvolgorde'], ascending=[True, False]).iloc[-1]
            at, amount = r.datum.date(), int(r.saldo_cent)
        if at is not None and at < asof:
            if dekking(g, a.rekening, at + timedelta(days=1), asof):
                amount += int(rows.loc[rows.datum.gt(pd.Timestamp(at)), 'signed_cent'].sum())
            else:
                amount = None
        if amount is None:
            ontbreekt('saldi.csv', a.rekening, f'Bevestig saldo en dekking t/m {asof}: {a.naam}.')
        else:
            amounts[a.rekening] = amount
        balances.append((a.naam, a.soort, None if amount is None else amount / 100, str(asof), 'Ontbreekt' if amount is None else 'Bekend'))
    bank_ids = set(accounts.loc[accounts.soort.isin(['betaal', 'spaar']), 'rekening'])
    card_ids = set(accounts.loc[accounts.soort.eq('creditcard'), 'rekening'])
    liquid = sum(amounts[k] for k in bank_ids) if bank_ids <= amounts.keys() else None
    card = -sum(amounts[k] for k in card_ids) if card_ids <= amounts.keys() else None

    events = []
    zonder_dag: list[tuple[str, float]] = []
    for r in data['verplichtingen'].itertuples():
        if r.bevestigd == 'Inactief':
            continue
        if r.bevestigd != 'Ja' or cent(r.bedrag) is None:
            ontbreekt('verplichtingen.csv', r.id, f'Bevestig het bedrag: {r.omschrijving}.')
            continue
        amount = cent(r.bedrag)
        if amount < 0:
            raise ValueError('Verplichting moet een niet-negatief bedrag hebben')
        if not str(r.volgende_datum).strip():
            # Bedrag en bestaan zijn bevestigd, alleen de kalenderdag nog niet.
            # Dat mag niet als 'te bevestigen' blijven staan, maar er mag ook
            # geen verzonnen datum in de prognose belanden. Daarom telt het
            # bedrag mee als vaste last en blijft de dag leeg.
            zonder_dag.append((r.omschrijving, amount / 100))
            continue
        start = datum(r.volgende_datum)
        interval = int(r.interval_maanden)
        if interval < 0 or str(interval) != str(r.interval_maanden):
            raise ValueError('interval_maanden moet een geheel getal >= 0 zijn')
        if start <= asof:
            ontbreekt('verplichtingen.csv', r.id, f'Verwerk of verplaats achterstallige verplichting: {r.omschrijving}.')
            continue
        n = 0
        while True:
            due = maanden(start, n * interval)
            if due > horizon:
                break
            events.append((due, -amount, r.omschrijving, 'Verplichting', r.pot))
            if interval == 0:
                break
            n += 1
    if opts.get('verplichtingen_volledig') is not True:
        ontbreekt('planning.json', 'verplichtingen_volledig', 'Bevestig dat alle komende verplichtingen zijn opgenomen.')

    allocations = {p: 0 for p in data['doelen'].pot}
    for r in data['allocaties'].itertuples():
        if r.bevestigd == 'Inactief':
            continue
        if r.pot not in allocations:
            raise ValueError(f'Onbekende pot: {r.pot}')
        if r.bevestigd != 'Ja':
            ontbreekt('allocaties.csv', r.id, f'Bevestig potboeking: {r.id}.')
            continue
        value = cent(r.bedrag)
        if value is None:
            raise ValueError('Bevestigde potboeking zonder bedrag')
        if datum(r.datum) <= asof:
            allocations[r.pot] += value
    if any(v < 0 for v in allocations.values()):
        raise ValueError('Negatieve potstand: controleer potboekingen')
    reserved = sum(allocations.values())
    if liquid is not None and reserved > max(0, liquid):
        ontbreekt('allocaties.csv', 'bedrag', 'Potten bevatten meer geld dan de beschikbare liquide middelen.')
    if opts.get('allocaties_volledig') is not True:
        ontbreekt('planning.json', 'allocaties_volledig', 'Bevestig de volledige potverdeling, inclusief expliciete nulstanden.')
    spending = cent(opts.get('leefgeld_tot_salaris'))
    margin = cent(opts.get('operationele_marge'))
    for field, value in [('leefgeld_tot_salaris', spending), ('operationele_marge', margin)]:
        if value is None:
            ontbreekt('planning.json', field, f'Vul {field} in (nul is toegestaan).')
        elif value < 0:
            raise ValueError(f'{field} moet niet-negatief zijn')
    if opts.get('inkomen_bevestigd') is not True:
        ontbreekt('planning.json', 'inkomen_bevestigd', 'Bevestig verwacht salarisbedrag en salarisdag.')
    if card is not None and card > 0:
        day = opts.get('creditcard_betaaldag')
        if not isinstance(day, int) or not 1 <= day <= 31:
            ontbreekt('planning.json', 'creditcard_betaaldag', 'Vul de betaaldag van de huidige kaartschuld in.')
        else:
            due = date(asof.year, asof.month, min(day, monthrange(asof.year, asof.month)[1]))
            if due <= asof:
                due = maanden(due, 1, day)
            events.append((due, -card, 'Huidige creditcardschuld', 'Creditcard', ''))

    # Potfinanciering en dezelfde geplande betaling worden nooit dubbel gereserveerd.
    pot_available = allocations.copy()
    obligations = 0
    for due, value, _, kind, pot in sorted(events):
        if kind != 'Verplichting' or due > next_salary:
            continue
        funded = min(-value, pot_available.get(pot, 0))
        pot_available[pot] = pot_available.get(pot, 0) - funded
        obligations += -value - funded
    free = None
    if not blocks:
        free = liquid - reserved - max(0, card) - obligations - spending - margin

    goals = []
    space = cent(engine_room(settings, data['verplichtingen']))
    available = max(0, space) if not blocks else 0
    for r in data['doelen'].assign(_prio=pd.to_numeric(data['doelen'].prioriteit, errors='raise')).sort_values('_prio').itertuples():
        current = allocations[r.pot]
        target = cent(r.doel)
        plan = cent(r.inleg_pm)
        if plan is None or plan < 0 or (target is not None and target < 0):
            raise ValueError(f'Ongeldige doelbedragen: {r.pot}')
        required, advice = None, 0
        status = 'Te bevestigen' if r.bevestigd != 'Ja' else 'Geen deadline'
        remaining = max(0, target - current) if target is not None else None
        if r.deadline:
            end = datum(r.deadline)
            moments, d = 0, next_salary
            while d <= end:
                moments += 1
                d = maanden(d, 1, salary_day)
            required = ((remaining + moments - 1) // moments) if remaining is not None and moments else None
            if r.bevestigd == 'Ja':
                status = 'Deadline verstreken' if not moments and remaining else ('Op schema' if required is not None and plan >= required else 'Inleg te laag')
        if r.bevestigd == 'Ja':
            if remaining == 0:
                status = 'Doel bereikt'
            elif remaining is not None:
                advice = min(available, remaining, max(plan, required or 0))
                available -= advice
        else:
            ontbreekt('doelen.csv', r.pot, f'Bevestig doel en inleg: {r.pot}.', blokkeer=False)
        goals.append((r.pot, None if target is None else target / 100, current / 100, r.deadline,
                      None if required is None else required / 100, plan / 100, advice / 100, status))

    salary = cent(settings.get('netto_salaris'))
    d = next_salary
    while d <= horizon:
        events.append((d, salary, 'Verwacht salaris', 'Inkomen', ''))
        d = maanden(d, 1, salary_day)
    if spending is not None:
        days = (next_salary - asof).days
        for i in range(days):
            amount = spending // days + (1 if i < spending % days else 0)
            events.append((asof + timedelta(days=i + 1), -amount, 'Leefgeld restant cyclus', 'Leefgeld', ''))
    monthly = cent(sum(settings.get(k) for k in ('leefgeld_boodschappen', 'leefgeld_vervoer', 'leefgeld_verzorging', 'leefgeld_sociaal')))
    d = next_salary
    while d < horizon:
        end = maanden(d, 1, salary_day)
        days = (end - d).days
        for i in range(days):
            when = d + timedelta(days=i + 1)
            if when <= horizon:
                events.append((when, -(monthly // days + (i < monthly % days)), 'Leefgeld volgende cyclus', 'Leefgeld', ''))
        d = end
    projected, running = [], liquid
    for due, delta, desc, kind, pot in sorted(events, key=lambda e: (e[0], e[1])):
        if running is not None:
            running += delta
        projected.append((str(due), delta / 100, None if blocks or running is None else running / 100, desc))

    asset_total, missing_assets = 0, False
    for r in data['vermogen'].itertuples():
        if r.bevestigd == 'Inactief':
            continue
        if r.soort not in ('Bezitting', 'Schuld'):
            raise ValueError(f'Onbekende balanssoort: {r.soort}')
        value = cent(r.waarde)
        # Een waardering is geen dagelijkse mutatie: een pensioenstand of een
        # hypotheek wordt af en toe vastgesteld. Elk cijfer dat op of voor de
        # peildatum is bevestigd telt mee, en de datum waarop het is vastgesteld
        # staat in de balanstabel zodat zichtbaar blijft hoe oud het is.
        valid = (
            r.bevestigd == 'Ja'
            and value is not None
            and bool(r.peildatum)
            and datum(r.peildatum) <= asof
        )
        if valid:
            if value < 0:
                raise ValueError('Balansposten moeten positief zijn; soort bepaalt het teken')
            asset_total += value if r.soort == 'Bezitting' else -value
        else:
            missing_assets = True
            ontbreekt('vermogen.csv', r.post, f'Vul een waarde met peildatum t/m {asof} in: {r.post}.', blokkeer=False)
        balances.append((r.post, r.soort, value / 100 if valid else None, r.peildatum, 'Bekend' if valid else 'Ontbreekt'))
    networth = None
    if opts.get('vermogen_volledig') is True and not missing_assets and liquid is not None and card is not None:
        networth = (liquid - card + asset_total) / 100
    else:
        ontbreekt('planning.json', 'vermogen_volledig', 'Bevestig volledige balans op dezelfde peildatum.', blokkeer=False)
    return {
        'status': 'Compleet' if not blocks else 'Invoer nodig', 'blokkades': blocks,
        'peildatum': str(asof), 'volgend_salaris': str(next_salary),
        'vrij_besteedbaar': None if free is None else free / 100,
        'creditcard_schuld': None if card is None else card / 100,
        'gereserveerd': reserved / 100 if opts.get('allocaties_volledig') is True else None,
        'verplichtingen': pd.DataFrame([(desc, str(due), -value / 100, kind) for due, value, desc, kind, pot in sorted(events) if kind in ('Verplichting', 'Creditcard')], columns=['omschrijving', 'datum', 'bedrag', 'soort']),
        'verplichtingen_zonder_dag': pd.DataFrame(
            zonder_dag, columns=['omschrijving', 'bedrag']
        ),
        'prognose': pd.DataFrame(projected, columns=['datum', 'mutatie', 'saldo', 'omschrijving']),
        'doelen': pd.DataFrame(goals, columns=['pot', 'doel', 'huidig', 'deadline', 'benodigd_pm', 'inleg', 'advies', 'status']),
        'balans': pd.DataFrame(balances, columns=['post', 'soort', 'waarde', 'peildatum', 'status']),
        'netto_vermogen': networth,
        'invoer': pd.DataFrame(inputs, columns=['bestand', 'veld', 'actie']),
    }


def engine_room(settings, verplichtingen):
    vast = 0
    for r in verplichtingen.itertuples():
        if r.bevestigd == 'Ja' and int(r.interval_maanden) > 0:
            vast += cent(r.bedrag) / int(r.interval_maanden)
    leef = sum(settings.get(k) for k in ('leefgeld_boodschappen', 'leefgeld_vervoer', 'leefgeld_verzorging', 'leefgeld_sociaal'))
    return round(settings.get('netto_salaris') - vast / 100 - leef, 2)
