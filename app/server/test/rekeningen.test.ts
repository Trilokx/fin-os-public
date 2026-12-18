import type { Deel } from '@finos/shared';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { Boek } from '../src/domein/boek';
import { bepaalVermogen, groepeerDelen, vermogenDelen } from '../src/domein/rekeningen';
import { boeking, rekening, VANDAAG, wereld } from './hulp';

const begin = (account: string, bedrag: number) =>
  boeking(account, '2026-01-01', bedrag, { starting_balance_flag: true });

describe('bepaalVermogen', () => {
  const tx = [
    begin('hoofd', 1_000),
    begin('betaal', 500),
    begin('kaart', -300),
    begin('buffer', 2_000),
    begin('pensioen', 10_000),
    begin('duo', -5_000),
  ];

  it('rekent bezit, schuld en netto uit de saldi', () => {
    const v = bepaalVermogen(new Boek(wereld(tx), VANDAAG));
    expect(v.bezit).toBe(1_000 + 500 + 2_000 + 10_000);
    expect(v.schuld).toBe(300 + 5_000);
    expect(v.netto).toBe(8_200);
  });

  it('nettovermogen is precies de som van alle getoonde saldi', () => {
    const v = bepaalVermogen(new Boek(wereld(tx), VANDAAG));
    expect(v.netto).toBe(v.rekeningen.reduce((s, r) => s + r.saldo, 0));
  });

  it('deelt rekeningen in: betalen, sparen, kaart en schuld, pensioen als beleggen', () => {
    const groepen = Object.fromEntries(
      bepaalVermogen(new Boek(wereld(tx), VANDAAG)).rekeningen.map((r) => [r.naam, r.groep]),
    );
    expect(groepen).toEqual({
      Hoofdrekening: 'betalen',
      Betaalrekening: 'betalen',
      Buffer: 'sparen',
      Creditcard: 'schulden',
      Pensioen: 'beleggen',
      DUO: 'schulden',
    });
  });

  it('een rekening buiten budget met positief saldo is bezit, met negatief saldo schuld', () => {
    const v = bepaalVermogen(new Boek(wereld([begin('pensioen', 10_000), begin('duo', -5_000)]), VANDAAG));
    expect(v.rekeningen.find((r) => r.naam === 'Pensioen')?.groep).toBe('beleggen');
    expect(v.rekeningen.find((r) => r.naam === 'DUO')?.groep).toBe('schulden');
  });

  it('telt een rekening die nog niet is ingedeeld gewoon mee en meldt haar', () => {
    const snapshot = wereld([begin('hoofd', 1_000), begin('nieuw', 7_000)], {
      accounts: [...wereld([]).accounts, rekening('nieuw', 'Nieuwe rekening')],
    });
    const v = bepaalVermogen(new Boek(snapshot, VANDAAG));
    expect(v.nietIngedeeld).toEqual(['Nieuwe rekening']);
    expect(v.netto).toBe(8_000);
    expect(v.rekeningen.find((r) => r.naam === 'Nieuwe rekening')?.groep).toBe('overig');
  });

  it('laat gesloten rekeningen buiten budget en de verborgen PayPal-rekening weg', () => {
    const snapshot = wereld([begin('oud', 9_999), begin('paypal', 8_888), begin('hoofd', 1_000)], {
      accounts: [
        ...wereld([]).accounts,
        rekening('oud', 'Oude lening', { offbudget: true, closed: true }),
        rekening('paypal', 'PayPal', { offbudget: true }),
      ],
    });
    const v = bepaalVermogen(new Boek(snapshot, VANDAAG));
    expect(v.rekeningen.map((r) => r.naam)).not.toContain('Oude lening');
    expect(v.rekeningen.map((r) => r.naam)).not.toContain('PayPal');
    expect(v.netto).toBe(1_000);
  });

  it('zonder rekeningen is het vermogen 0 en zijn er geen delen', () => {
    const v = bepaalVermogen(new Boek({ accounts: [], categories: [], groups: [], payees: [], tx: [] }, VANDAAG));
    expect(v).toEqual({ rekeningen: [], bezit: 0, schuld: 0, netto: 0, nietIngedeeld: [] });
  });
});

