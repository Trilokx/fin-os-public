import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { plusMaanden } from '../src/domein/datum';
import { herkenTerugkerend, naamSleutel } from '../src/domein/terugkerend';
import type { Transaction } from '../src/domein/types';
import { boeking, wereld } from './hulp';

const VANDAAG = '2026-10-01';
const maanden = (n: number, tot = '2026-09') => Array.from({ length: n }, (_, i) => plusMaanden(tot, i - n + 1));

const incasso = (datum: string, bedrag: number, incassant: string, naam: string, machtiging = 'M-1', extra = {}) =>
  boeking('hoofd', datum, -bedrag, {
    imported_payee: naam,
    category: 'c-huur',
    notes: `Naam: ${naam} Omschrijving: Termijn Machtiging ID: ${machtiging} Incassant ID: ${incassant} Doorlopende incasso`,
    ...extra,
  });
const kaart = (datum: string, bedrag: number, naam: string) =>
  boeking('kaart', datum, -bedrag, { imported_payee: naam, category: 'c-eten' });

function herken(tx: Transaction[], oordelen = new Map<string, 'bevestigd' | 'genegeerd'>()) {
  return herkenTerugkerend(new Boek(wereld(tx), VANDAAG), oordelen);
}

describe('sparen', () => {
  it('telt een vaste inleg op sparen apart, niet als vaste uitgave', () => {
    const t = herken(
      maanden(6).map((m) =>
        boeking('hoofd', `${m}-26`, -25_000, {
          category: 'c-sparen',
          imported_payee: 'Pensioenfonds',
          notes: 'Machtiging ID: P-1 Incassant ID: NL77ZZZ0077',
        }),
      ),
    );
    expect(t.reeksen[0]).toMatchObject({ sparen: true, abonnement: false });
    expect(t.totalen).toMatchObject({ uitPerMaand: 0, sparenPerMaand: 25_000 });
  });
});

describe('naam als sleutel', () => {
  it('neemt het eerste woord, behalve een algemeen woord', () => {
    expect(naamSleutel('Chatgpt Subscr Dublin')).toBe('chatgpt');
    expect(naamSleutel('Chatgpt Subscr San Francisco')).toBe('chatgpt');
    expect(naamSleutel('Stichting Dierenlot')).toBe('stichting dierenlot');
    expect(naamSleutel('NS')).toBe('ns');
  });
});

