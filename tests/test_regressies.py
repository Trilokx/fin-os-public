import stat as stat_module
import sys as sys_module
from pathlib import Path

import openpyxl
import pandas as pd
import pytest

from finos import classify, config, engine, ingest, ledger, quality, run

sys_module.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import backup_maak  # noqa: E402
import backup_retentie  # noqa: E402


@pytest.fixture(scope='module')
def bronnen():
    if not list(Path('input').glob('*.csv')) or config.CONFIG_DIR.name == 'voorbeeld':
        pytest.skip('Vraagt de eigen bankexports en configuratie (niet in de repository)')
    return ingest.lees_map()


def boek(bronnen):
    return ledger.bouw_grootboek(bronnen, config.load_rules())


def export(tmp_path, rows, name='bank.csv'):
    columns = ['Datum', 'Naam / Omschrijving', 'Rekening', 'Tegenrekening',
               'Af Bij', 'Bedrag (EUR)', 'Mutatiesoort', 'Mededelingen', 'Saldo na mutatie']
    path = tmp_path / name
    pd.DataFrame(rows, columns=columns).to_csv(path, sep=';', index=False)
    return ingest.lees_bestand(path)


def row(datum='20270102', bedrag='10,00', saldo='90,00', naam='Winkel', richting='Af'):
    return [datum, naam, 'rekening-a', '', richting, bedrag, 'Betaalautomaat', '', saldo]


def test_herimport_verandert_niets(bronnen):
    eerste, tweede = boek(bronnen), boek(bronnen + bronnen)
    assert len(eerste) == len(tweede) == 1043
    assert eerste.transactie_id.tolist() == tweede.transactie_id.tolist()
    pd.testing.assert_frame_equal(ledger.maandoverzicht(eerste), ledger.maandoverzicht(tweede))
    assert tweede.attrs['duplicaten'] == 1043


def test_overlap_en_nieuwe_maand_stabiele_ids(tmp_path):
    oud = export(tmp_path, [row('20261231', saldo='90,00')], 'oud.csv')
    nieuw = export(tmp_path, [row('20270102', saldo='80,00'), row('20261231', saldo='90,00')], 'nieuw.csv')
    samen = boek([oud, nieuw])
    assert len(samen) == 2
    assert set(boek([oud]).transactie_id) <= set(samen.transactie_id)
    assert quality.reconciliatie_betaalrekening(samen)['breuken'] == 0
    assert quality.reconciliatie_betaalrekening(samen)['eindsaldo'] == 80


def test_disjuncte_maanden_reconciliatie(tmp_path):
    a = export(tmp_path, [row('20261231', saldo='90,00')], 'a.csv')
    b = export(tmp_path, [row('20270102', saldo='80,00')], 'b.csv')
    assert quality.reconciliatie_betaalrekening(boek([b, a]))['breuken'] == 0


def test_echte_identieke_aankopen_blijven(tmp_path):
    a = export(tmp_path, [row(saldo='80,00'), row(saldo='90,00')])
    assert len(boek([a, a])) == 2
    assert quality.reconciliatie_betaalrekening(boek([a]))['breuken'] == 0


def test_identieke_kaartregels_behouden_met_multipliciteit(tmp_path):
    path = tmp_path / 'Creditcard_123_2026.csv'
    data = pd.DataFrame([['2026-09-01', 'Winkel', 'Af', '10,00', 'Kaart', '123', '']] * 2,
                        columns=['Datum', 'Naam / Omschrijving', 'Af Bij', 'Bedrag (EUR)', 'Mutatiesoort', 'Kaartnummer', 'Mededelingen'])
    data.to_csv(path, sep=';', index=False)
    a = ingest.lees_bestand(path)
    assert len(boek([a, a])) == 2


def test_tegenstrijdige_overlap_stopt(tmp_path):
    a = export(tmp_path, [row()], 'a.csv')
    b = export(tmp_path, [row(naam='Anders')], 'b.csv')
    with pytest.raises(ValueError, match='Tegenstrijdige overlap'):
        boek([a, b])


@pytest.mark.parametrize('kwargs', [dict(datum='fout'), dict(bedrag='abc'), dict(bedrag='1.23'), dict(richting='?'), dict(saldo='')])
def test_ongeldige_bron_stopt(tmp_path, kwargs):
    with pytest.raises(ValueError):
        export(tmp_path, [row(**kwargs)])


