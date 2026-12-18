import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { leesNotities } from '../src/domein/bankgegevens';
import { Boek } from '../src/domein/boek';
import { categorieVergelijking } from '../src/domein/categorieen';
import { heeftEenmalig, metEenmalig, zonderEenmalig } from '../src/domein/eenmalig';
import { bouwKasstroom } from '../src/domein/kasstroom';
import { analyseer, dezeMaand, kasstroom } from '../src/domein/maanden';
import { TransactieIndex } from '../src/domein/transacties';
import { boeking, VANDAAG, wereld } from './hulp';

describe('#eenmalig', () => {
  it('herkent het label als los woord, ongeacht hoofdletters', () => {
    expect(heeftEenmalig('#eenmalig')).toBe(true);
    expect(heeftEenmalig('Verhuizing #Eenmalig')).toBe(true);
    expect(heeftEenmalig('#eenmalig verhuizing')).toBe(true);
    expect(heeftEenmalig('regel 1\n#eenmalig')).toBe(true);
    expect(heeftEenmalig('#eenmaligheid')).toBe(false);
    expect(heeftEenmalig('niet#eenmalig')).toBe(false);
    expect(heeftEenmalig(null)).toBe(false);
  });

  it('zet het label achter de notitie en laat een bestaand label staan', () => {
    expect(metEenmalig(null)).toBe('#eenmalig');
    expect(metEenmalig('')).toBe('#eenmalig');
    expect(metEenmalig('Nieuwe bank  ')).toBe('Nieuwe bank #eenmalig');
    expect(metEenmalig('Nieuwe bank #eenmalig')).toBe('Nieuwe bank #eenmalig');
  });

  it('haalt het label weg en laat de rest van de tekst ongemoeid', () => {
    expect(zonderEenmalig('#eenmalig')).toBeNull();
    expect(zonderEenmalig('Nieuwe bank #eenmalig')).toBe('Nieuwe bank');
    expect(zonderEenmalig('#eenmalig Nieuwe bank')).toBe(' Nieuwe bank');
    expect(zonderEenmalig('a #EENMALIG b #eenmalig')).toBe('a b');
    expect(zonderEenmalig('Naam: X Omschrijving: Y IBAN: NL00')).toBe('Naam: X Omschrijving: Y IBAN: NL00');
    expect(zonderEenmalig(null)).toBeNull();
  });

  it('aan en weer uit geeft de oorspronkelijke tekst (op witruimte aan het eind na)', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 60 }).filter((s) => !/#eenmalig/i.test(s)),
        (tekst) => {
          const aan = metEenmalig(tekst);
          expect(heeftEenmalig(aan)).toBe(true);
          const uit = zonderEenmalig(aan);
          expect(heeftEenmalig(uit)).toBe(false);
          expect(uit ?? '').toBe(tekst.trimEnd().trim() ? tekst.trimEnd() : '');
        },
      ),
    );
  });
});

describe('#eenmalig in de cijfers', () => {
  const eten = (datum: string, bedrag: number, notes?: string) =>
    boeking('hoofd', datum, -bedrag, { category: 'c-eten', ...(notes ? { notes } : {}) });
  // Mei is de eerste maand; juni t/m augustus zijn vol. In juli een eenmalige grote uitgave.
  const tx = [
    eten('2026-05-15', 1_000),
    eten('2026-06-10', 3_000),
    eten('2026-07-05', 3_000),
    eten('2026-07-06', 60_000, 'Nieuwe wasmachine #eenmalig'),
    eten('2026-08-10', 3_000),
    eten('2026-09-02', 1_000),
    eten('2026-09-03', 20_000, '#eenmalig'),
    boeking('hoofd', '2026-08-24', 280_000, { category: 'c-salaris' }),
  ];
  const boek = new Boek(wereld(tx), VANDAAG);
  const analyse = analyseer(boek);

  it('telt eenmalige uitgaven gewoon mee in wat je werkelijk uitgaf', () => {
    expect(analyse.totalen.get('2026-07')?.uit).toBe(63_000);
    expect(dezeMaand(boek, analyse).uitgaven).toBe(21_000);
    const k = bouwKasstroom(boek, { per: 'maand' });
    expect(k.perioden.find((p) => p.sleutel === '2026-07')?.uit).toBe(63_000);
  });

  it('laat ze buiten het tempo-gemiddelde en zegt hoeveel dat er zijn', () => {
    const m = dezeMaand(boek, analyse);
    expect(m.tempo.gemiddeldeMaanden).toBe(3);
    expect(m.tempo.gemiddelde?.at(-1)).toBe(3_000);
    expect(m.tempo.eenmalig).toBe(1);
  });

  it('laat ze buiten het gemiddelde over per maand, op Dashboard en Kasstroom gelijk', () => {
    const d = kasstroom(boek, analyse);
    // (−3.000 − 3.000 + 277.000) / 3, zonder de wasmachine.
    expect(d.samenvatting.gemiddeldOver).toBe(90_333);
    expect(d.samenvatting.eenmalig).toBe(1);
    const k = bouwKasstroom(boek, { per: 'maand' });
    expect(k.gemiddeld).toMatchObject({ over: 90_333, uit: 3_000, eenmalig: 1 });
  });

  it('vergelijkt categorieën met een gewone maand, maar telt deze maand volledig', () => {
    const c = categorieVergelijking(boek, analyse);
    expect(c.rijen[0]).toMatchObject({ naam: 'Boodschappen', dezeMaand: 21_000, gemiddeld: 3_000 });
  });

  it('is te vinden in de lijst en laat de notitie zonder label zien', () => {
    const index = new TransactieIndex(boek);
    const lijst = index.zoek({ eenmalig: true });
    expect(lijst.rijen.map((r) => r.bedrag)).toEqual([-20_000, -60_000]);
    expect(lijst.rijen[1]).toMatchObject({ eenmalig: true, notitie: 'Nieuwe wasmachine' });
    expect(index.zoek({ eenmalig: false }).aantal).toBe(tx.length - 2);
  });

  it('laat de tekst van de bank ongemoeid als het label erachter staat', () => {
    const bank = 'Naam: Coolblue Omschrijving: Bestelling 123 IBAN: NL00BANK0123456789 Valutadatum: 06-07-2026';
    expect(leesNotities(`${bank} #eenmalig`)).toEqual(leesNotities(bank));
    expect(leesNotities('#eenmalig')).toEqual({ omschrijving: null, banktekst: null, notitie: null });
  });
});