describe('terugkerend', () => {
  it('herkent een maandelijkse incasso met bedrag, dag en volgende datum', () => {
    const t = herken(maanden(8).map((m) => incasso(`${m}-27`, 15_235, 'NL12ZZZ0012', 'Verzekeraar')));
    expect(t.reeksen).toHaveLength(1);
    expect(t.reeksen[0]).toMatchObject({
      sleutel: 'inc:uit:NL12ZZZ0012:M-1',
      naam: 'Verzekeraar',
      richting: 'uit',
      ritme: 'maand',
      bedrag: 15_235,
      vast: true,
      dag: 27,
      laatste: '2026-09-27',
      volgende: '2026-10-27',
      status: 'actief',
      herkend: 'incasso',
      perMaand: 15_235,
    });
    expect(t.komend).toEqual([
      {
        datum: '2026-10-27',
        sleutel: 'inc:uit:NL12ZZZ0012:M-1',
        naam: 'Verzekeraar',
        logo: null,
        categorie: 'Huur',
        bedrag: -15_235,
        gemist: false,
      },
    ]);
    expect(t.totalen.uitPerMaand).toBe(15_235);
  });

  it('houdt twee machtigingen bij dezelfde incassant uit elkaar', () => {
    const t = herken([
      ...maanden(6).map((m) => incasso(`${m}-05`, 2_000, 'NL99ZZZ0099', 'Telecom', 'A')),
      ...maanden(6).map((m) => incasso(`${m}-06`, 3_500, 'NL99ZZZ0099', 'Telecom', 'B')),
    ]);
    expect(t.reeksen.map((r) => r.bedrag).sort()).toEqual([2_000, 3_500]);
  });

  it('splitst abonnementen onder één naam op bedrag en herkent ze als abonnement', () => {
    const t = herken([
      ...maanden(6).map((m) => kaart(`${m}-03`, 999, 'APPLE.COM/BILL')),
      ...maanden(6).map((m) => kaart(`${m}-14`, 299, 'APPLE.COM/BILL')),
    ]);
    expect(t.reeksen).toHaveLength(2);
    expect(t.reeksen.every((r) => r.abonnement && r.herkend === 'naam')).toBe(true);
    expect(new Set(t.reeksen.map((r) => r.sleutel)).size).toBe(2);
    expect(t.totalen.abonnementenPerMaand).toBe(999 + 299);
  });

  it('negeert een gewone winkel met wisselende bedragen, maar niet een incasso met wisselend bedrag', () => {
    const t = herken([
      ...maanden(8).map((m, i) => kaart(`${m}-10`, 2_000 + i * 1_700, 'Albert Heijn 1079')),
      ...maanden(8).map((m, i) => incasso(`${m}-20`, 8_000 + i * 900, 'NL55ZZZ0001', 'Energie')),
    ]);
    expect(t.reeksen.map((r) => r.naam)).toEqual(['Energie']);
    expect(t.reeksen[0]).toMatchObject({ vast: false, bedragMin: 9_800, bedragMax: 14_300 });
  });

  it('herkent jaarlijks, kwartaal en wekelijks, en rekent om naar een maand', () => {
    const t = herken([
      kaart('2024-11-15', 12_000, 'Wegenbelasting'),
      kaart('2025-11-14', 12_000, 'Wegenbelasting'),
      ...['2025-10-01', '2026-01-01', '2026-04-01', '2026-07-01'].map((d) => kaart(d, 9_000, 'Waterschap')),
      ...Array.from({ length: 6 }, (_, i) => kaart(`2026-09-${String(2 + i * 5).padStart(2, '0')}`, 500, 'Krant')),
    ]);
    const per = new Map(t.reeksen.map((r) => [r.naam, r]));
    expect(per.get('Wegenbelasting')).toMatchObject({ ritme: 'jaar', perMaand: 1_000, volgende: '2026-11-15' });
    expect(per.get('Waterschap')).toMatchObject({ ritme: 'kwartaal', perMaand: 3_000, volgende: '2026-10-01' });
    // 5 dagen tussenpozen valt binnen "week".
    expect(per.get('Krant')).toMatchObject({ ritme: 'week', dag: null });
  });

  it('meldt een uitgebleven betaling als gemist, en laat een lang gestopte weg tenzij bevestigd', () => {
    const gemist = herken(maanden(6, '2026-08').map((m) => incasso(`${m}-02`, 5_000, 'NL01ZZZ0001', 'Sportschool')));
    expect(gemist.reeksen[0]).toMatchObject({ status: 'gemist', volgende: '2026-09-02' });
    expect(gemist.komend[0]).toMatchObject({ datum: '2026-09-02', gemist: true });
    const oud = maanden(6, '2026-03').map((m) => incasso(`${m}-02`, 5_000, 'NL02ZZZ0002', 'Oud abonnement'));
    expect(herken(oud).reeksen).toEqual([]);
    expect(herken(oud, new Map([['inc:uit:NL02ZZZ0002:M-1', 'bevestigd']])).reeksen[0]?.status).toBe('gemist');
  });

  it('signaleert een prijsstijging', () => {
    const t = herken([
      ...maanden(5, '2026-08').map((m) => incasso(`${m}-10`, 1_299, 'NL03ZZZ0003', 'Streaming')),
      incasso('2026-09-10', 1_499, 'NL03ZZZ0003', 'Streaming'),
    ]);
    expect(t.reeksen[0]?.prijsstijging).toEqual({ van: 1_299, naar: 1_499, datum: '2026-09-10' });
  });

  it('herkent salaris als inkomen, en laat overboekingen erbuiten', () => {
    const t = herken([
      ...maanden(6).map((m) =>
        boeking('hoofd', `${m}-24`, 280_000, { imported_payee: 'Werkgever BV', category: 'c-salaris' }),
      ),
      ...maanden(6).map((m) =>
        boeking('hoofd', `${m}-25`, -30_000, { payee: 'p-naar-buffer', imported_payee: 'Naar Buffer' }),
      ),
    ]);
    expect(t.reeksen).toHaveLength(1);
    expect(t.reeksen[0]).toMatchObject({ richting: 'in', sleutel: 'naam:in:werkgever', bedrag: 280_000 });
    expect(t.totalen.inPerMaand).toBe(280_000);
  });

  it('zet genegeerde reeksen apart en laat ze buiten de totalen en de komende betalingen', () => {
    const tx = maanden(6).map((m) => incasso(`${m}-15`, 4_000, 'NL04ZZZ0004', 'Loterij'));
    const t = herken(tx, new Map([['inc:uit:NL04ZZZ0004:M-1', 'genegeerd']]));
    expect(t.reeksen).toEqual([]);
    expect(t.genegeerd[0]).toMatchObject({ naam: 'Loterij', gebruiker: 'genegeerd' });
    expect(t.komend).toEqual([]);
    expect(t.totalen.uitPerMaand).toBe(0);
  });
});