def test_vreemde_valuta_stopt(tmp_path):
    """Een niet-euro bedrag mag nooit stil als euro worden opgeteld."""
    kolommen = ['Datum', 'Omschrijving', 'Rekening', 'Rekening naam', 'Tegenrekening',
                'Af Bij', 'Bedrag', 'Valuta', 'Mutatiesoort', 'Mededelingen',
                'Saldo na mutatie']
    path = tmp_path / 'Alle_spaarrekeningen_2026.csv'
    pd.DataFrame(
        [['2026-09-01', 'Storting', 'A 1-2', 'Oranje Spaarrekening', 'NL01XXXX',
          'Bij', '10,00', 'USD', 'Overschrijving', '', '110,00']],
        columns=kolommen,
    ).to_csv(path, sep=';', index=False)
    with pytest.raises(ValueError, match='andere valuta dan EUR'):
        ingest.lees_bestand(path)


def test_euro_in_de_spaarkolom_blijft_werken(tmp_path):
    """Dezelfde route met EUR moet gewoon doorlopen."""
    kolommen = ['Datum', 'Omschrijving', 'Rekening', 'Rekening naam', 'Tegenrekening',
                'Af Bij', 'Bedrag', 'Valuta', 'Mutatiesoort', 'Mededelingen',
                'Saldo na mutatie']
    path = tmp_path / 'Alle_spaarrekeningen_2026.csv'
    pd.DataFrame(
        [['2026-09-01', 'Storting', 'A 1-2', 'Oranje Spaarrekening', 'NL01XXXX',
          'Bij', '10,00', 'eur', 'Overschrijving', '', '110,00']],
        columns=kolommen,
    ).to_csv(path, sep=';', index=False)
    _, uit = ingest.lees_bestand(path)
    assert uit.valuta.tolist() == ['EUR']
    assert uit.bedrag.tolist() == [10.0]


def test_meer_dan_vijfduizend_regels_blijven_compleet(tmp_path):
    """Geen stap in de pijplijn kapt de administratie af op 1.000 of 5.000 regels.

    De hoofdrekening heeft er in het echt 5.234. Deze test bouwt er 6.000 met
    elk een uniek bedrag, zodat ontdubbeling ze niet kan verbergen.
    """
    aantal = 6000
    saldo = 1_000_000.0
    rijen = []
    for i in range(aantal):
        bedrag = 10 + i / 100
        saldo -= bedrag
        rijen.append(row(
            '20270102',
            bedrag=f'{bedrag:.2f}'.replace('.', ','),
            saldo=f'{saldo:.2f}'.replace('.', ','),
            naam=f'Winkel {i}',
        ))
    a = export(tmp_path, rijen, 'groot.csv')
    assert len(boek([a])) == aantal


def test_opruimen_met_alleen_lezen_bestand(tmp_path):
    """Windows weigert een alleen-lezen bestand te verwijderen.

    Een back-up bevat een kopie van `actual/.env` en die kan de alleen-lezen
    vlag dragen. Zonder deze afhandeling stopt de dagelijkse keten bij het
    opruimen van oude herstelpunten.
    """
    map_ = tmp_path / 'backup-20260101-000000'
    map_.mkdir()
    bestand = map_ / '.env'
    bestand.write_text('ACTUAL_SESSION_TOKEN=voorbeeld', encoding='utf-8')
    bestand.chmod(stat_module.S_IREAD)  # alleen-lezen
    backup_retentie.verwijder_map(map_)
    assert not map_.exists()


def test_hernoemen_probeert_opnieuw_en_ruimt_op(tmp_path, monkeypatch):
    """Windows vergrendelt een map soms even; dan mag de keten niet stoppen.

    Bij blijvende vergrendeling hoort de tijdelijke map opgeruimd te worden,
    zodat de volgende run niet tegen een half herstelpunt aanloopt.
    """
    tijdelijke = tmp_path / '.backup-20260101-000000.tmp'
    tijdelijke.mkdir()
    (tijdelijke / 'x.txt').write_text('x', encoding='utf-8')
    doel = tmp_path / 'backup-20260101-000000'

    monkeypatch.setattr(backup_maak.time, 'sleep', lambda _seconden: None)
    pogingen = {'aantal': 0}

    def vergrendeld(self, andere_naam):
        pogingen['aantal'] += 1
        raise PermissionError(5, 'vergrendeld door een ander proces')

    monkeypatch.setattr(Path, 'rename', vergrendeld)
    with pytest.raises(PermissionError):
        backup_maak.hernoem(tijdelijke, doel)

    assert pogingen['aantal'] == backup_maak.POGINGEN
    assert not tijdelijke.exists()
    assert not doel.exists()