describe('groepeerDelen', () => {
  const deel = (sleutel: string, waarde: number): Deel => ({ sleutel, naam: sleutel, waarde });

  it('sorteert van groot naar klein', () => {
    const r = groepeerDelen([deel('a', 100), deel('b', 300), deel('c', 200)]);
    expect(r.map((d) => d.sleutel)).toEqual(['b', 'c', 'a']);
  });

  it('voegt delen kleiner dan 1% samen tot Overig', () => {
    const r = groepeerDelen([deel('groot', 10_000), deel('klein', 50), deel('kleiner', 20)]);
    expect(r).toEqual([deel('groot', 10_000), { sleutel: 'overig', naam: 'Overig', waarde: 70 }]);
  });

  it('houdt hooguit vijf delen over, Overig meegeteld', () => {
    const delen = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((s, i) => deel(s, 1_000 - i * 10));
    const r = groepeerDelen(delen);
    expect(r).toHaveLength(5);
    expect(r.at(-1)?.sleutel).toBe('overig');
    expect(r.map((d) => d.sleutel).slice(0, 4)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('negeert delen van 0 of minder en geeft niets bij een leeg totaal', () => {
    expect(groepeerDelen([deel('a', 0), deel('b', -5)])).toEqual([]);
    expect(groepeerDelen([])).toEqual([]);
  });

  it('een bestaand Overig gaat op in het gezamenlijke Overig', () => {
    const r = groepeerDelen([deel('a', 1_000), deel('overig', 400), deel('b', 300)]);
    expect(r.filter((d) => d.sleutel === 'overig')).toHaveLength(1);
    expect(r.find((d) => d.sleutel === 'overig')?.waarde).toBe(400);
  });

  it('de som van de delen is altijd de som van de invoer', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 5_000_000 }), { minLength: 1, maxLength: 12 }), (waarden) => {
        const delen = waarden.map((w, i) => deel(`d${i}`, w));
        const uit = groepeerDelen(delen);
        const totaal = waarden.reduce((s, w) => s + w, 0);
        expect(uit.reduce((s, d) => s + d.waarde, 0)).toBe(totaal);
        expect(uit.length).toBeLessThanOrEqual(5);
        expect(new Set(uit.map((d) => d.sleutel)).size).toBe(uit.length);
      }),
    );
  });
});

describe('vermogenDelen', () => {
  it('splitst bezit per soort rekening en schuld per rekening, elk optellend tot het totaal', () => {
    const v = bepaalVermogen(
      new Boek(
        wereld([
          begin('hoofd', 100_000),
          begin('buffer', 400_000),
          begin('pensioen', 2_000_000),
          begin('kaart', -30_000),
          begin('duo', -1_800_000),
        ]),
        VANDAAG,
      ),
    );
    const d = vermogenDelen(v);
    expect(d.bezitDelen.reduce((s, x) => s + x.waarde, 0)).toBe(v.bezit);
    expect(d.schuldDelen.reduce((s, x) => s + x.waarde, 0)).toBe(v.schuld);
    expect(d.bezitDelen.map((x) => x.naam)).toEqual(['Beleggen', 'Sparen', 'Betalen']);
    expect(d.schuldDelen.map((x) => x.naam)).toEqual(['DUO', 'Creditcard']);
  });

  it('een positief saldo op een lening- of kaartrekening telt bij Overig', () => {
    const v = bepaalVermogen(new Boek(wereld([begin('hoofd', 50_000), begin('kaart', 9_000)]), VANDAAG));
    const overig = vermogenDelen(v).bezitDelen.find((x) => x.sleutel === 'overig');
    expect(overig?.waarde).toBe(9_000);
  });
});
