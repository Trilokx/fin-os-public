import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { analyseer, dezeMaand, kasstroom } from '../src/domein/maanden';
import { boeking, overboeking, VANDAAG, wereld } from './hulp';

const eten = (datum: string, bedrag: number) => boeking('hoofd', datum, -bedrag, { category: 'c-eten' });

/** Mei is de eerste maand met gegevens; juni, juli en augustus zijn volle maanden. */
const tx = [
  eten('2026-05-15', 1_000),
  eten('2026-06-10', 2_000),
  eten('2026-06-20', 1_000),
  eten('2026-07-05', 3_000),
  eten('2026-08-31', 500),
  eten('2026-09-02', 1_500),
  eten('2026-09-10', 700),
  boeking('hoofd', '2026-09-24', 280_000, { category: 'c-salaris' }),
];
const boek = new Boek(wereld(tx), VANDAAG);
const analyse = analyseer(boek);

describe('analyseer', () => {
  it('telt per maand inkomen en uitgaven, met uitgaven positief', () => {
    expect(analyse.totalen.get('2026-06')).toEqual({ in: 0, uit: 3_000 });
    expect(analyse.totalen.get('2026-09')).toEqual({ in: 280_000, uit: 2_200 });
  });

  it('telt overboekingen, vermogensopbouw en beginsaldo niet mee', () => {
    const [uit, in_] = overboeking('hoofd', 'buffer', '2026-09-25', 30_000);
    const b = new Boek(
      wereld([
        ...tx,
        uit,
        in_,
        boeking('hoofd', '2026-09-26', -25_000, { category: 'c-sparen' }),
        boeking('hoofd', '2026-01-01', 250_000, { starting_balance_flag: true }),
      ]),
      VANDAAG,
    );
    expect(analyseer(b).totalen.get('2026-09')).toEqual({ in: 280_000, uit: 2_200 });
  });

  it('een teruggave in een uitgavencategorie verlaagt de uitgaven', () => {
    const b = new Boek(
      wereld([eten('2026-09-02', 1_500), boeking('hoofd', '2026-09-03', 400, { category: 'c-eten' })]),
      VANDAAG,
    );
    expect(analyseer(b).totalen.get('2026-09')?.uit).toBe(1_100);
  });
});

describe('dezeMaand', () => {
  const m = dezeMaand(boek, analyse);

  it('geeft inkomen, uitgaven en wat er over is', () => {
    expect(m).toMatchObject({ maand: '2026-09', inkomen: 280_000, uitgaven: 2_200, over: 277_800 });
  });

  it('toont de cumulatieve uitgaven per dag tot en met vandaag, eindigend op het maandtotaal', () => {
    expect(m.tempo.dagNu).toBe(30);
    expect(m.tempo.dagenInMaand).toBe(30);
    expect(m.tempo.dezeMaand).toHaveLength(30);
    expect(m.tempo.dezeMaand[0]).toBe(0);
    expect(m.tempo.dezeMaand[1]).toBe(1_500);
    expect(m.tempo.dezeMaand[9]).toBe(2_200);
    expect(m.tempo.dezeMaand.at(-1)).toBe(m.uitgaven);
  });

  it('middelt de drie voorgaande volle maanden per dag', () => {
    expect(m.tempo.gemiddeldeMaanden).toBe(3);
    const g = m.tempo.gemiddelde;
    expect(g).toHaveLength(30);
    expect(g?.[0]).toBe(0);
    expect(g?.[4]).toBe(1_000); // dag 5: alleen juli heeft dan 3.000
    expect(g?.[9]).toBe(1_667); // dag 10: (2.000 + 3.000 + 0) / 3
    expect(g?.[19]).toBe(2_000);
    expect(g?.[29]).toBe(2_000);
  });

  it('rekent een maand van 31 dagen mee tot de laatste dag van een kortere maand', () => {
    // September heeft 30 dagen; de 500 van 31 augustus telt pas op dag 31 mee en dus niet.
    expect(m.tempo.gemiddelde?.at(-1)).toBe(2_000);
  });

  it('slaat de eerste maand met gegevens over: die kan halverwege begonnen zijn', () => {
    const b = new Boek(wereld([eten('2026-08-20', 9_000), eten('2026-09-05', 1_000)]), VANDAAG);
    const r = dezeMaand(b, analyseer(b));
    expect(r.tempo.gemiddelde).toBeNull();
    expect(r.tempo.gemiddeldeMaanden).toBe(0);
  });

  it('kent geen gemiddelde zonder voorgaande maanden, en is in de eerste maand niet 0 maar onbekend', () => {
    const b = new Boek(wereld([eten('2026-09-05', 1_000)]), VANDAAG);
    expect(dezeMaand(b, analyseer(b)).tempo.gemiddelde).toBeNull();
  });

  it('een maand zonder boekingen heeft 0 uitgegeven maar wel een tempo', () => {
    const b = new Boek(wereld([eten('2026-05-05', 1_000)]), VANDAAG);
    const r = dezeMaand(b, analyseer(b));
    expect(r.uitgaven).toBe(0);
    expect(r.tempo.dezeMaand).toEqual(new Array(30).fill(0));
  });
});

describe('kasstroom', () => {
  const k = kasstroom(boek, analyse);

  it('toont maanden vanaf de eerste met gegevens, oplopend, met de lopende maand als laatste', () => {
    expect(k.maanden.map((x) => x.m)).toEqual(['2026-05', '2026-06', '2026-07', '2026-08', '2026-09']);
    expect(k.maanden.map((x) => x.lopend)).toEqual([false, false, false, false, true]);
  });

  it('over is binnen min uit, voor elke maand', () => {
    for (const x of k.maanden) expect(x.over).toBe(x.in - x.uit);
    expect(k.maanden.at(-1)).toMatchObject({ m: '2026-09', in: 280_000, uit: 2_200, over: 277_800 });
  });

  it('middelt alleen volle maanden: niet de lopende en niet de eerste', () => {
    expect(k.samenvatting.volleMaanden).toBe(3);
    expect(k.samenvatting.gemiddeldOver).toBe(-2_167); // (-3.000 - 3.000 - 500) / 3
    expect(k.samenvatting.maandenTekort).toBe(3);
  });

  it('kent geen gemiddelde zonder volle maanden', () => {
    const b = new Boek(wereld([eten('2026-09-05', 1_000)]), VANDAAG);
    const r = kasstroom(b, analyseer(b));
    expect(r.samenvatting).toEqual({ volleMaanden: 0, gemiddeldOver: null, eenmalig: 0, maandenTekort: 0 });
    expect(r.maanden).toHaveLength(1);
  });

  it('is leeg zonder boekingen', () => {
    const b = new Boek(wereld([]), VANDAAG);
    expect(kasstroom(b, analyseer(b))).toEqual({
      maanden: [],
      samenvatting: { volleMaanden: 0, gemiddeldOver: null, eenmalig: 0, maandenTekort: 0 },
    });
  });

  it('toont hooguit twaalf maanden', () => {
    const b = new Boek(wereld([eten('2020-01-15', 1_000), eten('2026-09-05', 1_000)]), VANDAAG);
    const r = kasstroom(b, analyseer(b));
    expect(r.maanden).toHaveLength(12);
    expect(r.maanden[0]?.m).toBe('2025-10');
    expect(r.maanden.at(-1)?.m).toBe('2026-09');
  });
});