def test_nieuwe_merchant_telt_mee_en_vraagt_review(tmp_path):
    g = boek([export(tmp_path, [row(naam='Nooit eerder gezien')])])
    assert g.meetellen.iloc[0] == 'Ja'
    assert len(quality.onbekende_regels(g)) == 1
    assert ledger.maandoverzicht(g).uitgaven.iloc[0] == 10


def test_refund_verlaagt_categorie_en_maand(tmp_path):
    g = boek([export(tmp_path, [row('20270103', bedrag='4,00', saldo='94,00', richting='Bij'), row()])])
    assert ledger.maandoverzicht(g).uitgaven.iloc[0] == 6
    assert ledger.categorie_maand(g).loc['Overig/onbekend', '2027-01'] == 6


def test_saldobreuk_wordt_actie(tmp_path):
    g = boek([export(tmp_path, [row('20270103', saldo='70,00'), row()])])
    assert quality.reconciliatie_betaalrekening(g)['breuken'] == 1


def test_onvoldoende_spaargeld_geen_fictieve_buffer(bronnen):
    g = boek(bronnen)
    g.loc[g.bron.eq('spaar'), 'saldo_na'] = 0
    g.loc[g.bron.eq('spaar'), 'saldo_cent'] = 0
    p = engine.huidige_positie(g, config.load_settings())
    assert p['noodbuffer_beschermd'] == 0
    assert p['vrij_besteedbaar'] is None


def test_config_typefout_stopt():
    with pytest.raises(ValueError):
        config._to_float('ongeveer 100')


def test_extra_csv_scheidingsteken_stopt(tmp_path):
    path = tmp_path / 'config.csv'
    path.write_text('a;b\n1;2;3\n', encoding='utf-8')
    with pytest.raises(ValueError, match='CSV-kolommen'):
        config._read_csv(path)


def test_publicatie_bewaart_vorig_werkboek_bij_saldobreuk(tmp_path, monkeypatch):
    bron = export(tmp_path, [row('20270103', saldo='70,00'), row()])
    monkeypatch.setattr(config, 'OUTPUT_DIR', tmp_path / 'output')
    config.OUTPUT_DIR.mkdir()
    pad = config.OUTPUT_DIR / 'Financieel-OS.xlsx'
    pad.write_bytes(b'vorige versie')
    with pytest.raises(ValueError, match='Publicatie gestopt'):
        run.verwerk([bron])
    assert pad.read_bytes() == b'vorige versie'


def test_centnauwkeurige_som(tmp_path):
    g = boek([export(tmp_path, [row('20270103', bedrag='0,20', saldo='99,70'), row(bedrag='0,10', saldo='99,90')])])
    assert ledger.maandoverzicht(g).uitgaven.iloc[0] == 0.30
    assert quality.reconciliatie_betaalrekening(g)['breuken'] == 0


def test_check_schrijft_niets(tmp_path, monkeypatch, bronnen):
    monkeypatch.setattr(config, 'OUTPUT_DIR', tmp_path / 'output')
    monkeypatch.setattr(config, 'AUDIT_DIR', tmp_path / 'audit')
    result = run.verwerk(bronnen, publiceren=False)
    assert not config.OUTPUT_DIR.exists()
    assert not config.AUDIT_DIR.exists()
    assert not result['controle'].status.eq('Actie').any()
    assert result['controle'].status.eq('Review').any()


def test_werkboek_maandkolommen_en_onbekend(tmp_path, monkeypatch, bronnen):
    monkeypatch.setattr(config, 'OUTPUT_DIR', tmp_path / 'output')
    monkeypatch.setattr(config, 'AUDIT_DIR', tmp_path / 'audit')
    result = run.verwerk(bronnen)
    wb = openpyxl.load_workbook(result['werkboek'])
    ws = wb['Maandplan']
    kop = next(r[0].row for r in ws if r[0].value == 'UITGAVEN PER CATEGORIE PER MAAND') + 1
    labels = [c.value for c in ws[kop]]
    for r in ws.iter_rows(min_row=kop + 1):
        categorie = r[0].value
        if categorie not in result['categorie_tabel'].index:
            continue
        for i, label in enumerate(labels[1:], 1):
            if label is None:
                continue
            key = 'ytd' if label == 'Totaal periode' else label
            assert r[i].value == pytest.approx(result['categorie_tabel'].loc[categorie, key])
    assert len(wb['Transacties'].tables) == 1
    overzicht = {r[0].value: r[1].value for r in wb['Overzicht'] if len(r) > 1}
    assert overzicht['Vrij besteedbaar'] == 'Onbekend'
    # De kaartschuld komt uit het bevestigde saldo in config/saldi.csv: een bedrag, nooit leeg.
    assert isinstance(overzicht['Creditcardschuld'], (int, float))
